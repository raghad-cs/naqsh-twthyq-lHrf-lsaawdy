import { desc } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import {
  db,
  naqshInstitutionInterestInputSchema,
  naqshInstitutionInterestsTable,
} from "@workspace/db";
import {
  CreateNaqshInstitutionInterestResponse,
  ListNaqshInstitutionInterestsResponse,
} from "@workspace/api-zod";
import { requireNaqshAdmin } from "../lib/naqsh-auth";

const router: IRouter = Router();

router.post("/naqsh/institution-interests", async (req, res): Promise<void> => {
  const parsed = naqshInstitutionInterestInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "تحقّق من اسم الجهة والبريد ووصف الاحتياج." });
    return;
  }

  const [interest] = await db
    .insert(naqshInstitutionInterestsTable)
    .values({
      organizationName: parsed.data.organizationName,
      contactEmail: parsed.data.contactEmail,
      needDescription: parsed.data.needDescription,
    })
    .returning({ id: naqshInstitutionInterestsTable.id });

  res.status(201).json(CreateNaqshInstitutionInterestResponse.parse({
    received: true,
    reference: interest.id.slice(0, 8).toUpperCase(),
    message: "وصل طلب الاهتمام. هذه ليست موافقة على اشتراك أو تفعيل للخدمة.",
  }));
});

router.get("/naqsh/admin/institution-interests", async (req, res): Promise<void> => {
  const adminId = await requireNaqshAdmin(req, res);
  if (!adminId) return;

  const interests = await db
    .select()
    .from(naqshInstitutionInterestsTable)
    .orderBy(desc(naqshInstitutionInterestsTable.createdAt));
  res.json(ListNaqshInstitutionInterestsResponse.parse(interests.map((interest) => ({
    ...interest,
    createdAt: interest.createdAt.toISOString(),
  }))));
});

export default router;
