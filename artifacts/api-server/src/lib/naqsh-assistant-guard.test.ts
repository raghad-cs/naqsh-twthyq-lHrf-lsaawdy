import { test } from "node:test";
import assert from "node:assert/strict";
import { AssistantTurnCache } from "./naqsh-assistant-guard";

test("successful duplicate turns reuse results only while request and saved fields are unchanged", () => {
  const cache = new AssistantTurnCache<{ question: string }>();
  const result = { question: "ما الأدوات؟" };
  cache.set("owned-draft", "request", { craft: "الخوص" }, result, 0);
  assert.deepEqual(cache.get("owned-draft", "request", { craft: "الخوص" }, 1), result);
  assert.equal(cache.get("other-owner", "request", { craft: "الخوص" }, 1), undefined);
  assert.equal(cache.get("owned-draft", "changed-answer", { craft: "الخوص" }, 1), undefined);
  assert.equal(cache.get("owned-draft", "request", { craft: "السدو" }, 1), undefined);
  assert.equal(cache.get("owned-draft", "request", { craft: "الخوص" }, 600001), undefined);
});
