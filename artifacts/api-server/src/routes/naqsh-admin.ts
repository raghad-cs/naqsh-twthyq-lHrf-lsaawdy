import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import {
  db,
  naqshCraftRegionsTable,
  naqshCraftsTable,
  naqshDraftsTable,
  naqshRegionsTable,
  naqshReviewInputSchema,
} from "@workspace/db";
import { requireNaqshAdmin } from "../lib/naqsh-auth";
import { normalizedNaqshFields, toNaqshDraftResponse } from "../lib/naqsh-response";

const router: IRouter = Router();
const reviewStatuses = ["pending", "needs_changes", "rejected", "approved"] as const;

router.get("/naqsh/admin/submissions", async (req, res): Promise<void> => {
  const adminId = await requireNaqshAdmin(req, res);
  if (!adminId) return;

  const query = z
    .object({ status: z.enum(reviewStatuses).optional() })
    .safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "حالة المراجعة غير معروفة." });
    return;
  }

  const where = query.data.status
    ? eq(naqshDraftsTable.status, query.data.status)
    : inArray(naqshDraftsTable.status, reviewStatuses);
  const submissions = await db
    .select()
    .from(naqshDraftsTable)
    .where(where)
    .orderBy(desc(naqshDraftsTable.submittedAt), asc(naqshDraftsTable.createdAt));

  res.json(submissions.map(toNaqshDraftResponse));
});

router.patch(
  "/naqsh/admin/submissions/:id/review",
  async (req, res): Promise<void> => {
    const adminId = await requireNaqshAdmin(req, res);
    if (!adminId) return;

    const id = z.string().uuid().safeParse(req.params.id);
    const body = naqshReviewInputSchema.safeParse(req.body);
    if (!id.success || !body.success) {
      res.status(400).json({ error: "راجعي الحقول المطلوبة قبل حفظ القرار." });
      return;
    }
    if (
      body.data.action !== "approve" &&
      !body.data.note.trim()
    ) {
      res.status(400).json({ error: "اكتبي ملاحظة واضحة لصاحب المشاركة." });
      return;
    }

    const [current] = await db
      .select()
      .from(naqshDraftsTable)
      .where(
        and(
          eq(naqshDraftsTable.id, id.data),
          inArray(naqshDraftsTable.status, ["pending", "needs_changes"]),
        ),
      )
      .limit(1);

    if (!current) {
      res.status(404).json({ error: "المشاركة غير موجودة في قائمة المراجعة." });
      return;
    }

    const fields = normalizedNaqshFields(body.data.fields);
    const selectedRegionSlug = body.data.adminRegionSlug.trim();
    const locality = body.data.locality.trim();

    if (body.data.action === "approve") {
      if (!current.consentToPublish || !current.consentToAttribution) {
        res.status(400).json({ error: "لا يمكن اعتماد المشاركة دون موافقتَي صاحبها." });
        return;
      }
      if (!fields.story.trim() || !fields.storytellerName.trim()) {
        res.status(400).json({ error: "القصة واسم الراوي مطلوبان للاعتماد." });
        return;
      }
      if (!selectedRegionSlug) {
        res.status(400).json({ error: "اختاري منطقة إدارية للاعتماد." });
        return;
      }
    }

    const regionSlug = selectedRegionSlug || fields.adminRegionSlug;
    let region:
      | { slug: string; name: string }
      | undefined;
    if (regionSlug) {
      [region] = await db
        .select({
          slug: naqshRegionsTable.slug,
          name: naqshRegionsTable.name,
        })
        .from(naqshRegionsTable)
        .where(eq(naqshRegionsTable.slug, regionSlug))
        .limit(1);
    }
    if (body.data.action === "approve" && !region) {
      res.status(400).json({ error: "المنطقة المختارة غير صحيحة." });
      return;
    }

    let craft:
      | { id: string; slug: string }
      | undefined;
    if (body.data.action === "approve") {
      [craft] = await db
        .select({ id: naqshCraftsTable.id, slug: naqshCraftsTable.slug })
        .from(naqshCraftsTable)
        .where(eq(naqshCraftsTable.slug, body.data.craftSlug.trim()))
        .limit(1);
      if (!craft) {
        res.status(400).json({ error: "اختاري حرفة موجودة أو أنشئي سجلًا لها أولًا." });
        return;
      }
    }

    const nextStatus =
      body.data.action === "approve"
        ? "approved"
        : body.data.action === "request_changes"
          ? "needs_changes"
          : "rejected";

    const [saved] = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(naqshDraftsTable)
        .set({
          fields: {
            ...fields,
            adminRegionSlug: region?.slug ?? null,
            region: region?.name ?? fields.region,
            locality: locality || fields.locality,
          },
          status: nextStatus,
          statusNote: body.data.note.trim() || null,
          craftSlug: craft?.slug ?? current.craftSlug,
          reviewerUserId: adminId,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(naqshDraftsTable.id, current.id),
            inArray(naqshDraftsTable.status, ["pending", "needs_changes"]),
          ),
        )
        .returning();

      if (body.data.action === "approve" && craft && region) {
        await tx
          .update(naqshCraftsTable)
          .set({ isPublic: true, updatedAt: new Date() })
          .where(eq(naqshCraftsTable.id, craft.id));
        await tx
          .insert(naqshCraftRegionsTable)
          .values({
            craftId: craft.id,
            regionSlug: region.slug,
            displayName: region.name,
          })
          .onConflictDoNothing();
      }
      return [updated];
    });

    if (!saved) {
      res.status(409).json({ error: "تغيّرت حالة المشاركة. حدّثي القائمة قبل المتابعة." });
      return;
    }
    res.json(toNaqshDraftResponse(saved));
  },
);

export default router;
