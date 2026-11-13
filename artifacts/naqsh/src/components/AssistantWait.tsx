import { useEffect, useState } from 'react';

export function savedAssistantWait(id: string): number | null {
  try {
    const until = Number(sessionStorage.getItem(`naqsh-assistant-wait-${id}`));
    return until > Date.now() ? until : null;
  } catch { return null; }
}

export function rememberAssistantWait(id: string, error?: unknown): number | null {
  const failure = error as { status?: number; headers?: Headers } | undefined;
  const header = failure?.status === 429 ? failure.headers?.get('Retry-After') : null;
  const seconds = header ? Number(header) : NaN;
  const until = header ? (Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(header)) : NaN;
  const result = Number.isFinite(until) && until > Date.now() ? until : null;
  try {
    if (result) sessionStorage.setItem(`naqsh-assistant-wait-${id}`, String(result));
    else sessionStorage.removeItem(`naqsh-assistant-wait-${id}`);
  } catch { /* A storage restriction must not block the saved draft. */ }
  return result;
}

export function AssistantWait({ until, onElapsed }: { until: number; onElapsed: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) { window.clearInterval(timer); onElapsed(); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until, onElapsed]);
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  return <p role="status" data-testid="status-assistant-wait">وقت الانتظار المتبقي: {Math.floor(remaining / 60).toLocaleString('ar-SA')} دقيقة و{(remaining % 60).toLocaleString('ar-SA')} ثانية. لن تُعاد المحاولة تلقائيًا.</p>;
}
