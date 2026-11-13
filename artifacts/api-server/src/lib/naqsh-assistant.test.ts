import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AssistantResponseError,
  assistantOutputSchema,
  assistantResponseFormat,
  buildAssistantMessages,
  mergeAssistantFields,
  parseAssistantCompletion,
  questionPrompts,
  selectAssistantQuestion,
  type AssistantOutput,
} from "./naqsh-assistant";
import { normalizedNaqshFields } from "./naqsh-response";
import { naqshProviderFailure, naqshProviderFailureMessage } from "./naqsh-provider-error";
import {
  AssistantDraftConflictError,
  runAssistantTurn,
} from "./naqsh-assistant-turn";

// Local contract fixtures only. Never import the SDK or call the live provider.
globalThis.fetch = async () => {
  throw new Error("External requests are forbidden in the assistant unit tests");
};

const regions = [
  { slug: "riyadh", name: "الرياض" },
  { slug: "qassim", name: "القصيم" },
  { slug: "eastern", name: "المنطقة الشرقية" },
];
const originalText =
  "أسمي هذه الحرفة نسج السلال. أستخدم سعف النخيل ومقصًا. أقص السعف ثم أضفره في الرياض.";
const blank = () => normalizedNaqshFields({ story: originalText });
const nullFields = () => Object.fromEntries(
  Object.keys(assistantOutputSchema.shape.fields.shape).map((key) => [key, null]),
);
function output(
  fields: Partial<AssistantOutput["fields"]> = {},
  questionKey: AssistantOutput["questionKey"] = "locality",
  question: string | null = "هل تتذكر اسم القرية؟",
): AssistantOutput {
  return assistantOutputSchema.parse({
    fields: { ...nullFields(), ...fields }, questionKey, question,
  });
}
function completion(data: unknown, finishReason = "stop", refusal: string | null = null) {
  return {
    choices: [{
      finish_reason: finishReason,
      message: { content: JSON.stringify(data), refusal },
    }],
  };
}

test("an explicitly mentioned Al-Ahsa locality links to Eastern without changing the original story", () => {
  const story = "أبي أوثق حرفة صناعة الخوص في الأحساء. يستخدمون أوراق النخيل لصناعة السلال وسفرة الطعام. يجهزون الخوص وينقعونه بالماء عشان يلين، وبعدها يجدلونه ويشكلونه حسب القطعة المطلوبة";
  const current = normalizedNaqshFields({ story });
  const merged = mergeAssistantFields(current, output({
    craftName: "صناعة الخوص", locality: "الأحساء", materials: "أوراق النخيل",
    uses: "صناعة السلال وسفرة الطعام",
    steps: "تجهيز الخوص ونقعه بالماء حتى يلين، ثم جدله وتشكيله حسب القطعة المطلوبة",
  }).fields, regions);
  assert.equal(merged.locality, "الأحساء");
  assert.equal(merged.region, "المنطقة الشرقية");
  assert.equal(merged.adminRegionSlug, "eastern");
  assert.equal(merged.materials, "أوراق النخيل");
  assert.equal(merged.story, story);
  const next = selectAssistantQuestion(merged, { questionKey: "tools", question: "ما الأدوات المستخدمة؟" });
  assert.equal(next.questionKey, "tools");
  assert.equal(next.finished, false);
});

