import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import {
  CreateNaqshDraftBody,
  CreateNaqshDraftResponse,
  GetNaqshDraftParams,
  GetNaqshDraftResponse,
  UpdateNaqshDraftBody,
  UpdateNaqshDraftParams,
  UpdateNaqshDraftResponse,
} from "@workspace/api-zod";
import { db, naqshDraftsTable } from "@workspace/db";

const router: IRouter = Router();

function toResponse(draft: typeof naqshDraftsTable.$inferSelect) {
  return {
    id: draft.id,
    originalText: draft.originalText,
    fields: draft.fields,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
  };
}

router.post("/naqsh/drafts", async (req, res): Promise<void> => {
  const parsed = CreateNaqshDraftBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "تعذّر حفظ المسودة. راجعي الحقول وحاولي مجددًا." });
    return;
  }

  const [draft] = await db
    .insert(naqshDraftsTable)
    .values(parsed.data)
    .returning();

  res.status(201).json(CreateNaqshDraftResponse.parse(toResponse(draft)));
});

router.get("/naqsh/drafts/:id", async (req, res): Promise<void> => {
  const params = GetNaqshDraftParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "معرّف المسودة غير صالح." });
    return;
  }

  const [draft] = await db
    .select()
    .from(naqshDraftsTable)
    .where(eq(naqshDraftsTable.id, params.data.id))
    .limit(1);

  if (!draft) {
    res.status(404).json({ error: "لم نعثر على هذه المسودة." });
    return;
  }

  res.json(GetNaqshDraftResponse.parse(toResponse(draft)));
});

router.put("/naqsh/drafts/:id", async (req, res): Promise<void> => {
  const params = UpdateNaqshDraftParams.safeParse(req.params);
  const body = UpdateNaqshDraftBody.safeParse(req.body);

  if (!params.success || !body.success) {
    res.status(400).json({ error: "تعذّر حفظ المسودة. راجعي الحقول وحاولي مجددًا." });
    return;
  }

  const [draft] = await db
    .update(naqshDraftsTable)
    .set({
      ...body.data,
      updatedAt: new Date(),
    })
    .where(eq(naqshDraftsTable.id, params.data.id))
    .returning();

  if (!draft) {
    res.status(404).json({ error: "لم نعثر على هذه المسودة." });
    return;
  }

  res.json(UpdateNaqshDraftResponse.parse(toResponse(draft)));
});

export default router;
