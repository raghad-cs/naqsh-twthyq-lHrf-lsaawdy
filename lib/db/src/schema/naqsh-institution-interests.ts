import { createInsertSchema } from "drizzle-zod";
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const naqshInstitutionInterestInputSchema = z
  .object({
    organizationName: z.string().trim().min(2).max(160),
    contactEmail: z.string().trim().email().max(320),
    needDescription: z.string().trim().min(10).max(2000),
  })
  .strict();

export const naqshInstitutionInterestsTable = pgTable(
  "naqsh_institution_interests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationName: text("organization_name").notNull(),
    contactEmail: text("contact_email").notNull(),
    needDescription: text("need_description").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("naqsh_institution_interests_created_at_idx").on(table.createdAt)],
);

export const insertNaqshInstitutionInterestSchema = createInsertSchema(
  naqshInstitutionInterestsTable,
).omit({
  id: true,
  createdAt: true,
});

export type NaqshInstitutionInterestInput = z.infer<
  typeof naqshInstitutionInterestInputSchema
>;
export type NaqshInstitutionInterest = typeof naqshInstitutionInterestsTable.$inferSelect;