test("the full extraction and follow-up journey preserves known facts and advances without a turn cap", async () => {
  const story = "أبي أوثق حرفة صناعة الخوص في الأحساء. يستخدمون أوراق النخيل لصناعة السلال وسفرة الطعام. يجهزون الخوص وينقعونه بالماء عشان يلين، وبعدها يجدلونه ويشكلونه حسب القطعة المطلوبة";
  let saved = normalizedNaqshFields({ story });
  let providerCalls = 0;
  const first = await runAssistantTurn({
    originalText: story, answer: "", firstQuestion: true, currentFields: saved, regions,
  }, {
    complete: async () => {
      providerCalls++;
      return completion(output({
        craftName: "صناعة الخوص", region: "الأحساء", locality: "الأحساء",
        materials: "أوراق النخيل", uses: "صناعة السلال وسفرة الطعام",
        steps: "تجهيز الخوص ونقعه بالماء حتى يلين، ثم جدله وتشكيله حسب القطعة المطلوبة",
      }, "tools", "ما الأدوات المستخدمة؟"));
    },
    saveFields: async (fields) => { saved = structuredClone(fields); return structuredClone(saved); },
  });
  assert.equal(first.fields.craftName, "صناعة الخوص");
  assert.equal(first.fields.locality, "الأحساء");
  assert.equal(first.fields.adminRegionSlug, "eastern");
  assert.equal(first.fields.region, "المنطقة الشرقية");
  assert.equal(first.fields.materials, "أوراق النخيل");
  assert.equal(first.fields.uses, "صناعة السلال وسفرة الطعام");
  assert.match(first.fields.steps, /ينقعه بالماء|نقعه بالماء/);
  assert.equal(first.fields.story, story);
  assert.equal(first.questionKey, "tools");

  // Match route behavior: persist the participant's answer before requesting
  // the next single question.
  saved = { ...saved, tools: "وعاء للنقع وسكين صغيرة" };
  const second = await runAssistantTurn({
    originalText: story, answer: "وعاء للنقع وسكين صغيرة", firstQuestion: false,
    currentFields: saved, regions,
  }, {
    complete: async () => {
      providerCalls++;
      return completion(output({}, "tools", "ما الأدوات المستخدمة؟"));
    },
    saveFields: async (fields) => { saved = structuredClone(fields); return structuredClone(saved); },
  });
  assert.equal(second.fields.tools, "وعاء للنقع وسكين صغيرة");
  assert.notEqual(second.questionKey, "tools");
  assert.equal(second.questionKey, "knowledgeHolderName");
  assert.equal(providerCalls, 2);
  assert.equal(saved.story, story);
});

test("literal null and undefined field values remain missing and cannot be extracted as facts", () => {
  const current = normalizedNaqshFields({
    story: originalText, craftName: "null", tools: " undefined ",
    materials: null, steps: "غير موثّق", region: "undefined", adminRegionSlug: "null",
  });
  assert.equal(current.craftName, "");
  assert.equal(current.tools, "");
  assert.equal(current.materials, "");
  assert.equal(current.steps, "غير موثّق");
  assert.equal(current.region, "");
  assert.equal(current.adminRegionSlug, null);
  const merged = mergeAssistantFields(current, output({
    craftName: "null", tools: "undefined", materials: null, region: "undefined",
  }).fields, regions);
  assert.equal(merged.craftName, "");
  assert.equal(merged.tools, "");
  assert.equal(merged.materials, "");
  assert.equal(selectAssistantQuestion(merged, output({}, "craftName", questionPrompts.craftName)).questionKey, "craftName");
});

test("a literal null assistant question falls back to a real missing-field question", () => {
  const current = normalizedNaqshFields({
    story: originalText, craftName: "نسج السلال", adminRegionSlug: "riyadh",
    region: "الرياض",
  });
  assert.deepEqual(
    selectAssistantQuestion(current, { questionKey: "tools", question: "null" }),
    { questionKey: "tools", question: questionPrompts.tools, finished: false },
  );
});

test("provider limit errors preserve safe status, code and an actual retry wait", () => {
  const failure = naqshProviderFailure({
    status: 429,
    code: "rate_limit_exceeded",
    type: "requests",
    headers: new Headers({ "Retry-After": "12" }),
    message: "must not leak",
  });
  assert.deepEqual(failure, {
    status: 429,
    code: "rate_limit_exceeded",
    type: "requests",
    retryAfterSeconds: 12,
  });
  assert.match(naqshProviderFailureMessage(failure, "المساعد"), /حدّ الطلبات لديه/);
  assert.match(
    naqshProviderFailureMessage({ status: 429, code: "insufficient_quota" }, "تحويل الصوت"),
    /الحصة أو الرصيد المتاح/,
  );
  assert.match(
    naqshProviderFailureMessage({ status: 400, code: "billing_hard_limit_reached" }, "المساعد"),
    /الحصة أو الرصيد المتاح/,
  );
  assert.match(
    naqshProviderFailureMessage({ status: 401, code: "invalid_api_key" }, "المساعد"),
    /HTTP 401، رمز المزوّد: invalid_api_key/,
  );
  assert.ok(!JSON.stringify(failure).includes("must not leak"));
});

