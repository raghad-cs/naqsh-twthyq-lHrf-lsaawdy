import { createHash } from "node:crypto";

export const ASSISTANT_LIMITS = { session: 24, draft: 16, global: 80, windowMs: 60 * 60 * 1000 };
type Window = { count: number; expiresAt: number };

/** Check all scopes before consuming any of them. Denials never spend a turn. */
export class AssistantBudget {
  private windows = new Map<string, Window>();
  consume(session: string, draft: string, now = Date.now()) {
    for (const [key, value] of this.windows) {
      if (value.expiresAt <= now) this.windows.delete(key);
    }
    const scopes = [
      { key: `session:${session}`, max: ASSISTANT_LIMITS.session },
      { key: `draft:${session}:${draft}`, max: ASSISTANT_LIMITS.draft },
      { key: "global", max: ASSISTANT_LIMITS.global },
    ];
    const blocked = scopes.map(({ key, max }) => {
      const state = this.windows.get(key);
      return state && state.count >= max ? state.expiresAt : 0;
    });
    const retryAt = Math.max(...blocked);
    if (retryAt) return { allowed: false, retryAfterSeconds: Math.ceil((retryAt - now) / 1000) };
    for (const { key } of scopes) {
      const state = this.windows.get(key) || { count: 0, expiresAt: now + ASSISTANT_LIMITS.windowMs };
      state.count++;
      this.windows.set(key, state);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export function assistantFingerprint(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** Repeated successful turns return their saved result, not another paid call. */
export class AssistantTurnCache<T> {
  private entries = new Map<string, { request: string; fields: string; result: T; expiresAt: number }>();
  get(key: string, request: string, fields: unknown, now = Date.now()) {
    const entry = this.entries.get(key);
    if (!entry || entry.expiresAt <= now || entry.request !== request
      || entry.fields !== assistantFingerprint(fields)) return undefined;
    return entry.result;
  }
  set(key: string, request: string, fields: unknown, result: T, now = Date.now()) {
    for (const [id, entry] of this.entries) if (entry.expiresAt <= now) this.entries.delete(id);
    if (this.entries.size >= 200) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, { request, fields: assistantFingerprint(fields), result, expiresAt: now + 10 * 60 * 1000 });
  }
}
