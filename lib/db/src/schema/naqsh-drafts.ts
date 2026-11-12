import {
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export type NaqshDraftFields = {
  craftName: string;
  region: string;
  tools: string;
  materials: string;
  steps: string;
  story: string;
  storytellerName: string;
};

export const naqshDraftsTable = pgTable("naqsh_drafts", {
  id: uuid("id").defaultRandom().primaryKey(),
  originalText: text("original_text").notNull().default(""),
  fields: jsonb("fields")
    .$type<NaqshDraftFields>()
    .notNull()
    .default({
      craftName: "",
      region: "",
      tools: "",
      materials: "",
      steps: "",
      story: "",
      storytellerName: "",
    }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type NaqshDraft = typeof naqshDraftsTable.$inferSelect;
export type InsertNaqshDraft = typeof naqshDraftsTable.$inferInsert;
