import { and, eq } from "drizzle-orm";
import {
  db,
  naqshCraftRegionsTable,
  naqshCraftsTable,
  naqshRegionsTable,
} from "@workspace/db";
import { naqshCraftSeeds, naqshRegions } from "../data/naqsh-catalog";

const regionScopedSlugs = new Set(["sadu", "khous"]);

/**
 * Insert starter reference data once. Existing catalog edits are preserved.
 * Story text is filled only when the current record has no team-authored text.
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
        craftStory: craft.craftStory,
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

    await db
      .update(naqshCraftsTable)
      .set({ craftStory: craft.craftStory })
      .where(
        and(
          eq(naqshCraftsTable.slug, craft.slug),
          eq(naqshCraftsTable.craftStory, ""),
        ),
      );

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
