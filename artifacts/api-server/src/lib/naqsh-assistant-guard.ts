import { createHash } from "node:crypto";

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