test("Al-Ahsa mapping is not inferred from a craft name or used to overwrite an explicit region", () => {
  const craftOnly = mergeAssistantFields(blank(), output({ craftName: "خوص الأحساء" }).fields, regions);
  assert.equal(craftOnly.adminRegionSlug, null);
  const explicit = normalizedNaqshFields({ region: "الرياض", adminRegionSlug: "riyadh" });
  const merged = mergeAssistantFields(explicit, output({ locality: "الأحساء" }).fields, regions);
  assert.equal(merged.adminRegionSlug, "riyadh");
  assert.equal(merged.region, "الرياض");
});

test("regression: Al-Ahsa returned in region is moved to locality and never re-asked as an administrative area", () => {
  const merged = mergeAssistantFields(blank(), output({
    craftName: "حرفة صناعة الخوص", region: "الأحساء",
    materials: "أوراق النخيل", uses: "السلال وسفرة الطعام",
    steps: "تجهيز الخوص ونقعه بالماء ثم جدله وتشكيله",
  }).fields, regions);
  assert.equal(merged.locality, "الأحساء");
  assert.equal(merged.region, "المنطقة الشرقية");
  assert.equal(merged.adminRegionSlug, "eastern");
  const next = selectAssistantQuestion(merged, {
    questionKey: "adminRegionSlug", question: "في أي منطقة إدارية عرفت هذه الحرفة؟",
  });
  assert.equal(next.questionKey, "tools");
  assert.equal(next.question, questionPrompts.tools);
});

test("initial request sends the original once and omits empty fields from known facts", () => {
  const currentFields = { ...blank(), tools: "غير موثّق" };
  const messages = buildAssistantMessages({
    originalText, answer: "", firstQuestion: true, currentFields, regions,
  });
  const data = JSON.parse(messages[1].content);
  assert.equal(data.originalStory, originalText);
  assert.equal(data.answer, "");
  assert.deepEqual(data.knownFields, { tools: "غير موثّق" });
  assert.ok(data.allowedQuestionKeys.includes("craftName"));
  assert.ok(!data.allowedQuestionKeys.includes("tools"));
  assert.ok(!data.allowedQuestionKeys.includes("story"));
  assert.equal(messages[1].content.split(originalText).length - 1, 1);
  assert.deepEqual(currentFields, { ...blank(), tools: "غير موثّق" });
});

test("follow-up sends the new answer and preserved known fields without echoing the story", () => {
  const messages = buildAssistantMessages({
    originalText, answer: "  للاستعمال المنزلي  ", firstQuestion: false,
    currentFields: { ...blank(), craftName: "نسج السلال" }, regions,
  });
  const data = JSON.parse(messages[1].content);
  assert.equal(data.originalStory, "");
  assert.equal(data.answer, "للاستعمال المنزلي");
  assert.deepEqual(data.knownFields, { craftName: "نسج السلال" });
  assert.ok(!data.allowedQuestionKeys.includes("craftName"));
});

test("provider receives a strict schema with every extraction field explicitly nullable", () => {
  assert.equal(assistantResponseFormat.type, "json_schema");
  assert.equal(assistantResponseFormat.json_schema.strict, true);
  const schema = assistantResponseFormat.json_schema.schema;
  assert.equal(schema.additionalProperties, false);
  const fieldsSchema = schema.properties?.fields as Record<string, unknown>;
  assert.equal(fieldsSchema.additionalProperties, false);
  assert.equal(
    (fieldsSchema.required as string[]).length,
    Object.keys(assistantOutputSchema.shape.fields.shape).length,
  );
  assert.ok(!(fieldsSchema.required as string[]).includes("story"));
});

