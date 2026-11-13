import { createInsertSchema } from "drizzle-zod";
import {
  boolean,
  integer,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const naqshRoleEnum = pgEnum("naqsh_role", ["contributor", "admin"]);
export const naqshSubmissionStatusEnum = pgEnum("naqsh_submission_status", [
  "draft",
  "pending",
  "needs_changes",
  "rejected",
  "approved",
]);

export const naqshUsersTable = pgTable("naqsh_users", {
  userId: text("user_id").primaryKey(),
  role: naqshRoleEnum("role").notNull().default("contributor"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const naqshRegionsTable = pgTable("naqsh_regions", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull(),
});

export const naqshCraftsTable = pgTable(
  "naqsh_crafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    cardDescription: text("card_description").notNull(),
    summary: text("summary").notNull(),
    craftStory: text("craft_story").notNull().default(""),
    image: text("image").notNull().default(""),
    imageAlt: text("image_alt").notNull().default(""),
    materials: jsonb("materials").$type<string[]>().notNull().default([]),
    tools: jsonb("tools").$type<string[]>().notNull().default([]),
    uses: jsonb("uses").$type<string[]>().notNull().default([]),
    steps: jsonb("steps").$type<string[]>().notNull().default([]),
    methodNote: text("method_note").notNull().default(""),
    isUnderDocumentation: boolean("is_under_documentation").notNull().default(true),
    isPublic: boolean("is_public").notNull().default(false),
    references: jsonb("references")
      .$type<Array<{ title: string; url: string }>>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("naqsh_crafts_slug_unique").on(table.slug)],
);

export const naqshCraftRegionsTable = pgTable(
  "naqsh_craft_regions",
  {
    craftId: uuid("craft_id")
      .notNull()
      .references(() => naqshCraftsTable.id, { onDelete: "cascade" }),
    regionSlug: text("region_slug")
      .notNull()
      .references(() => naqshRegionsTable.slug, { onDelete: "restrict" }),
    displayName: text("display_name").notNull(),
  },
  (table) => [
    uniqueIndex("naqsh_craft_region_unique").on(table.craftId, table.regionSlug),
    index("naqsh_craft_regions_region_idx").on(table.regionSlug),
  ],
);

export const naqshDraftFieldsSchema = z
  .object({
    craftName: z.string().max(160),
    region: z.string().max(120),
    adminRegionSlug: z.string().max(60).nullable(),
    locality: z.string().max(120),
    knowledgeHolderName: z.string().max(160),
    tools: z.string().max(2000),
    materials: z.string().max(2000),
    steps: z.string().max(4000),
    uses: z.string().max(2000),
    story: z.string().max(8000),
    storytellerName: z.string().max(160),
  })
  .strict();

export const naqshDraftInputSchema = z
  .object({
    originalText: z.string().max(12000),
    fields: naqshDraftFieldsSchema,
  })
  .strict();

export const naqshSubmitInputSchema = z
  .object({
    consentToPublish: z.boolean(),
    consentToAttribution: z.boolean(),
  })
  .strict();

export const naqshReviewInputSchema = z
  .object({
    action: z.enum(["approve", "request_changes", "reject"]),
    note: z.string().max(2000),
    craftSlug: z.string().max(80),
    adminRegionSlug: z.string().max(60),
    locality: z.string().max(120),
    fields: naqshDraftFieldsSchema,
  })
  .strict();

export const naqshCraftInputSchema = z
  .object({
    name: z.string().min(2).max(160),
    cardDescription: z.string().max(500),
    summary: z.string().max(4000),
    materials: z.array(z.string().max(200)).max(50),
    tools: z.array(z.string().max(200)).max(50),
    uses: z.array(z.string().max(200)).max(50),
    steps: z.array(z.string().max(500)).max(50),
    methodNote: z.string().max(500),
    regionSlugs: z.array(z.string().max(60)).max(13),
  })
  .strict();

export const naqshDraftsTable = pgTable(
  "naqsh_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: text("owner_user_id"),
    originalText: text("original_text").notNull().default(""),
    fields: jsonb("fields")
      .$type<z.infer<typeof naqshDraftFieldsSchema>>()
      .notNull()
      .default({
        craftName: "",
        region: "",
        adminRegionSlug: null,
        locality: "",
        knowledgeHolderName: "",
        tools: "",
        materials: "",
        steps: "",
        uses: "",
        story: "",
        storytellerName: "",
      }),
    status: naqshSubmissionStatusEnum("status").notNull().default("draft"),
    statusNote: text("status_note"),
    referenceCode: text("reference_code"),
    consentToPublish: boolean("consent_to_publish").notNull().default(false),
    consentToAttribution: boolean("consent_to_attribution").notNull().default(false),
    craftSlug: text("craft_slug").references(() => naqshCraftsTable.slug, {
      onDelete: "set null",
    }),
    reviewerUserId: text("reviewer_user_id"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("naqsh_drafts_owner_idx").on(table.ownerUserId, table.updatedAt),
    index("naqsh_drafts_status_idx").on(table.status, table.submittedAt),
    uniqueIndex("naqsh_drafts_reference_code_unique").on(table.referenceCode),
  ],
);

export const insertNaqshDraftSchema = createInsertSchema(naqshDraftsTable)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    status: true,
    statusNote: true,
    referenceCode: true,
    reviewerUserId: true,
    reviewedAt: true,
    submittedAt: true,
    consentToPublish: true,
    consentToAttribution: true,
    craftSlug: true,
  })
  .extend({
    originalText: z.string().max(12000),
    fields: naqshDraftFieldsSchema,
  });

export type NaqshUser = typeof naqshUsersTable.$inferSelect;
export type NaqshRegion = typeof naqshRegionsTable.$inferSelect;
export type NaqshCraft = typeof naqshCraftsTable.$inferSelect;
export type NaqshCraftRegion = typeof naqshCraftRegionsTable.$inferSelect;
export type NaqshDraft = typeof naqshDraftsTable.$inferSelect;
export type InsertNaqshDraft = z.infer<typeof insertNaqshDraftSchema>;
export type NaqshDraftFields = z.infer<typeof naqshDraftFieldsSchema>;
export type NaqshCraftInput = z.infer<typeof naqshCraftInputSchema>;
export type NaqshReviewInput = z.infer<typeof naqshReviewInputSchema>;
export type NaqshSubmitInput = z.infer<typeof naqshSubmitInputSchema>;
