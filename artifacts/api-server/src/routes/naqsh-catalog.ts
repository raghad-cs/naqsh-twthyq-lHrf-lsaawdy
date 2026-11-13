import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import {
  db,
  naqshCraftRegionsTable,
  naqshCraftsTable,
  naqshDraftsTable,
  naqshRegionsTable,
  naqshCraftInputSchema,
} from "@workspace/db";
import { naqshRegions } from "../data/naqsh-catalog";
import { requireNaqshAdmin } from "../lib/naqsh-auth";

const router: IRouter = Router();

async function toPublicCraft(
  craft: typeof naqshCraftsTable.$inferSelect,
  storyRegionSlug?: string,
) {
  const regions = await db
    .select({
      slug: naqshRegionsTable.slug,
      name: naqshRegionsTable.name,
      sortOrder: naqshRegionsTable.sortOrder,
      displayName: naqshCraftRegionsTable.displayName,
    })
    .from(naqshCraftRegionsTable)
    .innerJoin(
      naqshRegionsTable,
      eq(naqshCraftRegionsTable.regionSlug, naqshRegionsTable.slug),
    )
    .where(eq(naqshCraftRegionsTable.craftId, craft.id))
    .orderBy(asc(naqshRegionsTable.sortOrder));

  const approved = await db
    .select({
      id: naqshDraftsTable.id,
      fields: naqshDraftsTable.fields,
      consentToAttribution: naqshDraftsTable.consentToAttribution,
      reviewedAt: naqshDraftsTable.reviewedAt,
    })
    .from(naqshDraftsTable)
    .where(
      and(
        eq(naqshDraftsTable.craftSlug, craft.slug),
        eq(naqshDraftsTable.status, "approved"),
        eq(naqshDraftsTable.consentToPublish, true),
      ),
    )
    .orderBy(asc(naqshDraftsTable.reviewedAt));

  const allStories = approved.flatMap((entry) => {
    const fields =
      entry.fields && typeof entry.fields === "object"
        ? (entry.fields as Record<string, unknown>)
        : {};
    const submittedName =
      typeof fields.storytellerName === "string"
        ? fields.storytellerName.trim()
        : "";
    const story = typeof fields.story === "string" ? fields.story.trim() : "";
    const regionSlug =
      typeof fields.adminRegionSlug === "string"
        ? fields.adminRegionSlug
        : "";
    const region = naqshRegions.find(({ slug }) => slug === regionSlug);
    if (!story || !region) return [];

    return [
      {
        id: entry.id,
        storytellerName:
          entry.consentToAttribution && submittedName && submittedName !== "غير موثّق"
            ? submittedName
            : "راوٍ غير منسوب",
        story,
        regionSlug: region.slug,
        regionName: region.name,
        locality: typeof fields.locality === "string" ? fields.locality : "",
        approvedAt: (entry.reviewedAt ?? new Date(0)).toISOString(),
      },
    ];
  });
  const stories = storyRegionSlug
    ? allStories.filter((story) => story.regionSlug === storyRegionSlug)
    : allStories;

  return {
    id: craft.id,
    slug: craft.slug,
    name: craft.name,
    cardDescription: craft.cardDescription,
    summary: craft.summary,
    craftStory: craft.craftStory,
    image: craft.image,
    imageAlt: craft.imageAlt,
    materials: craft.materials,
    tools: craft.tools,
    uses: craft.uses,
    steps: craft.steps,
    methodNote: "",
    isUnderDocumentation: craft.isUnderDocumentation,
    regions: regions.map((region) => ({
      ...region,
      displayName: region.displayName || region.name,
    })),
    references: craft.references,
    stories,
  };
}

router.get("/naqsh/regions", async (_req, res): Promise<void> => {
  const regions = await db
    .select({
      slug: naqshRegionsTable.slug,
      name: naqshRegionsTable.name,
      sortOrder: naqshRegionsTable.sortOrder,
    })
    .from(naqshRegionsTable)
    .orderBy(asc(naqshRegionsTable.sortOrder));
  res.json(regions);
});

