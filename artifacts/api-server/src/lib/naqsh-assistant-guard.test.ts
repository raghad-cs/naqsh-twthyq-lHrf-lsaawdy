import { test } from "node:test";
import assert from "node:assert/strict";
import { ASSISTANT_LIMITS, AssistantBudget, AssistantTurnCache } from "./naqsh-assistant-guard";

test("one complete documentation journey fits, then the draft budget reports its actual remaining wait", () => {
  const budget = new AssistantBudget();
  for (let i = 0; i < 16; i++) assert.equal(budget.consume("visitor", "draft", 1000).allowed, true);
  assert.deepEqual(budget.consume("visitor", "draft", 61000), { allowed: false, retryAfterSeconds: 3540 });
  assert.equal(budget.consume("visitor", "draft", 1000 + ASSISTANT_LIMITS.windowMs).allowed, true);
});

test("a blocked draft does not burn another scope; the session limit remains enforced", () => {
  const budget = new AssistantBudget();
  for (let i = 0; i < 16; i++) budget.consume("visitor", "first", 0);
  for (let i = 0; i < 50; i++) assert.equal(budget.consume("visitor", "first", 1).allowed, false);
  for (let i = 0; i < 8; i++) assert.equal(budget.consume("visitor", "second", 1).allowed, true);
  assert.equal(budget.consume("visitor", "second", 2).allowed, false);
});

test("the project-wide guard remains bounded across visitors and drafts", () => {
  const budget = new AssistantBudget();
  for (let i = 0; i < 80; i++) assert.equal(budget.consume(`visitor-${i}`, `draft-${i}`, 0).allowed, true);
  assert.deepEqual(budget.consume("another", "another", 30000), { allowed: false, retryAfterSeconds: 3570 });
});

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
