import { eq } from "drizzle-orm";
import {
  db,
  naqshCraftRegionsTable,
  naqshCraftsTable,
  naqshRegionsTable,
} from "@workspace/db";
import { naqshCraftSeeds, naqshRegions } from "../data/naqsh-catalog";

/**
 * Insert starter reference data once. Conflicts are intentionally ignored:
 * edits made by the team are never overwritten on a later server restart.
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

    const [savedCraft] = await db
      .select({ id: naqshCraftsTable.id })
      .from(naqshCraftsTable)
      .where(eq(naqshCraftsTable.slug, craft.slug))
      .limit(1);

    if (!savedCraft) {
      throw new Error(`Unable to seed the Naqsh craft record: ${craft.slug}`);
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