test("legacy empty fields object and omitted field keys are rejected, not silently accepted", () => {
  assert.throws(
    () => parseAssistantCompletion(completion({
      fields: {}, questionKey: "craftName", question: questionPrompts.craftName,
    })),
    (error) => error instanceof AssistantResponseError && error.reason === "invalid_fields",
  );
});

test("valid extraction fills the card and its visible region name without changing the original", () => {
  const current = blank();
  const snapshot = structuredClone(current);
  const extracted = output({
    craftName: "نسج السلال", tools: "مقصًا", materials: "سعف النخيل",
    steps: "أقص السعف ثم أضفره", adminRegionSlug: "riyadh", region: "الرياض",
  });
  const parsed = parseAssistantCompletion(completion(extracted));
  const merged = mergeAssistantFields(current, parsed.fields, regions);
  assert.equal(merged.craftName, "نسج السلال");
  assert.equal(merged.tools, "مقصًا");
  assert.equal(merged.materials, "سعف النخيل");
  assert.equal(merged.steps, "أقص السعف ثم أضفره");
  assert.equal(merged.adminRegionSlug, "riyadh");
  assert.equal(merged.region, "الرياض");
  assert.equal(merged.story, originalText);
  assert.equal(merged.uses, "");
  assert.equal(merged.knowledgeHolderName, "");
  assert.deepEqual(current, snapshot);
});

test("user edits and unknown answers are immutable during merging", () => {
  const current = {
    ...blank(), craftName: "مصطلح محلي", tools: "غير موثّق",
    adminRegionSlug: null, region: "غير موثّق",
  };
  const merged = mergeAssistantFields(current, output({
    craftName: "اسم آخر", tools: "مطرقة", region: "الرياض", adminRegionSlug: "riyadh",
  }).fields, regions);
  assert.equal(merged.craftName, "مصطلح محلي");
  assert.equal(merged.tools, "غير موثّق");
  assert.equal(merged.region, "غير موثّق");
  assert.equal(merged.adminRegionSlug, null);
  assert.equal(merged.story, originalText);
});

test("region name alone resolves its canonical slug and slug alone fills the visible name", () => {
  const byName = mergeAssistantFields(blank(), output({ region: "منطقة الرياض" }).fields, regions);
  assert.equal(byName.adminRegionSlug, "riyadh");
  assert.equal(byName.region, "الرياض");
  const bySlug = mergeAssistantFields(blank(), output({ adminRegionSlug: "qassim" }).fields, regions);
  assert.equal(bySlug.adminRegionSlug, "qassim");
  assert.equal(bySlug.region, "القصيم");
});

test("unknown or contradictory region identifiers cannot create a false region association", () => {
  const invalid = mergeAssistantFields(blank(), output({ adminRegionSlug: "not-a-region" }).fields, regions);
  assert.equal(invalid.adminRegionSlug, null);
  assert.equal(invalid.region, "");
  assert.throws(
    () => mergeAssistantFields(blank(), output({ region: "الرياض", adminRegionSlug: "qassim" }).fields, regions),
    (error) => error instanceof AssistantResponseError && error.reason === "conflicting_region",
  );
});

test("a previously entered local region name is not overwritten by a different model suggestion", () => {
  const merged = mergeAssistantFields(
    { ...blank(), region: "اسم محلي كما رواه المشارك" },
    output({ region: "الرياض", adminRegionSlug: "riyadh" }).fields,
    regions,
  );
  assert.equal(merged.region, "اسم محلي كما رواه المشارك");
  assert.equal(merged.adminRegionSlug, null);
});

test("a stale model question never re-asks an extracted field or uses mismatched wording", () => {
  const modelOutput = output({ craftName: "نسج السلال" }, "craftName", questionPrompts.craftName);
  const merged = mergeAssistantFields(blank(), modelOutput.fields, regions);
  const next = selectAssistantQuestion(merged, modelOutput);
  assert.equal(next.questionKey, "adminRegionSlug");
  assert.equal(next.question, questionPrompts.adminRegionSlug);
  assert.equal(next.finished, false);
});

