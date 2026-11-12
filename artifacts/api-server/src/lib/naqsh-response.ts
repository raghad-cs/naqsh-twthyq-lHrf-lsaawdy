import type { NaqshDraft, NaqshDraftFields } from "@workspace/db";

export const EMPTY_NAQSH_FIELDS = {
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
} satisfies NaqshDraftFields;

export function normalizedNaqshFields(
  value: unknown,
): NaqshDraftFields {
  const stored =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const stringValue = (key: string, maxLength: number) =>
    typeof stored[key] === "string"
      ? stored[key].trim().slice(0, maxLength)
      : "";

  const regionSlug = stored.adminRegionSlug;
  return {
    craftName: stringValue("craftName", 160),
    region: stringValue("region", 120),
    adminRegionSlug:
      typeof regionSlug === "string" && regionSlug.length <= 60
        ? regionSlug
        : null,
    locality: stringValue("locality", 120),
    knowledgeHolderName: stringValue("knowledgeHolderName", 160),
    tools: stringValue("tools", 2000),
    materials: stringValue("materials", 2000),
    steps: stringValue("steps", 4000),
    uses: stringValue("uses", 2000),
    story: stringValue("story", 8000),
    storytellerName: stringValue("storytellerName", 160),
  };
}

export function toNaqshDraftResponse(draft: NaqshDraft) {
  return {
    id: draft.id,
    originalText: draft.originalText,
    fields: normalizedNaqshFields(draft.fields),
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
    submittedAt: draft.submittedAt?.toISOString() ?? null,
    status: draft.status,
    statusNote: draft.statusNote,
    referenceCode: draft.referenceCode,
    consentToPublish: draft.consentToPublish,
    consentToAttribution: draft.consentToAttribution,
    craftSlug: draft.craftSlug,
  };
}
