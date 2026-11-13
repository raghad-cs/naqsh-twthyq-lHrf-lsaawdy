export function AssistantConsent({
  ready, loading, failed, message, checked, onChange, onRetry,
}: {
  ready: boolean;
  loading: boolean;
  failed: boolean;
  message?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  onRetry: () => void;
}) {
  if (!ready) return <div className="notice" data-testid="status-assistant-unavailable">
    <span>{loading ? 'جارٍ التحقق من حالة المساعد…' : failed
      ? 'تعذّر التحقق من المساعد. النص محفوظ ولم يبدأ الاستخلاص.'
      : message || 'المساعد متوقف. لم يبدأ الاستخلاص؛ يمكنك المتابعة يدويًا.'}</span>
    {!loading && <button type="button" className="button-quiet" onClick={onRetry} data-testid="button-recheck-assistant">إعادة التحقق</button>}
  </div>;
  return <label className="consent-row assistant-send-consent">
    <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} data-testid="check-consent-assistant-send" />
    <span><strong>أوافق على إرسال النص المُراجع وإجاباتي للمساعد</strong><small>يُرسل إلى OpenAI عبر Replit AI Integrations بعد الضغط على المتابعة فقط، لاستخراج ما ذكرته وطرح سؤال واحد عن معلومة ناقصة.</small></span>
  </label>;
}