test("unknown fields are skipped and completion is determined from stored fields", () => {
  const current = normalizedNaqshFields(Object.fromEntries(
    Object.keys(blank()).map((key) => [key, key === "adminRegionSlug" ? null : "غير موثّق"]),
  ));
  const next = selectAssistantQuestion(current, output({}, "tools", questionPrompts.tools));
  assert.deepEqual(next, { questionKey: null, question: null, finished: true });
});

test("empty, refused, truncated and malformed responses are rejected without merging", () => {
  const current = blank();
  for (const response of [
    { choices: [] },
    completion(output(), "length"),
    completion(output(), "stop", "refused"),
    { choices: [{ finish_reason: "stop", message: { content: "" } }] },
    { choices: [{ finish_reason: "stop", message: { content: "{invalid" } }] },
  ]) assert.throws(() => parseAssistantCompletion(response), AssistantResponseError);
  assert.deepEqual(current, blank());
});

test("empty strings, oversized values and attempts to summarize the story fail validation", () => {
  for (const fields of [
    { ...nullFields(), craftName: "" },
    { ...nullFields(), craftName: "أ".repeat(161) },
    { ...nullFields(), story: "ملخص بديل" },
  ]) {
    assert.throws(() => parseAssistantCompletion(completion({
      fields, questionKey: "locality", question: questionPrompts.locality,
    })), AssistantResponseError);
  }
});

test("no explicit extraction stays empty and asks for clarification without inventing data", () => {
  const parsed = parseAssistantCompletion(completion(output({}, "craftName", questionPrompts.craftName)));
  const merged = mergeAssistantFields(blank(), parsed.fields, regions);
  assert.deepEqual(merged, blank());
  assert.deepEqual(selectAssistantQuestion(merged, parsed), {
    questionKey: "craftName", question: questionPrompts.craftName, finished: false,
  });
});

test("regression: an all-null initial response cannot succeed or return the repeated craft question", async () => {
  const currentFields = blank();
  let saveCalls = 0;
  let providerCalls = 0;
  await assert.rejects(
    runAssistantTurn({
      originalText, answer: "", firstQuestion: true, currentFields, regions,
    }, {
      complete: async () => {
        providerCalls++;
        return completion(output({}, "craftName", questionPrompts.craftName));
      },
      saveFields: async (fields) => { saveCalls++; return fields; },
    }),
    (error) => error instanceof AssistantResponseError && error.reason === "no_extracted_fields",
  );
  assert.equal(providerCalls, 1);
  assert.equal(saveCalls, 0);
  assert.deepEqual(currentFields, blank());
});

test("local pipeline populates, persists, returns and restores actual field values, not just a successful response", async () => {
  const stored = { originalText, fields: blank() };
  let saveCalls = 0;
  const response = await runAssistantTurn({
    originalText: stored.originalText, answer: "", firstQuestion: true,
    currentFields: structuredClone(stored.fields), regions,
  }, {
    complete: async (request) => {
      const sent = JSON.parse(request.messages[1].content);
      assert.equal(sent.originalStory, stored.originalText);
      assert.equal(request.response_format.json_schema.strict, true);
      return completion(output({
        craftName: "نسج السلال", region: "الرياض", adminRegionSlug: "riyadh",
        tools: "مقصًا", materials: "سعف النخيل", steps: "أقص السعف ثم أضفره",
      }, "craftName", questionPrompts.craftName));
    },
    saveFields: async (fields) => {
      saveCalls++;
      assert.equal(fields.craftName, "نسج السلال");
      assert.equal(fields.tools, "مقصًا");
      assert.equal(fields.materials, "سعف النخيل");
      assert.equal(fields.region, "الرياض");
      stored.fields = structuredClone(fields);
      return structuredClone(stored.fields);
    },
  });
  // Simulate serialization and a later read from the persistence adapter.
  const received = JSON.parse(JSON.stringify(response));
  const reloaded = structuredClone(stored);
  assert.equal(saveCalls, 1);
  assert.equal(received.fields.craftName, "نسج السلال");
  assert.equal(received.fields.tools, "مقصًا");
  assert.equal(received.fields.materials, "سعف النخيل");
  assert.equal(received.fields.steps, "أقص السعف ثم أضفره");
  assert.equal(received.fields.adminRegionSlug, "riyadh");
  assert.equal(received.fields.region, "الرياض");
  assert.equal(received.questionKey, "locality");
  assert.equal(received.question, questionPrompts.locality);
  assert.deepEqual(received.fields, reloaded.fields);
  assert.equal(reloaded.originalText, originalText);
  assert.equal(received.fields.story, originalText);
  assert.equal(received.fields.storytellerName, "");
});

