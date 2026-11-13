export type NaqshProviderFailure = {
  status?: number;
  code?: string;
  type?: string;
  retryAfterSeconds?: number;
};

function safeProviderToken(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(value)
    ? value
    : undefined;
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  const candidate = headers as {
    get?: (key: string) => unknown;
    [key: string]: unknown;
  };
  if (typeof candidate.get === "function") {
    const value = candidate.get(name);
    if (typeof value === "string") return value;
  }
  const entry = Object.entries(candidate).find(
    ([key]) => key.toLowerCase() === name.toLowerCase(),
  );
  return typeof entry?.[1] === "string" ? entry[1] : undefined;
}

function retryAfterSeconds(value: string | undefined, now = Date.now()) {
  if (!value) return undefined;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(Math.ceil(numeric), 30 * 24 * 60 * 60);
  }
  const date = Date.parse(value);
  if (!Number.isFinite(date) || date <= now) return undefined;
  return Math.min(Math.ceil((date - now) / 1000), 30 * 24 * 60 * 60);
}

/** Extract only safe status/code/header metadata from an upstream SDK error. */
export function naqshProviderFailure(error: unknown): NaqshProviderFailure {
  if (!error || typeof error !== "object") return {};
  const detail = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    type?: unknown;
    headers?: unknown;
  };
  const rawStatus = detail.status ?? detail.statusCode;
  const status = typeof rawStatus === "number" && rawStatus >= 400 && rawStatus <= 599
    ? rawStatus
    : undefined;
  return {
    status,
    code: safeProviderToken(detail.code),
    type: safeProviderToken(detail.type),
    retryAfterSeconds: retryAfterSeconds(headerValue(detail.headers, "retry-after")),
  };
}

export function naqshProviderFailureMessage(
  failure: NaqshProviderFailure,
  service: "المساعد" | "تحويل الصوت",
) {
  const category = failure.code ?? failure.type;
  if (category === "insufficient_quota" || category === "billing_hard_limit_reached") {
    return `رفض مزوّد ${service} الطلب بسبب الحصة أو الرصيد المتاح. لم يُعَد الطلب تلقائيًا ولم تُغيّر إعدادات الفوترة.`;
  }
  if (category === "rate_limit_exceeded") {
    return `رفض مزوّد ${service} الطلب بسبب حدّ الطلبات لديه. لم يُعَد الطلب تلقائيًا.`;
  }
  if (category === "requests" || category === "tokens") {
    return `رفض مزوّد ${service} الطلب بسبب حدّ ${category === "requests" ? "عدد الطلبات" : "الرموز"} لديه. لم يُعَد الطلب تلقائيًا.`;
  }
  const details = [
    failure.status ? `HTTP ${failure.status}` : "",
    failure.code ? `رمز المزوّد: ${failure.code}` : "",
    failure.type ? `نوع الرفض: ${failure.type}` : "",
  ].filter(Boolean).join("، ");
  const suffix = details ? ` (${details})` : "";
  return `تعذّر إكمال ${service}${suffix}. لا يظهر سبب أدق في البيانات الآمنة المتاحة، ولم يُعَد الطلب تلقائيًا.`;
}
