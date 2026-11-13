import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { and, eq } from "drizzle-orm";
import { db, pool, naqshDraftFieldsSchema, naqshDraftsTable } from "@workspace/db";
import { assistantOutputSchema } from "./naqsh-assistant";
import { runAssistantTurn } from "./naqsh-assistant-turn";
import { normalizedNaqshFields } from "./naqsh-response";

// Real development-database transaction, fixed provider fixtures, no SDK.
// Rollback also runs on assertion failures.
globalThis.fetch = async () => {
  throw new Error("External AI requests are forbidden in this database test");
};

test("real database restores populated assistant fields and byte-identical original text, then rolls back", async () => {
  const id = randomUUID();
  const ownerUserId = `offline-assistant-test:${randomUUID()}`;
  const originalText =
    "  سجل اختبار محلي غير مخصص للنشر.\nحرفتي نسج السلال، أستخدم مقصًا وسعف النخيل، وأقص السعف ثم أضفره في الرياض.  ";
  const regions = [{ slug: "riyadh", name: "الرياض" }];
  const rollback = new Error("ROLL_BACK_OFFLINE_ASSISTANT_TEST");
  const fixture = (fields: Record<string, string | null>, questionKey: string) => ({
    choices: [{
      finish_reason: "stop",
      message: {
        content: JSON.stringify(assistantOutputSchema.parse({
          fields: {
            ...Object.fromEntries(
              Object.keys(assistantOutputSchema.shape.fields.shape).map((key) => [key, null]),
            ),
            ...fields,
          },
          questionKey,
          question: questionKey === "craftName"
            ? "ما اسم الحرفة؟" : "هل تتذكر اسم المدينة؟",
        })),
      },
    }],
  });
  try {
    try {
      await db.transaction(async (tx) => {
        const [created] = await tx.insert(naqshDraftsTable).values({
          id, ownerUserId, originalText,
          fields: normalizedNaqshFields({ story: originalText }),
          status: "draft",
        }).returning();
        assert.ok(created);
        const saveFields = async (fields: typeof created.fields) => {
          const [saved] = await tx.update(naqshDraftsTable)
            .set({ fields: naqshDraftFieldsSchema.parse(fields) })
            .where(and(eq(naqshDraftsTable.id, id), eq(naqshDraftsTable.ownerUserId, ownerUserId)))
            .returning();
          return saved ? normalizedNaqshFields(saved.fields) : null;
        };
        const first = await runAssistantTurn({
          originalText: created.originalText, answer: "", firstQuestion: true,
          currentFields: normalizedNaqshFields(created.fields), regions,
        }, {
          complete: async () => fixture({
            craftName: "نسج السلال", tools: "مقصًا", materials: "سعف النخيل",
            steps: "أقص السعف ثم أضفره", region: "الرياض", adminRegionSlug: "riyadh",
          }, "craftName"),
          saveFields,
        });
        const [restored] = await tx.select().from(naqshDraftsTable)
          .where(eq(naqshDraftsTable.id, id));
        assert.equal(restored.fields.craftName, "نسج السلال");
        assert.equal(restored.fields.tools, "مقصًا");
        assert.equal(restored.fields.materials, "سعف النخيل");
        assert.equal(restored.fields.steps, "أقص السعف ثم أضفره");
        assert.equal(restored.fields.region, "الرياض");
        assert.equal(restored.fields.adminRegionSlug, "riyadh");
        assert.deepEqual(restored.fields, first.fields);
        assert.equal(first.questionKey, "locality");
        assert.equal(restored.originalText, originalText);
        assert.equal(restored.consentToPublish, false);
        assert.equal(restored.status, "draft");

        // Match the production route: save "لا أعرف" before asking the model.
        const answered = { ...first.fields, locality: "غير موثّق" };
        await saveFields(answered);
        const second = await runAssistantTurn({
          originalText, answer: "", firstQuestion: false,
          currentFields: answered, regions,
        }, {
          complete: async () => fixture({}, "locality"),
          saveFields,
        });
        const [afterFollowUp] = await tx.select().from(naqshDraftsTable)
          .where(eq(naqshDraftsTable.id, id));
        assert.equal(second.questionKey, "knowledgeHolderName");
        assert.equal(afterFollowUp.fields.locality, "غير موثّق");
        assert.equal(afterFollowUp.fields.craftName, "نسج السلال");
        assert.deepEqual(afterFollowUp.fields, second.fields);
        assert.equal(afterFollowUp.originalText, originalText);
        assert.equal(afterFollowUp.referenceCode, null);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    const remaining = await db.select({ id: naqshDraftsTable.id })
      .from(naqshDraftsTable).where(eq(naqshDraftsTable.id, id));
    assert.equal(remaining.length, 0, "The rolled-back test draft must not remain");
  } finally {
    await pool.end();
  }
});
