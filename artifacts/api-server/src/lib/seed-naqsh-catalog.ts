import { eq } from "drizzle-orm";
import {
  db,
  naqshCraftRegionsTable,
  naqshCraftsTable,
  naqshRegionsTable,
} from "@workspace/db";
import { naqshCraftSeeds, naqshRegions } from "../data/naqsh-catalog";

const refreshedCatalogSlugs = new Set([
  "madinah-rowashin",
  "asir-wood-tar",
  "northern-kohl",
  "northern-henna",
  "najran-hubar",
  "baha-janabi",
  "jouf-stone-carving",
  "riyadh-dallah",
  "makkah-silver",
  "tabuk-leatherwork",
  "hail-pottery",
  "jazan-fishing-nets",
]);
const regionScopedSlugs = new Set(["sadu", "khous"]);

/**
 * Insert starter reference data once. Conflicts are intentionally ignored:
 * edits made by the team are never overwritten, except for explicitly refreshed
 * reference cards and the two user-requested region assignments.
 */
export async function seedNaqshCatalog() {
  await db
    .insert(naqshRegionsTable)
    .values(
      naqshRegions.map(({ slug, name, sortOrder }) => ({
        slug,
        name,
        sortOrder,
      })),
    )
    .onConflictDoNothing({ target: naqshRegionsTable.slug });

  for (const craft of naqshCraftSeeds) {
    await db
      .insert(naqshCraftsTable)
      .values({
        slug: craft.slug,
        name: craft.name,
        cardDescription: craft.cardDescription,
        summary: craft.summary,
        image: craft.image,
        imageAlt: craft.imageAlt,
        materials: [...craft.materials],
        tools: [...craft.tools],
        uses: [...craft.uses],
        steps: [...craft.steps],
        methodNote: craft.methodNote,
        isUnderDocumentation: craft.isUnderDocumentation,
        isPublic: true,
        references: craft.references.map((reference) => ({ ...reference })),
      })
      .onConflictDoNothing({ target: naqshCraftsTable.slug });

    if (refreshedCatalogSlugs.has(craft.slug)) {
      await db
        .update(naqshCraftsTable)
        .set({
          ...(craft.slug === "madinah-rowashin" ||
          craft.slug === "asir-wood-tar" ||
          craft.slug === "northern-kohl" ||
          craft.slug === "northern-henna" ||
          craft.slug === "najran-hubar" ||
          craft.slug === "baha-janabi" ||
          craft.slug === "jouf-stone-carving"
            ? {
                name: craft.name,
                cardDescription: craft.cardDescription,
                summary: craft.summary,
                materials: [...craft.materials],
                tools: [...craft.tools],
                uses: [...craft.uses],
                steps: [...craft.steps],
                isUnderDocumentation: craft.isUnderDocumentation,
              }
            : {}),
          image: craft.image,
          imageAlt: craft.imageAlt,
          methodNote: craft.methodNote,
          references: craft.references.map((reference) => ({ ...reference })),
        })
        .where(eq(naqshCraftsTable.slug, craft.slug));
    }

    const [savedCraft] = await db
      .select({ id: naqshCraftsTable.id })
      .from(naqshCraftsTable)
      .where(eq(naqshCraftsTable.slug, craft.slug))
      .limit(1);

    if (!savedCraft) {
      throw new Error(`Unable to seed the Naqsh craft record: ${craft.slug}`);
    }

    if (regionScopedSlugs.has(craft.slug)) {
      await db
        .delete(naqshCraftRegionsTable)
        .where(eq(naqshCraftRegionsTable.craftId, savedCraft.id));
    }

    await db
      .insert(naqshCraftRegionsTable)
      .values(
        craft.regions.map(({ slug, displayName }) => ({
          craftId: savedCraft.id,
          regionSlug: slug,
          displayName,
        })),
      )
      .onConflictDoNothing();
  }
}