test("a saved follow-up answer advances even if the model repeats its old question", async () => {
  const currentFields = {
    ...blank(), craftName: "نسج السلال", adminRegionSlug: "riyadh",
    region: "الرياض", locality: "غير موثّق",
  };
  const response = await runAssistantTurn({
    originalText, answer: "", firstQuestion: false, currentFields, regions,
  }, {
    complete: async () => completion(output({}, "locality", questionPrompts.locality)),
    saveFields: async (fields) => structuredClone(fields),
  });
  assert.equal(response.fields.locality, "غير موثّق");
  assert.equal(response.questionKey, "tools");
  assert.equal(response.question, questionPrompts.tools);
  assert.equal(response.fields.story, originalText);
});

test("an invalid region slug alone does not count as successful extraction", async () => {
  let saveCalls = 0;
  await assert.rejects(runAssistantTurn({
    originalText, answer: "", firstQuestion: true, currentFields: blank(), regions,
  }, {
    complete: async () => completion(output({ adminRegionSlug: "not-a-region" })),
    saveFields: async (fields) => { saveCalls++; return fields; },
  }), (error) => error instanceof AssistantResponseError && error.reason === "no_extracted_fields");
  assert.equal(saveCalls, 0);
});

test("the pipeline rejects persistence that drops populated fields instead of reporting success", async () => {
  await assert.rejects(runAssistantTurn({
    originalText, answer: "", firstQuestion: true, currentFields: blank(), regions,
  }, {
    complete: async () => completion(output({ craftName: "نسج السلال" })),
    saveFields: async () => blank(),
  }), (error) => error instanceof AssistantResponseError && error.reason === "persistence_mismatch");
});

test("a concurrent draft state change cannot be reported as a saved extraction", async () => {
  await assert.rejects(runAssistantTurn({
    originalText, answer: "", firstQuestion: true, currentFields: blank(), regions,
  }, {
    complete: async () => completion(output({ craftName: "نسج السلال" })),
    saveFields: async () => null,
  }), AssistantDraftConflictError);
});

test("provider failures are not retried and do not overwrite the draft", async () => {
  let providerCalls = 0;
  let saveCalls = 0;
  await assert.rejects(runAssistantTurn({
    originalText, answer: "", firstQuestion: true, currentFields: blank(), regions,
  }, {
    complete: async () => { providerCalls++; throw new Error("OFFLINE_PROVIDER_FAILURE"); },
    saveFields: async (fields) => { saveCalls++; return fields; },
  }), /OFFLINE_PROVIDER_FAILURE/);
  assert.equal(providerCalls, 1);
  assert.equal(saveCalls, 0);
});

test("a truncated completion never reaches the persistence adapter", async () => {
  let saveCalls = 0;
  await assert.rejects(runAssistantTurn({
    originalText, answer: "", firstQuestion: true, currentFields: blank(), regions,
  }, {
    complete: async () => completion(output({ craftName: "نسج السلال" }), "length"),
    saveFields: async (fields) => { saveCalls++; return fields; },
  }), AssistantResponseError);
  assert.equal(saveCalls, 0);
});