router.get("/naqsh/crafts", async (req, res): Promise<void> => {
  const query = z
    .object({
      region: z.string().max(60).optional(),
      search: z.string().max(120).optional(),
    })
    .safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "تعذّر تنفيذ البحث بهذه القيم." });
    return;
  }

  const crafts = await db
    .select()
    .from(naqshCraftsTable)
    .where(eq(naqshCraftsTable.isPublic, true))
    .orderBy(asc(naqshCraftsTable.name));

  const publicCrafts = await Promise.all(
    crafts.map((craft) => toPublicCraft(craft, query.data.region)),
  );
  const search = query.data.search?.trim().toLocaleLowerCase("ar-SA");
  const filtered = publicCrafts.filter((craft) => {
    const hasRegion =
      !query.data.region ||
      craft.regions.some(({ slug }) => slug === query.data.region) ||
      craft.stories.some(({ regionSlug }) => regionSlug === query.data.region);
    const matchesSearch =
      !search ||
      craft.name.toLocaleLowerCase("ar-SA").includes(search) ||
      craft.cardDescription.toLocaleLowerCase("ar-SA").includes(search);
    return hasRegion && matchesSearch;
  });

  res.json(filtered);
});

router.get("/naqsh/crafts/:slug", async (req, res): Promise<void> => {
  const slug = z.string().min(1).max(80).safeParse(req.params.slug);
  if (!slug.success) {
    res.status(400).json({ error: "اسم الحرفة غير صالح." });
    return;
  }

  const [craft] = await db
    .select()
    .from(naqshCraftsTable)
    .where(
      and(
        eq(naqshCraftsTable.slug, slug.data),
        eq(naqshCraftsTable.isPublic, true),
      ),
    )
    .limit(1);

  if (!craft) {
    res.status(404).json({ error: "لم نعثر على هذه الحرفة." });
    return;
  }

  res.json(await toPublicCraft(craft));
});

router.get("/naqsh/admin/crafts", async (req, res): Promise<void> => {
  const adminId = await requireNaqshAdmin(req, res);
  if (!adminId) return;

  const crafts = await db
    .select()
    .from(naqshCraftsTable)
    .orderBy(asc(naqshCraftsTable.name));
  res.json(await Promise.all(crafts.map((craft) => toPublicCraft(craft))));
});

router.post("/naqsh/crafts", async (req, res): Promise<void> => {
  const adminId = await requireNaqshAdmin(req, res);
  if (!adminId) return;

  const parsed = naqshCraftInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "راجعي تفاصيل الحرفة والمناطق المختارة." });
    return;
  }

  const regionSlugs = [...new Set(parsed.data.regionSlugs)];
  const regions =
    regionSlugs.length === 0
      ? []
      : await db
          .select({ slug: naqshRegionsTable.slug })
          .from(naqshRegionsTable)
          .where(inArray(naqshRegionsTable.slug, regionSlugs));

  if (regions.length !== regionSlugs.length) {
    res.status(400).json({ error: "تحتوي القائمة على منطقة غير معروفة." });
    return;
  }

  const [craft] = await db
    .insert(naqshCraftsTable)
    .values({
      slug: `craft-${randomUUID().slice(0, 10)}`,
      name: parsed.data.name.trim(),
      cardDescription: parsed.data.cardDescription.trim(),
      summary: parsed.data.summary.trim(),
      image: "",
      imageAlt: "لا توجد صورة مضافة لهذه الحرفة.",
      materials: parsed.data.materials.map((item) => item.trim()).filter(Boolean),
      tools: parsed.data.tools.map((item) => item.trim()).filter(Boolean),
      uses: parsed.data.uses.map((item) => item.trim()).filter(Boolean),
      steps: parsed.data.steps.map((item) => item.trim()).filter(Boolean),
      methodNote: parsed.data.methodNote.trim(),
      references: [],
      isUnderDocumentation: true,
      isPublic: false,
    })
    .returning();

  if (regionSlugs.length > 0) {
    await db.insert(naqshCraftRegionsTable).values(
      regionSlugs.map((regionSlug) => ({
        craftId: craft.id,
        regionSlug,
        displayName: "",
      })),
    );
  }

  res.status(201).json(await toPublicCraft(craft));
});

export default router;
