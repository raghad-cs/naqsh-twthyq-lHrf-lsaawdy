import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetNaqshAssistantStatusQueryKey, getGetNaqshCraftQueryKey, getGetNaqshDraftQueryKey,
  getGetNaqshTranscriptionStatusQueryKey, getListNaqshCraftsQueryKey,
  getListNaqshAdminCraftsQueryKey, getListNaqshRegionsQueryKey, getListNaqshSubmissionsQueryKey,
  getListNaqshInstitutionInterestsQueryKey,
  useCreateNaqshCraft, useCreateNaqshDraft, useGetNaqshCraft, useGetNaqshDraft,
  useGetNaqshAssistantStatus, useGetNaqshTranscriptionStatus, useListNaqshCrafts,
  useGetNaqshNextQuestion, useListNaqshAdminCrafts, useListNaqshRegions, useListNaqshSubmissions, useReviewNaqshSubmission,
  useCreateNaqshInstitutionInterest, useListNaqshInstitutionInterests,
  useSubmitNaqshDraft, useUpdateNaqshDraft,
} from '@workspace/api-client-react';
import type { NaqshCraft, NaqshCraftInput, NaqshDraft, NaqshDraftFields, NaqshDraftInput, NaqshReviewInput, NaqshInstitutionInterestInput, NaqshAssistantOutput } from '@workspace/api-client-react';
import {
  ArrowLeft, ArrowRight, ChartColumn, Check, CheckCircle2, ChevronLeft, CircleAlert, Clock3,
  FileText, Hand, Info, ListChecks, LockKeyhole, Mail, MapPin, MapPinned, Pencil, RefreshCw,
  Save, Search, ShieldCheck, SlidersHorizontal, Mic, Square, X, BookOpen, ExternalLink,
  Trash2, Upload, AudioLines,
} from 'lucide-react';
import { Link, Route, Switch, Router as WouterRouter, useLocation, useParams } from 'wouter';
import { CRAFTS } from './data/crafts';
import { SaudiRegionsMap } from './components/SaudiRegionsMap';
import { AssistantConsent } from './components/AssistantConsent';
import { AssistantWait, rememberAssistantWait, savedAssistantWait } from './components/AssistantWait';
import { deleteLocalRecording, moveLocalRecording, readLocalRecording, saveLocalRecording, saveLocalTranscript } from './lib/local-audio';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false }, mutations: { retry: false } } });
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const UNKNOWN = 'غير موثّق';
const EMPTY_FIELDS: NaqshDraftFields = {
  craftName: '', region: '', adminRegionSlug: null, locality: '', knowledgeHolderName: '',
  tools: '', materials: '', steps: '', uses: '', story: '', storytellerName: '',
};
const cleanDraftValue = (value: unknown) => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return !trimmed || /^(?:null|undefined)$/i.test(trimmed) ? '' : trimmed;
};
function normalizeDraftFields(value: unknown): NaqshDraftFields {
  const fields = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    craftName: cleanDraftValue(fields.craftName),
    region: cleanDraftValue(fields.region),
    adminRegionSlug: cleanDraftValue(fields.adminRegionSlug) || null,
    locality: cleanDraftValue(fields.locality),
    knowledgeHolderName: cleanDraftValue(fields.knowledgeHolderName),
    tools: cleanDraftValue(fields.tools),
    materials: cleanDraftValue(fields.materials),
    steps: cleanDraftValue(fields.steps),
    uses: cleanDraftValue(fields.uses),
    story: cleanDraftValue(fields.story),
    storytellerName: cleanDraftValue(fields.storytellerName),
  };
}
const QUESTIONS: Array<{ key: keyof NaqshDraftFields; title: string; prompt: string; hint: string; multiline?: boolean }> = [
  { key: 'craftName', title: 'اسم الحرفة', prompt: 'ما اسم الحرفة التي تتحدث عنها؟', hint: 'اكتب الاسم كما تعرفه، أو اختر حرفة من الدليل.' },
  { key: 'adminRegionSlug', title: 'المنطقة', prompt: 'في أي منطقة عرفت هذه الحرفة في تجربتك؟', hint: 'اختر منطقة ذكرتها أنت. يمكنك اختيار «لا أعرف» إن لم تتذكر.' },
  { key: 'locality', title: 'المدينة أو القرية', prompt: 'هل تتذكر مدينة أو قرية بعينها؟', hint: 'يمكن تركها غير موثقة.', },
  { key: 'knowledgeHolderName', title: 'صاحب المعرفة', prompt: 'ممن تعلمت الحرفة أو ممن سمعتها؟', hint: 'يمكنك ترك الاسم غير موثق.' },
  { key: 'tools', title: 'الأدوات', prompt: 'ما الأدوات التي كانت تُستخدم؟', hint: 'اكتب الأسماء باللهجة التي تفضلها.', multiline: true },
  { key: 'materials', title: 'الخامات', prompt: 'ما الخامات التي تتذكر استخدامها؟', hint: 'اكتب ما تعرفه ولو كانت معلومة واحدة.', multiline: true },
  { key: 'steps', title: 'خطوات العمل', prompt: 'كيف كانت تتم الحرفة، خطوة خطوة؟', hint: 'النص الأصلي محفوظ كما كتبته.', multiline: true },
  { key: 'uses', title: 'الاستخدامات', prompt: 'فيم كانت تستخدم المنتجات؟', hint: 'اكتب ما تتذكره فقط.', multiline: true },
  { key: 'story', title: 'الحكاية', prompt: 'هل ترتبط الحرفة بذكرى أو حكاية تود حفظها؟', hint: 'هذه حكايتك أنت، منفصلة عن المعرفة المرجعية.', multiline: true },
  { key: 'storytellerName', title: 'اسم الراوي', prompt: 'ما الاسم الذي تود حفظه مع الرواية؟', hint: 'يمكنك اختيار النشر دون إظهار اسمك في خطوة الموافقات.' },
];
const imageFor = (slug: string, apiImage?: string) => CRAFTS.find((craft) => craft.slug === slug)?.image || apiImage?.trim() || '';
const altFor = (slug: string, apiAlt?: string) => CRAFTS.find((craft) => craft.slug === slug)?.imageAlt || apiAlt || 'صورة لحرفة من الحرف السعودية';
const emptyValue = (value: string) => value.trim() || UNKNOWN;
const assistantTurnKey = (id: string) => ['naqsh-assistant-turn', id];
const assistantConsentKey = (id: string) => ['naqsh-assistant-consent', id];
const assistantErrorKey = (id: string) => ['naqsh-assistant-error', id];
function assistantFailureMessage(error: unknown) {
  const failure = error as { status?: number; data?: { error?: unknown }; headers?: Headers };
  return typeof failure.data?.error === 'string' ? failure.data.error
    : failure.status === 429 ? 'رفض مزوّد المساعد الطلب. بقيت إجابتك في الحقل، ولم يُعَد الطلب تلقائيًا.'
      : 'تعذّر إكمال المساعد. بقي النص والإجابات محفوظة؛ يمكنك إعادة المحاولة أو المتابعة يدويًا.';
}

function App() {
  return <QueryClientProvider client={queryClient}><WouterRouter base={basePath}><SiteShell /></WouterRouter></QueryClientProvider>;
}

function SiteShell() {
  const [location] = useLocation();
  const isExplore = location.startsWith('/explore') || location.startsWith('/craft/');
  return <div className="naqsh-app" dir="rtl">
    <header className="site-header">
      <Link href="/" className="brand" aria-label="نَقش، الصفحة الرئيسية" data-testid="link-home-brand"><span className="brand-mark"><Hand aria-hidden="true" size={22} /></span><span><span className="brand-name">نَقش</span><span className="brand-subtitle">حكايات الحرفة السعودية</span></span></Link>
      <nav className="main-nav" aria-label="التنقل الرئيسي"><Link href="/" className={`nav-link${location === '/' ? ' active' : ''}`} data-testid="link-nav-home">الرئيسية</Link><Link href="/explore" className={`nav-link${isExplore ? ' active' : ''}`} data-testid="link-nav-explore">استكشاف الحرف</Link><Link href="/institutions" className={`nav-link${location.startsWith('/institutions') ? ' active' : ''}`} data-testid="link-nav-institutions">للجهات</Link></nav>
      <div className="header-actions"><Link href="/document" className="header-action" data-testid="link-start-documentation"><FileText aria-hidden="true" /> وثّق حرفة</Link></div>
    </header>
    <main><Switch>
      <Route path="/" component={HomePage} />
      <Route path="/explore" component={ExplorePage} />
      <Route path="/craft/:slug" component={CraftPage} />
      <Route path="/document" component={NewDraftPage} />
      <Route path="/draft/:id" component={DraftPage} />
      <Route path="/team-review" component={ReviewPage} />
      <Route path="/institutions" component={InstitutionsPage} />
      <Route component={NotFoundPage} />
    </Switch></main>
    <footer className="app-footer"><p>نَقش يحفظ ما يرويه الناس، كما يروونه.<br />المعرفة المرجعية وروايات المشاركين مساران منفصلان.</p><details className="footer-sources"><summary>المصادر والتراخيص</summary><p>حدود الخريطة: geoBoundaries (gbOpen ADM1)، بيانات OpenStreetMap / Wambacher (2017)، بترخيص ODbL 1.0. <a href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">geoBoundaries <ExternalLink aria-hidden="true" /></a></p></details></footer>
  </div>;
}

function QueryError({ message, retry, testId = 'status-api-error' }: { message: string; retry?: () => void; testId?: string }) {
  return <div className="error-state" role="alert" data-testid={testId}><CircleAlert aria-hidden="true" /> {message}{retry && <button type="button" className="button-quiet" onClick={retry} data-testid="button-retry-query">إعادة المحاولة</button>}</div>;
}
function LoadingState({ label }: { label: string }) { return <div className="document-panel loading-card" role="status" data-testid="status-loading"><div className="skeleton wide" /><div className="skeleton" /><div className="skeleton short" /><p>{label}</p></div>; }

function HomePage() {
  const query = useListNaqshCrafts(undefined, { query: { queryKey: getListNaqshCraftsQueryKey() } });
  const featuredCrafts = query.data
    ? ['sadu', 'jazan-fishing-nets'].flatMap((slug) => {
      const craft = query.data.find((item) => item.slug === slug);
      return craft ? [craft] : [];
    })
    : [];
  return <div className="page-frame">
    <section className="hero appear"><div><span className="eyebrow">ذاكرة تُروى بأمانة</span><h1>لكل صنعة حكاية<br /><em>تستحق البقاء</em></h1><p className="hero-copy">نحفظ الحرف السعودية وقصص أصحابها، لتبقى معرفتها حيّة للأجيال القادمة</p><div className="hero-actions"><Link href="/explore" className="button-primary" data-testid="link-home-explore">استكشف الحرف <ArrowLeft aria-hidden="true" /></Link><Link href="/document" className="button-secondary" data-testid="link-home-document"><FileText aria-hidden="true" /> وثّق حرفة</Link></div><div className="home-note"><ShieldCheck aria-hidden="true" /><span>كل رواية عامة تمر بمراجعة قبل اعتمادها.</span></div></div><div className="hero-visual"><img className="hero-image" src={`${import.meta.env.BASE_URL}images/home-weaving.jpg`} alt="يدان تجدلان شرائح الخوص" fetchPriority="high" /></div></section>
    <section className="section"><div className="section-heading"><div><span className="eyebrow">دليل الحرف</span><h2>حِرف من تراثنا، ولكل حرفة حكاية.</h2></div><p>استكشف الحرف السعودية، وتعرّف على قصصها وأدواتها وطرق ممارستها عبر مناطق المملكة.</p></div>
      {query.isLoading ? <LoadingState label="جارٍ تحميل دليل الحرف من الخدمة…" /> : query.isError ? <QueryError message="تعذر تحميل الحرف من الخدمة." retry={() => { void query.refetch(); }} /> : featuredCrafts.length ? <CraftCards crafts={featuredCrafts} /> : <div className="empty-state" data-testid="status-home-crafts-empty"><h2>لا توجد حرف منشورة بعد</h2><p>سيظهر هنا محتوى الدليل عند توفره.</p></div>}
      <div className="section-foot-link"><Link href="/explore" className="button-quiet" data-testid="link-home-all-crafts">تصفّح الدليل كاملًا <ArrowLeft aria-hidden="true" /></Link></div>
    </section>
    <section className="section"><div className="promise-band"><span className="promise-icon"><LockKeyhole aria-hidden="true" /></span><div><h3>احكِ لنا عن حرفتك</h3><p>شارك قصتك بصوتك أو بالكتابة، وسنساعدك على توثيق تفاصيلها خطوة بخطوة.</p></div><Link href="/document" className="button-secondary" data-testid="link-home-preserve">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link></div></section>
     <section className="section journey-section"><div className="section-heading"><div><span className="eyebrow">رحلة التوثيق</span><h2>من حكايتك إلى توثيق محفوظ</h2></div></div><div className="journey-rail"><article><span>١</span><div><h3>شارك قصتك</h3><p>تحدّث عن الحرفة أو اكتب ما تعرفه عنها.</p></div></article><article><span>٢</span><div><h3>استكمل التفاصيل</h3><p>أجب عن أسئلة قصيرة حول الحرفة وأدواتها وطريقة ممارستها.</p></div></article><article><span>٣</span><div><h3>راجع توثيقك</h3><p>راجع المعلومات وعدّلها قبل إرسالها للمراجعة.</p></div></article></div></section>
    <section className="section institution-home-callout"><div><span className="eyebrow">نَقش للجهات</span><h2>بيانات منظّمة تدعم حفظ تراثنا</h2><p>تصوّر مقترح لخدمة الجهات الثقافية والسياحية. التوثيق والاستكشاف مجانيان للأفراد.</p></div><Link href="/institutions" className="button-secondary" data-testid="link-home-institutions">تعرّف على النموذج المقترح <ArrowLeft aria-hidden="true" /></Link></section>
  </div>;
}

function InstitutionsPage() {
  const [formOpen, setFormOpen] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [needDescription, setNeedDescription] = useState('');
  const [submittedReference, setSubmittedReference] = useState('');
  const [formError, setFormError] = useState('');
  const createInterest = useCreateNaqshInstitutionInterest();

  const submitInterest = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const data: NaqshInstitutionInterestInput = {
      organizationName: organizationName.trim(),
      contactEmail: contactEmail.trim(),
      needDescription: needDescription.trim(),
    };
    if (data.organizationName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contactEmail) || data.needDescription.length < 10) {
      setFormError('أدخل اسم الجهة وبريدًا صحيحًا ووصفًا للاحتياج من ١٠ أحرف على الأقل.');
      return;
    }
    setFormError('');
    createInterest.mutate({ data }, {
      onSuccess: (result) => {
        setSubmittedReference(result.reference);
        setOrganizationName('');
        setContactEmail('');
        setNeedDescription('');
      },
      onError: () => setFormError('تعذر حفظ الطلب الآن. تحقق من الاتصال وحاول مجددًا.'),
    });
  };

  return <div className="page-frame appear">
    <section className="institution-hero">
      <div className="institution-hero-copy">
        <span className="eyebrow">نَقش للجهات · نموذج مقترح</span>
        <h1 className="page-title">بيانات منظّمة تدعم حفظ تراثنا</h1>
        <p className="page-lead">نطوّر خدمة تساعد الجهات الثقافية والسياحية على استكشاف الحرف الموثّقة وتوزيعها الجغرافي، والاستفادة من تقارير منظّمة في مشاريع حفظ التراث ونشره.</p>
        <p className="institution-availability"><Info aria-hidden="true" /> الخدمة المقترحة ليست متاحة للاستخدام حاليًا. التوثيق والاستكشاف مجانيان للأفراد.</p>
      </div>
      <div className="institution-benefits document-panel">
        <h2>ما الذي قد تدعمه الخدمة؟</h2>
        <ul>
          <li><ChartColumn aria-hidden="true" /> إحصاءات الحرف والروايات الموثّقة.</li>
          <li><MapPinned aria-hidden="true" /> التوزيع الجغرافي حسب المناطق.</li>
          <li><ListChecks aria-hidden="true" /> تحديد المعلومات التي تحتاج استكمالًا.</li>
          <li><FileText aria-hidden="true" /> تقارير قابلة للتصدير.</li>
        </ul>
      </div>
    </section>

    <section className="institution-offer">
      <div className="institution-offer-copy"><span className="eyebrow">تسعير مبدئي مقترح</span><h2>الباقة المؤسسية</h2><p>لجهة ثقافية أو سياحية ترغب في الاستفادة من نموذج الخدمة عند توفره.</p><p className="individual-free-note"><CheckCircle2 aria-hidden="true" /> التوثيق والاستكشاف مجانيان للأفراد.</p></div>
      <div className="institution-price-card document-panel"><span className="proposed-price">سعر مبدئي مقترح</span><strong>٥٬٠٠٠ <small>ريال سنويًا لكل جهة</small></strong><button type="button" className="button-primary" onClick={() => { setFormOpen(true); setSubmittedReference(''); setFormError(''); }} data-testid="button-institution-interest">أبدِ اهتمامك بالخدمة <ArrowLeft aria-hidden="true" /></button><p>إبداء الاهتمام لا ينشئ اشتراكًا ولا يتطلب دفعًا.</p></div>
    </section>

    {formOpen && <div className="institution-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !createInterest.isPending) setFormOpen(false); }}>
      <section className="institution-dialog document-panel" role="dialog" aria-modal="true" aria-labelledby="institution-form-title" data-testid="dialog-institution-interest">
        <button type="button" className="button-quiet institution-dialog-close" onClick={() => setFormOpen(false)} aria-label="إغلاق نموذج الاهتمام" disabled={createInterest.isPending}><X aria-hidden="true" /></button>
        {submittedReference ? <div className="institution-success" role="status" data-testid="status-institution-interest-success"><CheckCircle2 aria-hidden="true" /><h2 id="institution-form-title">تم حفظ طلب الاهتمام</h2><p>رقم الطلب: <strong>{submittedReference}</strong></p><p>هذا الطلب لا يفعّل الخدمة ولا ينشئ اشتراكًا أو دفعًا.</p><button type="button" className="button-primary" onClick={() => setFormOpen(false)}>إغلاق</button></div> : <>
          <span className="eyebrow">نَقش للجهات</span><h2 id="institution-form-title">أبدِ اهتمامك بالخدمة</h2><p className="input-hint">أرسل بيانات الجهة ووصفًا مختصرًا للاحتياج. لا يوجد دفع أو تفعيل اشتراك.</p>
          <form className="institution-interest-form" onSubmit={submitInterest}>
            <label className="field-label" htmlFor="institution-name">اسم الجهة<input className="text-input" id="institution-name" value={organizationName} maxLength={160} onChange={(event) => setOrganizationName(event.target.value)} required data-testid="input-institution-name" /></label>
            <label className="field-label" htmlFor="institution-email">البريد الإلكتروني<input className="text-input" id="institution-email" type="email" autoComplete="email" value={contactEmail} maxLength={320} onChange={(event) => setContactEmail(event.target.value)} required data-testid="input-institution-email" /></label>
            <label className="field-label" htmlFor="institution-need">وصف الاحتياج<textarea className="text-area" id="institution-need" value={needDescription} maxLength={2000} onChange={(event) => setNeedDescription(event.target.value)} minLength={10} required data-testid="input-institution-need" /></label>
            {formError && <div className="error-state" role="alert" data-testid="status-institution-interest-error">{formError}</div>}
            <button type="submit" className="button-primary" disabled={createInterest.isPending} data-testid="button-submit-institution-interest">{createInterest.isPending ? 'جارٍ حفظ الطلب…' : 'إرسال طلب الاهتمام'} <Mail aria-hidden="true" /></button>
          </form>
        </>}
      </section>
    </div>}
  </div>;
}

function CraftCards({ crafts }: { crafts: NaqshCraft[] }) {
  return <div className="craft-grid">{crafts.map((craft) => {
    const regionNames = craft.regions.map((region) => region.displayName || region.name).filter(Boolean);
    return <Link key={craft.slug} href={`/craft/${craft.slug}`} className={`craft-card${craft.slug === 'khous' ? ' khous' : ''}`} data-testid={`card-craft-${craft.slug}`}><div className="craft-card-media"><CraftImage slug={craft.slug} image={craft.image} alt={altFor(craft.slug, craft.imageAlt)} loading="lazy" /></div><div className="craft-card-copy"><h3>{craft.name}</h3><span className="craft-card-region" data-testid={`text-craft-region-${craft.slug}`}><MapPin aria-hidden="true" />{regionNames.length ? regionNames.join('، ') : 'منطقة غير موثقة'}</span><p>{craft.cardDescription}</p></div><div className="craft-card-bottom"><span>تعرّف على الحرفة</span><span className="round-arrow"><ArrowLeft aria-hidden="true" /></span></div></Link>;
  })}</div>;
}

function RegionalStories({ crafts, regionName }: { crafts: NaqshCraft[]; regionName?: string }) {
  const entries = crafts.flatMap((craft) => craft.stories.map((story) => ({ craft, story })));
  if (!entries.length) return null;
  return <section className="regional-stories stories-section" aria-label="روايات المشاركين في المنطقة" data-testid="section-regional-stories"><div className="detail-section-heading"><h2>روايات المشاركين المعتمدة{regionName ? ` في ${regionName}` : ''}</h2><p>تظهر بعد مراجعة فريق نَقش، وهي منفصلة عن المعلومات المرجعية.</p></div><div className="participant-stories">{entries.map(({ craft, story }) => <article className="participant-story" key={story.id}><p className="story-craft-name"><Link href={`/craft/${craft.slug}`}>{craft.name}</Link></p><blockquote>{story.story}</blockquote><p>{story.storytellerName || 'راوٍ غير منسوب'} · {[story.locality, story.regionName].filter(Boolean).join('، ')}</p><time dateTime={story.approvedAt}>اعتمدت في {formatDate(story.approvedAt)}</time></article>)}</div></section>;
}

function CraftImage({ slug, image, alt, loading = 'lazy', className = '' }: { slug: string; image?: string; alt: string; loading?: 'lazy' | 'eager'; className?: string }) {
  const source = imageFor(slug, image);
  return source
    ? <img className={className} src={source} alt={alt} loading={loading} />
    : <div className="craft-image-placeholder" role="img" aria-label={`عنصر بصري بديل لحرفة ${alt}`}><AudioLines aria-hidden="true" /><span>عنصر بصري بديل — لا تتوفر صورة للحرفة حاليًا</span></div>;
}

function ExplorePage() {
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('');
  const params = useMemo(() => ({ ...(search.trim() ? { search: search.trim() } : {}), ...(region ? { region } : {}) }), [search, region]);
  const crafts = useListNaqshCrafts(params, { query: { queryKey: getListNaqshCraftsQueryKey(params) } });
  const regions = useListNaqshRegions({ query: { queryKey: getListNaqshRegionsQueryKey() } });
  const selectedRegion = regions.data?.find((item) => item.slug === region);
  return <div className="page-frame appear"><section className="explore-intro"><span className="eyebrow">دليل الحرف</span><h1 className="page-title">استكشاف الحرف</h1><p className="page-lead">ابحث بالاسم أو اختر منطقة، واستكشف ما أُدرج في الدليل المرجعي.</p></section>
    <section className="section" style={{ borderTop: 0, paddingTop: 24 }}><div className="section-heading"><div><span className="eyebrow">بحث وتصفية</span><h2>ابدأ بما تبحث عنه.</h2></div><p>تظهر الحرفة في كل منطقة ترتبط بها، ولا تُعرض بوصفها حصرية لمنطقة واحدة.</p></div>
      <div className="filter-bar"><label className="search-box"><Search aria-hidden="true" /><span className="visually-hidden">ابحث عن حرفة</span><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم الحرفة" data-testid="input-craft-search" /></label>
        <label className="filter-box"><MapPin aria-hidden="true" /><span className="visually-hidden">تصفية حسب المنطقة</span><select value={region} onChange={(e) => setRegion(e.target.value)} data-testid="select-region-filter"><option value="">كل المناطق</option>{(regions.data || []).map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label></div>
      {regions.isError && <QueryError message="تعذر تحميل قائمة المناطق." retry={() => { void regions.refetch(); }} />}
      {regions.data?.length ? <section className="region-map-panel" aria-labelledby="region-map-title"><div className="region-map-heading"><div><span className="eyebrow">تصفية مكانية</span><h2 id="region-map-title">مناطق الدليل</h2></div><span>اختر منطقة من الخريطة أو القائمة</span></div><SaudiRegionsMap regions={regions.data} selectedRegion={region} onSelect={setRegion} /><div className="region-map region-picker" role="group" aria-label="اختيار منطقة"><button type="button" className={`region-map-item region-map-all${region === '' ? ' selected' : ''}`} aria-pressed={region === ''} onClick={() => setRegion('')} data-testid="button-region-all">كل المناطق</button>{regions.data.map((item) => <button type="button" key={item.slug} className={`region-map-item${region === item.slug ? ' selected' : ''}`} aria-pressed={region === item.slug} onClick={() => setRegion(item.slug)} data-testid={`button-region-${item.slug}`}>{item.name}</button>)}</div></section> : null}
      {crafts.isLoading ? <LoadingState label="جارٍ البحث في الدليل…" /> : crafts.isError ? <QueryError message="تعذر تحميل نتائج البحث." retry={() => { void crafts.refetch(); }} /> : crafts.data?.length ? <CraftCards crafts={crafts.data} /> : region && !search.trim() ? <div className="empty-state explore-empty region-empty" role="status" data-testid="status-region-empty"><span className="empty-icon"><MapPin aria-hidden="true" /></span><h2>لم تُضف حكايات لهذه المنطقة بعد</h2><p>{selectedRegion ? `لم تُضف حكايات إلى ${selectedRegion.name} بعد. يمكنك المشاركة بحكاية.` : 'لم تُضف حكايات لهذه المنطقة بعد.'}</p><Link href={`/document?region=${encodeURIComponent(region)}`} className="button-primary" data-testid="link-region-share-story">شارك بحكاية <ArrowLeft aria-hidden="true" /></Link></div> : <div className="empty-state explore-empty" role="status" data-testid="status-no-crafts"><span className="empty-icon"><Search aria-hidden="true" /></span><h2>لا توجد نتائج مطابقة</h2><p>جرّب اسمًا آخر أو أزل تصفية المنطقة.</p><button type="button" className="button-secondary" onClick={() => { setSearch(''); setRegion(''); }} data-testid="button-reset-craft-filter">إعادة ضبط البحث</button></div>}
      {region && crafts.data?.length ? <RegionalStories crafts={crafts.data} regionName={selectedRegion?.name} /> : null}
     </section><div className="promise-band"><span className="promise-icon"><BookOpen aria-hidden="true" /></span><div><h3>لديك حكاية عن حرفة؟</h3><p>ابدأ التوثيق، وراجع معلوماتك قبل إرسالها.</p></div><Link href="/document" className="button-secondary" data-testid="link-explore-document">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link></div></div>;
}

function CraftPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const query = useGetNaqshCraft(slug, { query: { enabled: !!slug, queryKey: getGetNaqshCraftQueryKey(slug) } });
  const craft = query.data;
  if (query.isLoading) return <div className="page-frame"><LoadingState label="جارٍ تحميل الحرفة ورواياتها المعتمدة…" /></div>;
  if (query.isError || !craft) return <div className="page-frame"><QueryError message="تعذر العثور على هذه الحرفة في الدليل." retry={() => { void query.refetch(); }} /><Link href="/explore" className="button-secondary" data-testid="link-craft-error-explore">العودة إلى الدليل</Link></div>;
  return <div className="page-frame appear"><div style={{ paddingTop: 24 }}><Link href="/explore" className="button-quiet" data-testid="link-back-explore"><ChevronLeft aria-hidden="true" /> العودة إلى استكشاف الحرف</Link></div>
    <section className={`craft-detail-head craft-${craft.slug}`}><div><span className="eyebrow">المعرفة المرجعية</span><h1 className="page-title">{craft.name}</h1><p className="page-lead">{craft.summary}</p></div><div><div className="detail-image-frame"><CraftImage slug={craft.slug} image={craft.image} alt={altFor(craft.slug, craft.imageAlt)} loading="eager" className="detail-image" /></div></div></section>
      {craft.craftStory?.trim() && <section className="detail-section craft-origin-story" data-testid="section-craft-story"><h2>حكاية الحرفة</h2><p className="craft-origin-copy">{craft.craftStory}</p></section>}
     <section className="detail-section"><div className="detail-section-heading"><h2>المناطق المرتبطة</h2></div><div className="region-list">{craft.regions.map((r) => <span className="region-chip" key={r.slug}>{r.displayName || r.name}</span>)}</div></section>
    <section className="detail-section"><h2>الخامات والأدوات</h2><div className="detail-fields"><div className="detail-field"><strong>الخامات</strong><ul>{craft.materials.length ? craft.materials.map((x, i) => <li key={`${i}-${x}`}>{x}</li>) : <li>{UNKNOWN}</li>}</ul></div><div className="detail-field"><strong>الأدوات</strong><ul>{craft.tools.length ? craft.tools.map((x, i) => <li key={`${i}-${x}`}>{x}</li>) : <li>{UNKNOWN}</li>}</ul></div></div></section>
    <section className="detail-section"><h2>الاستخدامات</h2><ul className="use-list">{craft.uses.length ? craft.uses.map((x, i) => <li key={`${i}-${x}`}>{x}</li>) : <li>{UNKNOWN}</li>}</ul></section>
    <section className="detail-section"><h2>مراحل العمل</h2><ol className="craft-steps">{craft.steps.length ? craft.steps.map((x, i) => <li key={`${i}-${x}`}>{x}</li>) : <li>{UNKNOWN}</li>}</ol></section>
    {craft.stories.length > 0 && <section className="detail-section stories-section"><div className="detail-section-heading"><h2>روايات المشاركين المعتمدة</h2><p>مساحة مستقلة عن معلومات الحرفة المرجعية.</p></div><div className="participant-stories">{craft.stories.map((story) => <article className="participant-story" key={story.id} data-testid={`story-approved-${story.id}`}><blockquote>{story.story}</blockquote><p>{story.storytellerName || 'راوٍ غير منسوب'} · {[story.locality, story.regionName].filter(Boolean).join('، ')}</p><time dateTime={story.approvedAt}>اعتمدت في {formatDate(story.approvedAt)}</time></article>)}</div></section>}
    {craft.references.length > 0 && <section className="detail-section references-section"><h2>المراجع</h2><ul className="reference-list">{craft.references.map((reference) => <li key={reference.url}><a href={reference.url} target="_blank" rel="noreferrer">{reference.title}<ExternalLink aria-hidden="true" /></a></li>)}</ul></section>}
    <Link href="/document" className="button-primary" data-testid="link-detail-document"><FileText aria-hidden="true" /> أضف روايتك كتابةً</Link></div>;
}

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MAX_RECORDING_SECONDS = 120;
const ACCEPTED_AUDIO_EXTENSIONS = new Set(['wav', 'mp3', 'webm', 'ogg', 'mp4', 'm4a', 'mpga', 'mpeg']);

function AudioCapture({
  storageKey,
  isReady,
  statusLoading,
  statusError,
  onTranscript,
  onTranscriptManually,
  reviewActions,
  continuationPending = false,
  continueDisabled = false,
  onHasAudio,
  onBusyChange,
  onStorageError,
  onSwitchToWriting,
  showWritingSwitch = false,
  active = true,
  compact = false,
  answerOnly = false,
}: {
  storageKey: string;
  isReady: boolean;
  statusLoading: boolean;
  statusError: boolean;
  onTranscript: (text: string) => boolean | void;
  onTranscriptManually?: (text: string) => boolean | void;
  reviewActions?: ReactNode;
  continuationPending?: boolean;
  continueDisabled?: boolean;
  onHasAudio?: (hasAudio: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  onStorageError?: (message: string) => void;
  onSwitchToWriting?: () => void;
  showWritingSwitch?: boolean;
  active?: boolean;
  compact?: boolean;
  answerOnly?: boolean;
}) {
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [fileName, setFileName] = useState('');
  const [audioError, setAudioError] = useState('');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [savingAudio, setSavingAudio] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [sendAudioConsent, setSendAudioConsent] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const activeRef = useRef(active);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const requestInFlight = useRef(false);
  const transcribedAudio = useRef<Blob | null>(null);
  const recordingId = useRef('');
  const recordingStartPending = useRef(false);
  const audioSavePending = useRef(false);
  const audioUrl = useMemo(() => audioBlob ? URL.createObjectURL(audioBlob) : '', [audioBlob]);
  const persistReviewedTranscript = (value: string) => {
    if (!recordingId.current) return;
    void saveLocalTranscript(storageKey, recordingId.current, value).catch(() => {
      setAudioError('تعذّر حفظ نص التسجيل على هذا الجهاز. أبقِ الصفحة مفتوحة حتى تضيفه إلى البطاقة.');
    });
  };

  useEffect(() => {
    let active = true;
    void readLocalRecording(storageKey).then((stored) => {
      if (!active || !stored) return;
      setAudioBlob(stored.blob);
      setFileName(stored.fileName);
      recordingId.current = stored.recordingId;
      setTranscript(stored.transcript);
      if (stored.transcribed) transcribedAudio.current = stored.blob;
      onHasAudio?.(true);
    }).catch(() => {
      if (active) setAudioError('تعذّر استعادة التسجيل المحفوظ على هذا الجهاز.');
    });
    return () => { active = false; };
  }, [storageKey, onHasAudio]);

  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(Math.min(elapsed, MAX_RECORDING_SECONDS));
      if (elapsed >= MAX_RECORDING_SECONDS) stopRecording();
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);
  useEffect(() => () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
  }, []);
  useEffect(() => {
    activeRef.current = active;
    if (!active && recorder.current?.state === 'recording') recorder.current.stop();
  }, [active]);

  const storeAudio = async (blob: Blob, name: string) => {
    audioSavePending.current = true;
    setSavingAudio(true);
    try {
      const savedRecordingId = await saveLocalRecording(storageKey, blob, name);
      setAudioBlob(blob);
      setFileName(name);
      recordingId.current = savedRecordingId;
      setTranscript('');
      transcribedAudio.current = null;
      setSeconds(0);
      setSendAudioConsent(false);
      onHasAudio?.(true);
      setAudioError('');
      onStorageError?.('');
    } catch {
      const message = audioBlob ? 'تعذّر حفظ التسجيل الجديد؛ بقي التسجيل السابق محفوظًا.' : 'تعذّر حفظ التسجيل على هذا الجهاز. أعد المحاولة قبل المتابعة.';
      setAudioError(message);
      onStorageError?.(message);
    } finally {
      audioSavePending.current = false;
      setSavingAudio(false);
    }
  };

  const startRecording = async () => {
    if (recordingStartPending.current || audioSavePending.current || recording || transcribing || continuationPending) return;
    if (audioBlob && !window.confirm('هل تريد إعادة التسجيل؟ لن يُستبدل التسجيل إلا بعد حفظ الجديد. يبقى نص البطاقة والإجابات، ويُمسح فقط النص المحوّل غير المضاف لمنع خلط التسجيلين.')) return;
    setAudioError('');
    setSendAudioConsent(false);
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setAudioError('التسجيل غير مدعوم في هذا المتصفح. يمكنك رفع ملف صوتي أو الكتابة.');
      return;
    }
    recordingStartPending.current = true;
    try {
      const activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activeRef.current) {
        activeStream.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = activeStream;
      const hadPreviousAudio = Boolean(audioBlob);
      const supportedMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const mediaRecorder = supportedMime
        ? new MediaRecorder(activeStream, { mimeType: supportedMime })
        : new MediaRecorder(activeStream);
      recorder.current = mediaRecorder;
      chunks.current = [];
      mediaRecorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      mediaRecorder.onstop = () => {
        // MediaRecorder dispatches the final dataavailable before stop. Build and
        // persist only after that event, then unlock sending the audio.
        const blob = new Blob(chunks.current, { type: mediaRecorder.mimeType || 'audio/webm' });
        chunks.current = [];
        activeStream.getTracks().forEach((track) => track.stop());
        stream.current = null;
        setRecording(false);
        if (!blob.size) {
          setAudioError('التسجيل فارغ؛ لم يُحفظ. حاول مرة أخرى أو اكتب قصتك.');
          onHasAudio?.(hadPreviousAudio);
          onBusyChange?.(false);
          return;
        }
        if (blob.size > MAX_AUDIO_BYTES) {
          setAudioError('تجاوز التسجيل ٢٥ ميغابايت؛ لم يُحفظ. أوقف التسجيل مبكرًا أو اختر ملفًا أصغر.');
          onHasAudio?.(hadPreviousAudio);
          onBusyChange?.(false);
          return;
        }
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        void storeAudio(blob, `naqsh-recording.${ext}`).finally(() => onBusyChange?.(false));
      };
      startedAt.current = Date.now();
      setSeconds(0);
      mediaRecorder.start(1000);
      setRecording(true);
      setExpanded(true);
      onHasAudio?.(true);
      onBusyChange?.(true);
    } catch (error) {
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      onBusyChange?.(false);
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') setAudioError('لم يُسمح باستخدام الميكروفون. غيّر الإذن من إعدادات المتصفح أو تابع بالكتابة.');
      else if (name === 'NotFoundError') setAudioError('لم نعثر على ميكروفون متاح. يمكنك رفع ملف صوتي أو الكتابة.');
      else if (name === 'NotReadableError') setAudioError('الميكروفون مشغول أو تعذّر تشغيله. أغلق التطبيق الآخر وحاول مجددًا.');
      else setAudioError('تعذّر بدء التسجيل. يمكنك رفع ملف صوتي أو متابعة التوثيق كتابةً.');
    } finally { recordingStartPending.current = false; }
  };

  const stopRecording = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };

  const chooseFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (requestInFlight.current || transcribing || recording || audioSavePending.current || continuationPending) return;
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    if (file.size === 0) { setAudioError('الملف فارغ. اختر تسجيلًا آخر.'); return; }
    if (file.size > MAX_AUDIO_BYTES) { setAudioError('حجم الملف يتجاوز ٢٥ ميغابايت. اختر ملفًا أصغر.'); return; }
    if (!ACCEPTED_AUDIO_EXTENSIONS.has(extension) && !file.type.startsWith('audio/')) {
      setAudioError('صيغة الملف غير مدعومة. اختر WAV أو MP3 أو M4A أو WebM أو OGG.');
      return;
    }
    if (audioBlob && !window.confirm('هل تريد استبدال التسجيل الحالي؟ يبقى نص البطاقة والإجابات، ويُمسح فقط النص المحوّل غير المضاف لمنع خلط التسجيلين.')) return;
    setSendAudioConsent(false);
    onHasAudio?.(true);
    onBusyChange?.(true);
    void storeAudio(file, file.name).finally(() => onBusyChange?.(false));
  };

  const removeAudio = () => {
    if (requestInFlight.current || transcribing || recording || audioSavePending.current) return;
    setAudioBlob(null);
    setFileName('');
    setTranscript('');
    setSendAudioConsent(false);
    setAudioError('');
    setSeconds(0);
    transcribedAudio.current = null;
    recordingId.current = '';
    onHasAudio?.(false);
    onStorageError?.('');
    onBusyChange?.(false);
    void deleteLocalRecording(storageKey).catch(() => setAudioError('تعذّر حذف النسخة المحلية.'));
  };

  const transcribe = async () => {
    if (!audioBlob || !isReady || requestInFlight.current || audioSavePending.current
      || recorder.current?.state === 'recording' || transcribedAudio.current === audioBlob) return;
    const requestedBlob = audioBlob;
    const requestedFileName = fileName;
    requestInFlight.current = true;
    setTranscribing(true);
    setAudioError('');
    try {
      const form = new FormData();
      form.append('audio', requestedBlob, requestedFileName || 'naqsh-recording.webm');
      form.append('consentToTranscribe', 'true');
      const response = await fetch('/api/naqsh/transcription', { method: 'POST', body: form, credentials: 'include' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        if (response.status === 503) throw new Error('transcription-unavailable');
        if (response.status === 413) throw new Error('file-too-large');
        if (response.status === 429) {
          const wait = retryAfterNotice(response.headers.get('Retry-After'));
          throw new Error(`provider-error:${body.error || 'رفض مزوّد التحويل الطلب ولم يُعَد تلقائيًا.'}${wait}`);
        }
        if (response.status === 409) throw new Error(`server-error:${body.error || 'ما زال الطلب السابق قيد المعالجة.'}`);
        if (response.status === 422 && body.error?.includes('دقيقتين')) throw new Error('audio-too-long');
        if (response.status === 422 && body.error?.includes('نص واضح')) throw new Error('empty-transcript');
        if (response.status === 400 || response.status === 415) throw new Error(`server-error:${body.error || 'صيغة التسجيل غير مدعومة.'}`);
        if (body.error) throw new Error(`server-error:${body.error}`);
        throw new Error('request-failed');
      }
      const result = await response.json() as { text?: string };
      if (!result.text?.trim()) throw new Error('empty-transcript');
      let stored = false;
      try {
        stored = await saveLocalTranscript(storageKey, recordingId.current, result.text);
      } catch {
        setAudioError('تم التحويل، لكن تعذّر حفظ النص على هذا الجهاز. راجعه وأضفه للبطاقة الآن، ولا حاجة لإعادة التحويل.');
        setTranscript(result.text);
        transcribedAudio.current = requestedBlob;
        return;
      }
      if (!stored) throw new Error('recording-changed');
      transcribedAudio.current = requestedBlob;
      setTranscript(result.text);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'transcription-unavailable') setAudioError('خدمة التحويل غير مفعّلة بعد. بقي التسجيل كما هو، ويمكنك متابعة الكتابة.');
      else if (code === 'file-too-large') setAudioError('حجم التسجيل أكبر من الحد المسموح.');
      else if (code === 'audio-too-long') setAudioError('مدة الملف أطول من دقيقتين. قصّره ثم أعد اختياره.');
      else if (code === 'unsupported-file') setAudioError('صيغة التسجيل غير مدعومة.');
      else if (code === 'empty-transcript') setAudioError('لم يظهر كلام واضح في التسجيل. لم يتغير النص الأصلي.');
      else if (code === 'recording-changed') setAudioError('تغيّر ملف التسجيل قبل حفظ نتيجة التحويل؛ بقيت النتيجة غير معتمدة. اختر التسجيل الحالي وابدأ خطوة التحويل يدويًا.');
      else if (code.startsWith('provider-error:')) setAudioError(code.slice('provider-error:'.length));
      else if (code.startsWith('server-error:')) setAudioError(code.slice('server-error:'.length));
      else setAudioError('تعذّر الاتصال بخدمة التحويل. لم يتغير النص الأصلي؛ حاول لاحقًا.');
    } finally {
      requestInFlight.current = false;
      setTranscribing(false);
    }
  };

  if (answerOnly) return <div className="audio-answer" data-testid="compact-answer-recording">
    {!expanded && <button type="button" className="button-quiet" onClick={() => { setExpanded(true); if (!audioBlob) void startRecording(); }} data-testid="button-voice-answer">{audioBlob ? 'عرض الإجابة الصوتية' : 'الإجابة بتسجيل صوتي'}</button>}
    {expanded && <>
      {recording ? <div role="status">جارٍ التسجيل — {formatDuration(seconds)} <button type="button" className="button-secondary" onClick={stopRecording} data-testid="button-stop-recording">إيقاف</button></div> : <button type="button" className="button-quiet" disabled={continuationPending || savingAudio || transcribing} onClick={() => { void startRecording(); }} data-testid="button-record-answer">{savingAudio ? 'جارٍ حفظ التسجيل…' : audioBlob ? 'إعادة تسجيل الإجابة' : 'تسجيل الإجابة'}</button>}
      {audioBlob && !recording && <><audio controls src={audioUrl} data-testid="audio-answer-preview" />{isReady ? <><label className="consent-row"><input type="checkbox" checked={sendAudioConsent} onChange={(event) => setSendAudioConsent(event.target.checked)} />أوافق على إرسال تسجيل الإجابة للتحويل</label><button type="button" className="button-secondary" disabled={!sendAudioConsent || transcribing || continuationPending} onClick={() => { void transcribe(); }} data-testid="button-transcribe-answer">{transcribing ? 'جارٍ التحويل…' : 'حوّل الإجابة إلى نص'}</button></> : <p className="input-hint">التحويل غير متاح حاليًا؛ يمكنك الاحتفاظ بالتسجيل والإجابة كتابةً.</p>}</>}
      {transcript && <><label className="field-label" htmlFor="voice-answer-review">راجع إجابتك</label><textarea id="voice-answer-review" className="text-area" value={transcript} onChange={(event) => { setTranscript(event.target.value); persistReviewedTranscript(event.target.value); }} maxLength={12000} /><button type="button" className="button-secondary" disabled={!transcript.trim() || continuationPending} onClick={() => { if (onTranscript(transcript) !== false) { setTranscript(''); persistReviewedTranscript(''); } }} data-testid="button-use-voice-answer">استخدم هذه الإجابة</button></>}
      {audioError && <div className="error-state" role="alert">{audioError}</div>}
      <button type="button" className="button-quiet" onClick={() => setExpanded(false)}>إخفاء التسجيل الصوتي للإجابة</button>
    </>}
  </div>;

  if (compact) return audioBlob || recording || savingAudio ? <div className="audio-compact" data-testid="compact-recording">
    <div className="audio-compact-heading"><strong>تسجيلك الصوتي</strong><button type="button" className="button-quiet" disabled={recording || savingAudio} aria-expanded={expanded || recording || savingAudio} onClick={() => setExpanded((open) => !open)} data-testid="button-toggle-recording">{expanded || recording || savingAudio ? 'إخفاء التسجيل' : 'عرض التسجيل'}</button></div>
    {(expanded || recording || savingAudio) && <div className="audio-compact-content">
      {audioBlob && !recording && !savingAudio && <audio controls src={audioUrl} data-testid="audio-local-preview" />}
      {recording ? <div><span role="status">جارٍ التسجيل — {formatDuration(seconds)}</span><button type="button" className="button-secondary" onClick={stopRecording} data-testid="button-stop-recording">إيقاف التسجيل</button></div> : savingAudio ? <p role="status">جارٍ حفظ التسجيل الجديد…</p> : <button type="button" className="button-quiet" disabled={continuationPending || transcribing} onClick={() => { void startRecording(); }} data-testid="button-rerecord-compact">إعادة التسجيل</button>}
      <p className="input-hint">الاستماع لا يرسل التسجيل. إعادة التسجيل لا تغيّر النص أو إجابات البطاقة.</p>
      {audioError && <div className="error-state" role="alert">{audioError}</div>}
    </div>}
  </div> : null;

  return <div className={`audio-box${recording ? ' is-recording' : ''}`}>
    <div className="audio-box-heading"><strong>سجّل حكايتك</strong><p>يمكنك التسجيل حتى دقيقتين</p></div>
    <div className="audio-record-stage">
      {recording ? <div className="audio-recording-state"><span className="audio-recording-label"><span className="audio-live-dot" /> جارٍ التسجيل</span><span className="audio-recording-time" data-testid="text-recording-timer">{formatDuration(seconds)} / ٢:٠٠</span><button type="button" className="button-danger audio-stop-button" onClick={stopRecording} data-testid="button-stop-recording"><Square aria-hidden="true" /> إيقاف التسجيل</button></div> : <button type="button" className="audio-record-button" disabled={savingAudio || transcribing || continuationPending} onClick={() => { void startRecording(); }} data-testid="button-start-recording"><span className="audio-record-icon"><Mic aria-hidden="true" /></span><span>{savingAudio ? 'جارٍ حفظ التسجيل…' : audioBlob ? 'إعادة التسجيل' : 'ابدأ التسجيل'}</span></button>}
    </div>
    {audioBlob && !recording && !savingAudio && <div className="audio-preview-panel">
      <strong>استمع إلى تسجيلك</strong>
      <audio controls src={audioUrl} data-testid="audio-local-preview" />
      <span className="audio-file-name">{fileName}</span>
      <div className="audio-conversion">
        {isReady && <label className="consent-row audio-send-consent"><input type="checkbox" checked={sendAudioConsent} disabled={transcribing || savingAudio} onChange={(event) => setSendAudioConsent(event.target.checked)} data-testid="check-consent-audio-send" /><span><strong>أوافق على إرسال التسجيل للتحويل إلى نص</strong><small>سيُرسل التسجيل إلى OpenAI عبر Replit AI Integrations بعد الضغط على الزر فقط.</small></span></label>}
        <button type="button" className="button-primary" disabled={!isReady || !sendAudioConsent || statusLoading || statusError || transcribing || savingAudio || recording || transcribedAudio.current === audioBlob} onClick={() => { void transcribe(); }} data-testid="button-transcribe-audio">{transcribing ? 'نحوّل حكايتك إلى نص…' : transcribedAudio.current === audioBlob ? 'تم التحويل؛ راجع النص أدناه' : 'ابدأ توثيق حكايتي'}</button>
        {statusLoading ? <p className="input-hint" data-testid="status-transcription-loading">جارٍ التحقق من التحويل…</p> : statusError ? <p className="input-hint" data-testid="status-transcription-error">تعذّر التحقق من التحويل الآن. لن يُرسل التسجيل؛ يمكنك متابعة الكتابة.</p> : isReady ? <p className="input-hint" data-testid="status-transcription">لن يُرسل التسجيل قبل موافقتك والضغط على الزر. راجع النص وعدّله قبل المتابعة.</p> : <p className="input-hint" data-testid="status-transcription-disabled">خدمة التحويل غير مفعّلة؛ لن يُرسل التسجيل. يمكنك الاحتفاظ به والانتقال إلى الكتابة.</p>}
      </div>
      <div className="audio-secondary-actions"><button type="button" className="button-quiet" disabled={transcribing || savingAudio || requestInFlight.current || continuationPending} onClick={removeAudio} data-testid="button-remove-audio"><Trash2 aria-hidden="true" /> حذف التسجيل</button><label className="audio-upload-button"><Upload aria-hidden="true" /> رفع ملف صوتي<input type="file" disabled={transcribing || savingAudio || requestInFlight.current || continuationPending} accept="audio/*,.wav,.mp3,.m4a,.mp4,.webm,.ogg" onChange={chooseFile} data-testid="input-audio-file" /></label></div>
    </div>}
    {!audioBlob && !recording && !savingAudio && <div className="audio-secondary-actions audio-upload-only"><label className="audio-upload-button"><Upload aria-hidden="true" /> رفع ملف صوتي<input type="file" disabled={transcribing || continuationPending} accept="audio/*,.wav,.mp3,.m4a,.mp4,.webm,.ogg" onChange={chooseFile} data-testid="input-audio-file" /></label></div>}
    {transcript && !recording && !savingAudio && <div className="transcript-review"><label className="field-label" htmlFor="transcript-review">راجع نص حكايتك</label><textarea id="transcript-review" className="text-area" value={transcript} maxLength={12000} disabled={continuationPending} onChange={(event) => { setTranscript(event.target.value); persistReviewedTranscript(event.target.value); }} data-testid="input-transcript-review" />{reviewActions}<button type="button" className="button-secondary" disabled={!transcript.trim() || continueDisabled || continuationPending} onClick={() => { if (onTranscript(transcript.trim()) !== false) { setTranscript(''); persistReviewedTranscript(''); } }} data-testid="button-apply-transcript">{continuationPending ? 'جارٍ حفظ النص واستخراج المعلومات…' : 'متابعة التوثيق'}</button>{onTranscriptManually && <button type="button" className="button-quiet" disabled={continuationPending} onClick={() => { if (onTranscriptManually(transcript.trim()) !== false) { setTranscript(''); persistReviewedTranscript(''); } }} data-testid="button-apply-transcript-manually">احتفظ بالنص وتابع يدويًا</button>}<p className="input-hint">لن يستبدل النص الأصلي؛ سيُضاف بعده لتراجعه وتعدّله.</p></div>}
    {audioError && <div className="error-state" role="alert" data-testid="status-audio-error">{audioError}</div>}
    {showWritingSwitch && <button type="button" className="button-quiet audio-writing-switch" onClick={onSwitchToWriting} data-testid="button-switch-to-writing"><Pencil aria-hidden="true" /> انتقل إلى الكتابة مع الاحتفاظ بالتسجيل</button>}
  </div>;
}

function toArabicDigits(value: number) {
  return new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 0 }).format(value);
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  const paddedSeconds = new Intl.NumberFormat('ar-SA', { minimumIntegerDigits: 2, maximumFractionDigits: 0 }).format(remainingSeconds);
  return `${toArabicDigits(minutes)}:${paddedSeconds}`;
}

function retryAfterNotice(header: string | null) {
  if (!header) return '';
  const seconds = Number(header);
  const waitSeconds = Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds)
    : Math.ceil((Date.parse(header) - Date.now()) / 1000);
  if (!Number.isFinite(waitSeconds) || waitSeconds <= 0) return '';
  return ` وقت الانتظار الذي حدده المزوّد: ${toArabicDigits(waitSeconds)} ثانية.`;
}

function useLeaveWarning(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const message = 'قد تفقد المعلومات غير المرسلة إذا غادرت الآن. هل تريد المتابعة؟';
    let currentUrl = window.location.href;
    let restoringHistory = false;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin === window.location.origin && destination.pathname === window.location.pathname) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
    };
    const popState = (event: PopStateEvent) => {
      if (restoringHistory) {
        restoringHistory = false;
        currentUrl = window.location.href;
        event.stopImmediatePropagation();
        return;
      }
      const destination = window.location.href;
      if (new URL(destination).pathname === new URL(currentUrl).pathname) {
        currentUrl = destination;
        return;
      }
      if (!window.confirm(message)) {
        event.stopImmediatePropagation();
        restoringHistory = true;
        window.history.go(1);
        return;
      }
      currentUrl = destination;
    };
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('click', click, true);
    window.addEventListener('popstate', popState, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('click', click, true);
      window.removeEventListener('popstate', popState, true);
    };
  }, [enabled]);
}

function NewDraftPage() {
  const [originalText, setOriginalText] = useState(() => {
    try { return window.sessionStorage.getItem('naqsh-new-draft-text') || ''; } catch { return ''; }
  });
  const [hasAudio, setHasAudio] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioStorageError, setAudioStorageError] = useState('');
  const [captureMethod, setCaptureMethod] = useState<'audio' | 'writing' | null>(null);
  const [error, setError] = useState('');
  const [assistantConsent, setAssistantConsent] = useState(false);
  const continuationInFlight = useRef(false);
  useLeaveWarning(Boolean(originalText.trim() || hasAudio || audioBusy));
  const [, setLocation] = useLocation();
  const createDraft = useCreateNaqshDraft();
  const askAssistant = useGetNaqshNextQuestion();
  const assistantStatus = useGetNaqshAssistantStatus({ query: { enabled: Boolean(captureMethod), queryKey: getGetNaqshAssistantStatusQueryKey() } });
  const transcription = useGetNaqshTranscriptionStatus({ query: { enabled: captureMethod === 'audio', queryKey: getGetNaqshTranscriptionStatusQueryKey() } });
  const regionQuery = useListNaqshRegions({ query: { queryKey: getListNaqshRegionsQueryKey() } });
  const requestedRegion = new URLSearchParams(window.location.search).get('region') || '';
  const audioKey = 'new-anonymous';

  const keepTranscriptForWriting = (text: string) => {
    const next = originalText.trim() ? `${originalText}\n${text}` : text;
    if (next.length > 12000) { setError('تجاوز النص حد ١٢٬٠٠٠ حرف؛ اختصره قبل إضافة نص التسجيل.'); return false; }
    setOriginalText(next);
    try { window.sessionStorage.setItem('naqsh-new-draft-text', next); } catch {}
    setCaptureMethod('writing');
    return true;
  };
  const initialInput = (text: string): NaqshDraftInput => {
    const fields = { ...EMPTY_FIELDS, story: text.trim() };
    const chosenRegion = regionQuery.data?.find((region) => region.slug === requestedRegion);
    if (chosenRegion) { fields.adminRegionSlug = chosenRegion.slug; fields.region = chosenRegion.name; }
    return { originalText: text, fields };
  };
  const rememberDraft = async (draft: NaqshDraft) => {
    queryClient.setQueryData(getGetNaqshDraftQueryKey(draft.id), draft);
    try { await moveLocalRecording(audioKey, `draft-${draft.id}`); }
    catch { setError('حُفظ النص، وبقي التسجيل في موضعه المحلي السابق لتعذّر ربطه بالمسودة.'); }
  };
  const continueWithAssistant = (text: string) => {
    if (continuationInFlight.current || createDraft.isPending || askAssistant.isPending) return false;
    if (audioBusy || audioStorageError) { setError(audioStorageError || 'انتظر اكتمال حفظ التسجيل أولًا.'); return false; }
    if (!text.trim() || text.length > 12000) { setError('راجع النص؛ يجب ألا يكون فارغًا أو يتجاوز ١٢٬٠٠٠ حرف.'); return false; }
    if (assistantStatus.data?.status !== 'ready') { setError(assistantStatus.data?.message || 'المساعد غير متاح. النص محفوظ؛ أعد التحقق أو تابع يدويًا.'); return false; }
    if (!assistantConsent) { setError('وافق على إرسال النص المُراجع للمساعد قبل المتابعة.'); return false; }
    continuationInFlight.current = true;
    setError('');
    setOriginalText(text);
    try { window.sessionStorage.setItem('naqsh-new-draft-text', text); } catch {}
    createDraft.mutate({ data: initialInput(text) }, {
      onSuccess: async (draft) => {
        await rememberDraft(draft);
        queryClient.setQueryData(assistantConsentKey(draft.id), true);
        askAssistant.mutate({ data: { draftId: draft.id, currentQuestionKey: null, answer: '', unknown: false, consentToProcess: true } }, {
          onSuccess: (result) => {
            queryClient.setQueryData(getGetNaqshDraftQueryKey(draft.id), { ...draft, fields: result.fields });
            queryClient.setQueryData(assistantTurnKey(draft.id), result);
            try { window.sessionStorage.removeItem('naqsh-new-draft-text'); } catch {}
            continuationInFlight.current = false;
            setLocation(`/draft/${draft.id}?guided=1&smart=1${result.finished ? '&finished=1' : ''}`);
          },
          onError: (failure) => {
            queryClient.setQueryData(assistantErrorKey(draft.id), assistantFailureMessage(failure));
            rememberAssistantWait(draft.id, failure);
            continuationInFlight.current = false;
            setLocation(`/draft/${draft.id}?intake=1`);
          },
        });
      },
      onError: () => { continuationInFlight.current = false; setError('تعذّر حفظ المسودة؛ النص ما زال ظاهرًا ولم يُرسل للمساعد. أعد المحاولة.'); },
    });
    return true;
  };
  const addTranscript = (text: string) => continueWithAssistant(originalText.trim() ? `${originalText}\n${text}` : text);
  const assistantControls = <AssistantConsent ready={assistantStatus.data?.status === 'ready'} loading={assistantStatus.isLoading} failed={assistantStatus.isError} message={assistantStatus.data?.message} checked={assistantConsent} onChange={setAssistantConsent} onRetry={() => { void assistantStatus.refetch(); }} />;
  const startDraft = () => {
    if (continuationInFlight.current || createDraft.isPending || askAssistant.isPending) return;
    if (audioBusy) { setError('انتظر حتى يكتمل حفظ التسجيل ثم تابع.'); return; }
    if (audioStorageError) { setError(audioStorageError); return; }
    if (!originalText.trim()) { setError('اكتب حكايتك أو راجع النص المحوّل قبل متابعة التوثيق.'); return; }
    setError('');
    const data = initialInput(originalText);
    createDraft.mutate({ data }, { onSuccess: async (draft) => {
      queryClient.setQueryData(getGetNaqshDraftQueryKey(draft.id), draft);
      try {
        await moveLocalRecording(audioKey, `draft-${draft.id}`);
      } catch {
        setError('تم حفظ البطاقة، لكن تعذّر نقل الصوت المحلي إليها. أعد المحاولة قبل إغلاق الصفحة.');
      }
      try { window.sessionStorage.removeItem('naqsh-new-draft-text'); } catch {}
      setLocation(`/draft/${draft.id}?guided=1`);
    }, onError: () => setError('تعذر بدء التوثيق. تحقق من اتصالك ثم أعد المحاولة.') });
  };

  return <div className="page-frame appear"><section className="document-wrap"><div className="document-heading"><span className="eyebrow">توثيق حرفة</span><h1 className="page-title">احكِ لنا عن حرفتك</h1><p className="page-lead">شارك حكاية حرفة سعودية بالطريقة التي تناسبك.</p></div>
     <div className="document-panel capture-panel"><h2>كيف تحب تشارك حكايتك؟</h2><div className="capture-method-grid" role="group" aria-label="اختيار طريقة مشاركة الحكاية">
       <button type="button" className={`capture-method-card${captureMethod === 'audio' ? ' selected' : ''}`} aria-pressed={captureMethod === 'audio'} onClick={() => { setCaptureMethod('audio'); setError(''); }} data-testid="button-capture-audio"><span className="capture-method-icon"><Mic aria-hidden="true" /></span><span className="capture-method-copy"><strong>بصوتك</strong><span>احكِ لنا عن الحرفة بطريقتك</span></span></button>
       <button type="button" className={`capture-method-card${captureMethod === 'writing' ? ' selected' : ''}`} aria-pressed={captureMethod === 'writing'} onClick={() => { setCaptureMethod('writing'); setError(''); }} data-testid="button-capture-writing"><span className="capture-method-icon"><Pencil aria-hidden="true" /></span><span className="capture-method-copy"><strong>بالكتابة</strong><span>اكتب قصتك وما تعرفه عن الحرفة</span></span></button>
     </div>
     <div id="audio-recording" hidden={captureMethod !== 'audio'}><AudioCapture storageKey={audioKey} active={captureMethod === 'audio'} isReady={transcription.data?.status === 'ready'} statusLoading={transcription.isLoading} statusError={transcription.isError} onTranscript={addTranscript} onTranscriptManually={keepTranscriptForWriting} reviewActions={assistantControls} continuationPending={createDraft.isPending || askAssistant.isPending} continueDisabled={!assistantConsent || assistantStatus.data?.status !== 'ready'} onHasAudio={setHasAudio} onBusyChange={setAudioBusy} onStorageError={(message) => { setAudioStorageError(message); setError(message); }} showWritingSwitch onSwitchToWriting={() => { setCaptureMethod('writing'); setError(''); }} /></div>
     {audioStorageError && captureMethod === 'writing' && <div className="error-state" role="alert" data-testid="status-audio-storage-error">{audioStorageError}</div>}
      {captureMethod === 'writing' && <section id="original-text" className="writing-capture"><h3>راجع نص حكايتك</h3><p>وش الحرفة؟ وكيف عرفتها؟ احكِ لنا ما تتذكره عنها</p><label className="visually-hidden" htmlFor="original-story">نص حكايتك</label><textarea id="original-story" className="text-area" value={originalText} disabled={createDraft.isPending || askAssistant.isPending} maxLength={12000} onChange={(event) => { setOriginalText(event.target.value); try { window.sessionStorage.setItem('naqsh-new-draft-text', event.target.value); } catch {} setError(''); }} placeholder="اكتب الحكاية أو ما تتذكره عن الحرفة..." data-testid="input-original-text" /><p className="input-hint">حتى ١٢٬٠٠٠ حرف. لن تُرسل القصة للمراجعة قبل موافقتك.</p>{assistantControls}<div className="writing-actions"><button type="button" className="button-quiet" disabled={createDraft.isPending || askAssistant.isPending || audioBusy} onClick={startDraft} data-testid="button-start-manual-documentation">تابع يدويًا دون المساعد</button><button type="button" className="button-primary" disabled={createDraft.isPending || askAssistant.isPending || audioBusy || !assistantConsent || assistantStatus.data?.status !== 'ready'} onClick={() => continueWithAssistant(originalText)} data-testid="button-start-documentation">{createDraft.isPending || askAssistant.isPending ? 'جارٍ حفظ النص واستخراج المعلومات…' : 'متابعة التوثيق'} <ArrowLeft aria-hidden="true" /></button></div></section>}
     {error && <div className="error-state" role="alert" data-testid="status-create-error">{error}</div>}
     {!captureMethod && <p className="capture-choice-hint">اختر طريقة المشاركة لبدء حكايتك.</p>}
     </div></section></div>;
}

function StatusBadge({ status }: { status: string }) {
  const names: Record<string, string> = { draft: 'جاري التوثيق', pending: 'بانتظار المراجعة', needs_changes: 'تحتاج إلى تعديل', rejected: 'لم تعتمد', approved: 'معتمدة' };
  return <span className={`status-badge status-${status}`} data-testid={`status-badge-${status}`}>{names[status] || status}</span>;
}

function StorySummary({ fields }: { fields: NaqshDraftFields }) {
  const safeFields = normalizeDraftFields(fields);
  const entries = QUESTIONS
    .filter(({ key }) => key !== 'story' && key !== 'storytellerName')
    .map(({ key, title }) => ({
      key,
      title,
      value: key === 'adminRegionSlug' ? safeFields.region : safeFields[key],
    }))
    .filter(({ value }) => cleanDraftValue(value) && value !== UNKNOWN);

  if (!entries.length) return null;
  return <section className="story-summary" data-testid="panel-story-summary">
    <h2>من حكايتك تعرّفنا على…</h2>
    <dl>{entries.map(({ key, title, value }) => <div className="story-summary-item" key={key}>
      <dt>{title}</dt><dd>{value}</dd>
    </div>)}</dl>
    <p>يمكنك تعديل هذه المعلومات في حقول البطاقة.</p>
  </section>;
}

function DraftPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const guidedInitial = new URLSearchParams(window.location.search).get('guided') === '1';
  const assistantInitial = new URLSearchParams(window.location.search).get('smart') === '1';
  const reviewExplicit = new URLSearchParams(window.location.search).get('review') === '1';
  const intakeRequested = new URLSearchParams(window.location.search).get('intake') === '1';
  const [guided, setGuided] = useState(guidedInitial);
  const [assistantMode, setAssistantMode] = useState(assistantInitial);
  const [assistantFinished, setAssistantFinished] = useState(new URLSearchParams(window.location.search).get('finished') === '1');
  const [assistantConsent, setAssistantConsent] = useState(qc.getQueryData(assistantConsentKey(id)) === true);
  const [assistantRetry, setAssistantRetry] = useState<'initial' | 'answer' | 'unknown' | null>(qc.getQueryData(assistantErrorKey(id)) ? 'initial' : null);
  const [assistantRetryAt, setAssistantRetryAt] = useState(() => savedAssistantWait(id));
  const assistantInFlight = useRef(false);
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState<NaqshDraftFields>({ ...EMPTY_FIELDS });
  const [originalText, setOriginalText] = useState('');
  const [editingOriginal, setEditingOriginal] = useState(false);
  const [editingFields, setEditingFields] = useState(false);
  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [consentPublish, setConsentPublish] = useState(false);
  const [consentAttribution, setConsentAttribution] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(qc.getQueryData<string>(assistantErrorKey(id)) || '');
  const initialized = useRef('');
  const draftQuery = useGetNaqshDraft(id, { query: { enabled: Boolean(id), queryKey: getGetNaqshDraftQueryKey(id) } });
  const update = useUpdateNaqshDraft();
  const submit = useSubmitNaqshDraft();
  const assistantStatus = useGetNaqshAssistantStatus({ query: { queryKey: getGetNaqshAssistantStatusQueryKey() } });
  const transcription = useGetNaqshTranscriptionStatus({ query: { queryKey: getGetNaqshTranscriptionStatusQueryKey() } });
  const regionQuery = useListNaqshRegions({ query: { queryKey: getListNaqshRegionsQueryKey() } });
  const askAssistant = useGetNaqshNextQuestion();
  const draft = draftQuery.data as NaqshDraft | undefined;
  const question = QUESTIONS[step];
  const canSubmit = draft?.status === 'draft' || draft?.status === 'needs_changes';
  useEffect(() => {
    if (!guided || assistantFinished) return;
    const frame = requestAnimationFrame(() => {
      const prompt = document.querySelector<HTMLElement>('[data-testid="text-current-question"]');
      if (!prompt) return;
      prompt.tabIndex = -1;
      prompt.focus({ preventScroll: true });
      prompt.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [guided, step, assistantPrompt, assistantFinished, Boolean(originalText)]);
  useLeaveWarning(Boolean(canSubmit && !submit.isPending));
  const isAnswered = (input: NaqshDraftFields, key: keyof NaqshDraftFields) => {
    const values = normalizeDraftFields(input);
    if (key === 'adminRegionSlug') return Boolean(values.adminRegionSlug) || values.region === UNKNOWN;
    return Boolean(cleanDraftValue(values[key]));
  };
  const nextMissing = (values: NaqshDraftFields, after = -1) => QUESTIONS.findIndex(({ key }, i) => i > after && !isAnswered(values, key));
  useEffect(() => {
    if (draft && initialized.current !== id) {
      initialized.current = id;
      const savedFields = normalizeDraftFields(draft.fields);
      setFields(savedFields);
      setOriginalText(draft.originalText);
      setConsentPublish(draft.consentToPublish);
      setConsentAttribution(draft.status === 'draft' && !draft.submittedAt ? null : draft.consentToAttribution);
      const firstMissing = nextMissing(savedFields);
      const turn = qc.getQueryData<NaqshAssistantOutput>(assistantTurnKey(id));
      const suggested = turn?.questionKey ? QUESTIONS.findIndex(({ key }) => key === turn.questionKey && !isAnswered(savedFields, key)) : -1;
      if (guidedInitial) {
        setStep(suggested >= 0 ? suggested : Math.max(firstMissing, 0));
        setAssistantPrompt(suggested >= 0 ? turn?.question || '' : '');
        if (firstMissing < 0 || turn?.finished) setAssistantFinished(true);
      }
    }
  }, [draft, id, guidedInitial]);
  const save = (nextFields: NaqshDraftFields, nextOriginal: string, done?: () => void) => {
    if (askAssistant.isPending) { setError('انتظر اكتمال معالجة المساعد قبل حفظ تعديل آخر.'); return; }
    setError(''); setMessage('');
    if (draft && draft.originalText === nextOriginal && JSON.stringify(draft.fields) === JSON.stringify(nextFields)) { setMessage('معلومات البطاقة محفوظة.'); done?.(); return; }
    update.mutate({ id, data: { originalText: nextOriginal, fields: nextFields } }, { onSuccess: (saved) => { qc.setQueryData(getGetNaqshDraftQueryKey(id), saved); setFields({ ...EMPTY_FIELDS, ...saved.fields }); setOriginalText(saved.originalText); setMessage('حُفظت التغييرات على الخادم.'); done?.(); }, onError: () => setError('تعذر حفظ التغييرات. بقيت مدخلاتك ظاهرة؛ أعد المحاولة.') });
  };
  const adoptAssistantFields = (result: NaqshAssistantOutput) => {
    const returnedFields = normalizeDraftFields(result.fields);
    // The assistant endpoint already committed these fields. Do not PATCH a
    // second time with this component's potentially older originalText.
    qc.setQueryData<NaqshDraft>(getGetNaqshDraftQueryKey(id), (cached) => {
      const current = cached || draft;
      return current ? { ...current, fields: returnedFields } : current;
    });
    setFields(returnedFields);
    setError('');
    setAssistantRetry(null);
    setAssistantRetryAt(rememberAssistantWait(id));
    qc.removeQueries({ queryKey: assistantErrorKey(id), exact: true });
    setMessage('معلومات البطاقة محفوظة على الخادم.');
    return returnedFields;
  };
  const showAssistantResult = (result: NaqshAssistantOutput) => {
    const returnedFields = adoptAssistantFields(result);
    qc.setQueryData(assistantTurnKey(id), result);
    qc.setQueryData(assistantConsentKey(id), true);
    const returnedIndex = result.questionKey ? QUESTIONS.findIndex(({ key }) => key === result.questionKey) : -1;
    const nextIndex = returnedIndex >= 0 ? returnedIndex : nextMissing(returnedFields);
    const finished = result.finished || nextIndex < 0;
    setAssistantMode(true);
    setAssistantFinished(finished);
    setGuided(true);
    setStep(Math.max(nextIndex, 0));
    setAssistantPrompt(finished ? '' : result.question || '');
    setLocation(`/draft/${id}?guided=1&smart=1${finished ? '&finished=1' : ''}`);
  };
  const saveAnswer = (value: string, finish = false, unknown = false) => {
    if (!finish && !unknown && !value.trim()) { setError('اكتب إجابتك، أو اختر «لا أعرف».'); return; }
    let updated: NaqshDraftFields;
    if (question.key === 'adminRegionSlug') {
      const selected = regionQuery.data?.find((region) => region.slug === value);
      if (!finish && !unknown && !selected) { setError('اختر منطقة من القائمة، أو اختر «لا أعرف».'); return; }
      updated = unknown || !selected
        ? { ...fields, adminRegionSlug: null, region: UNKNOWN }
        : { ...fields, adminRegionSlug: selected.slug, region: selected.name };
    } else {
      updated = { ...fields, [question.key]: value.trim() || UNKNOWN };
    }
    const next = nextMissing(updated, step);
    setAssistantPrompt('');
    const complete = finish;
    const normalized = complete ? { ...updated, craftName: emptyValue(updated.craftName), region: emptyValue(updated.region), locality: emptyValue(updated.locality), knowledgeHolderName: emptyValue(updated.knowledgeHolderName), tools: emptyValue(updated.tools), materials: emptyValue(updated.materials), steps: emptyValue(updated.steps), uses: emptyValue(updated.uses), story: emptyValue(updated.story), storytellerName: emptyValue(updated.storytellerName) } : updated;
    setFields(normalized);
    save(normalized, originalText, () => {
      if (complete) { setGuided(false); setLocation(`/draft/${id}?review=1${assistantMode ? '&smart=1' : ''}`); }
      else if (next < 0) { setAssistantFinished(true); setGuided(true); setLocation(`/draft/${id}?guided=1&finished=1${assistantMode ? '&smart=1' : ''}`); }
      else setStep(next);
    });
  };
  const requestAssistantQuestion = (unknown = false, confirmedReady = false) => {
    if (assistantInFlight.current || askAssistant.isPending || update.isPending) return;
    if (!activeQuestion) return;
    if (!confirmedReady && assistantStatus.data?.status !== 'ready') { setError(assistantStatus.data?.message || 'المساعد غير متاح؛ أعد التحقق دون فقدان إجابتك.'); setAssistantRetry(unknown ? 'unknown' : 'answer'); return; }
    if (!assistantConsent) { setError('وافق على إرسال إجاباتك للمساعد قبل المتابعة.'); return; }
    if (!unknown && !value.trim()) { setError('اكتب إجابتك، أو اختر «لا أعرف».'); return; }
    setError('');
    const answer = activeQuestion.key === 'adminRegionSlug'
      ? regionQuery.data?.find((region) => region.slug === value)?.name || value
      : value.trim();
    assistantInFlight.current = true;
    askAssistant.mutate({ data: { draftId: id, currentQuestionKey: activeQuestion.key, answer, unknown, consentToProcess: true } }, {
      onSettled: () => { assistantInFlight.current = false; },
      onSuccess: showAssistantResult,
      onError: (requestError) => {
        const preserved = { ...fields };
        if (activeQuestion.key === 'adminRegionSlug') {
          const selected = regionQuery.data?.find((region) => region.name === answer);
          preserved.adminRegionSlug = unknown ? null : selected?.slug || null;
          preserved.region = unknown ? UNKNOWN : selected?.name || answer;
        } else {
          preserved[activeQuestion.key] = unknown ? UNKNOWN : answer;
        }
        setFields(normalizeDraftFields(preserved));
        setAssistantRetry(unknown ? 'unknown' : 'answer');
        setAssistantRetryAt(rememberAssistantWait(id, requestError));
        setError(assistantFailureMessage(requestError));
      },
    });
  };
  const saveAllFields = () => save(fields, originalText, () => setEditingFields(false));
  const submitDraft = () => {
    if (askAssistant.isPending || update.isPending) { setError('انتظر اكتمال المعالجة والحفظ قبل الإرسال.'); return; }
    if (!consentPublish || consentAttribution === null) { setError('وافق على النشر، واختر بشكل منفصل إظهار اسمك أو إخفاءه.'); return; }
    if (!fields.story.trim() || fields.story.trim() === UNKNOWN) { setError('اكتب القصة أو أضفها من النص الأصلي قبل الإرسال.'); return; }
    submit.mutate({ id, data: { consentToPublish: consentPublish, consentToAttribution: consentAttribution } }, { onSuccess: (saved) => { qc.setQueryData(getGetNaqshDraftQueryKey(id), saved); setMessage(`أُرسلت البطاقة بانتظار المراجعة. الرقم المرجعي: ${saved.referenceCode || 'غير متاح'}`); setError(''); }, onError: () => setError('تعذر إرسال البطاقة للمراجعة. أعد المحاولة.') });
  };
  const runInitialAssistantRequest = () => {
    if (assistantInFlight.current) return;
    assistantInFlight.current = true;
    askAssistant.mutate({ data: { draftId: id, currentQuestionKey: null, answer: '', unknown: false, consentToProcess: true } }, {
      onSettled: () => { assistantInFlight.current = false; },
      onSuccess: showAssistantResult,
      onError: (requestError) => {
        setAssistantRetry('initial');
        setAssistantRetryAt(rememberAssistantWait(id, requestError));
        setError(assistantFailureMessage(requestError));
        setGuided(false);
        setLocation(`/draft/${id}?intake=1`);
      },
    });
  };
  const requestInitialAssistantQuestion = (confirmedReady = false) => {
    if (assistantInFlight.current || askAssistant.isPending || update.isPending) return;
    if (!confirmedReady && assistantStatus.data?.status !== 'ready') { setError(assistantStatus.data?.message || 'المساعد غير متاح؛ النص محفوظ ولم يبدأ الاستخلاص.'); setAssistantRetry('initial'); return; }
    if (!assistantConsent) { setError('وافق على إرسال نص الحكاية للمساعد قبل الاستخراج.'); return; }
    if (!draft?.originalText.trim()) { setError('أضف نص الحكاية أولًا قبل طلب الاستخراج.'); return; }
    const savedFields = normalizeDraftFields(draft.fields);
    if (editingOriginal || editingFields || originalText !== draft.originalText || Object.keys(EMPTY_FIELDS).some((key) => fields[key as keyof NaqshDraftFields] !== savedFields[key as keyof NaqshDraftFields])) { setError('احفظ تعديلات النص والحقول قبل طلب الاستخراج.'); return; }
    runInitialAssistantRequest();
  };
  const appendDraftTranscript = (text: string, smart = true) => {
    if (askAssistant.isPending || update.isPending) { setError('انتظر اكتمال المعالجة والحفظ قبل إضافة نص التسجيل.'); return false; }
    if (smart && (assistantStatus.data?.status !== 'ready' || !assistantConsent)) { setError('يلزم توفر المساعد وموافقتك على إرسال النص؛ لم يبدأ الاستخلاص.'); return false; }
    const updatedText = originalText.trim() ? `${originalText}\n${text}` : text;
    if (updatedText.length > 12000) { setError('تجاوز النص الأصلي حد ١٢٬٠٠٠ حرف؛ اختصره قبل إضافة نص التسجيل.'); return false; }
    setOriginalText(updatedText);
    save(fields, updatedText, smart ? runInitialAssistantRequest : undefined);
    return true;
  };
  if (draftQuery.isLoading || (draft && initialized.current !== id)) return <div className="page-frame"><LoadingState label="جارٍ تحميل بطاقة التوثيق…" /></div>;
  if (draftQuery.isError || !draft) return <div className="page-frame"><div className="document-wrap document-panel empty-state"><span className="empty-icon"><CircleAlert aria-hidden="true" /></span><h2>لم نتمكن من فتح بطاقة التوثيق</h2><p>تحقق من الاتصال ثم أعد المحاولة، أو ابدأ توثيقًا جديدًا.</p><div className="hero-actions" style={{ justifyContent: 'center' }}><button type="button" className="button-primary" onClick={() => { void draftQuery.refetch(); }} data-testid="button-retry-draft"><RefreshCw aria-hidden="true" /> أعد المحاولة</button><Link href="/document" className="button-secondary" data-testid="link-new-document-error">ابدأ توثيقًا جديدًا</Link></div></div></div>;
  const activeQuestion = guided && !assistantFinished ? question : undefined;
  const normalizedFields = normalizeDraftFields(fields);
  const hasStructuredFacts = ['craftName', 'region', 'locality', 'tools', 'materials', 'steps', 'uses'].some((key) => {
    const item = normalizedFields[key as keyof NaqshDraftFields];
    return Boolean(cleanDraftValue(item) && item !== UNKNOWN);
  });
  const intake = canSubmit && !guided && !reviewExplicit && (intakeRequested || !hasStructuredFacts);
  const value = activeQuestion ? (fields[activeQuestion.key] ?? '') : '';
  const applyGuidedTranscript = (text: string) => {
    if (!activeQuestion) return false;
    const fieldLimit = activeQuestion.key === 'steps' ? 4000 : activeQuestion.key === 'story' ? 8000 : 2000;
    if (text.length > fieldLimit) {
      setError(`النص أطول من الحد المسموح لحقل «${activeQuestion.title}». اختصره قبل إضافته.`);
      return false;
    }
    if (activeQuestion.key === 'adminRegionSlug') {
      const exact = regionQuery.data?.find((region) => region.name === text.trim());
      if (!exact) {
        setError('لم يطابق النص اسم منطقة في القائمة. احتفظ بالنص ووضّح المنطقة كتابةً.');
        return false;
      }
      setFields((current) => ({ ...current, adminRegionSlug: exact.slug, region: exact.name }));
      return true;
    }
    setFields((current) => ({ ...current, [activeQuestion.key]: text }));
    return true;
  };
  return <div className="page-frame appear"><section className="document-wrap"><div className="document-heading"><span className="eyebrow">بطاقة توثيق</span><h1 className="page-title">{guided ? assistantMode ? 'نكمّل حكايتك سؤالًا واحدًا كل مرة.' : 'سؤال واحد في كل مرة.' : 'بطاقة توثيقك'}</h1><p className="page-lead">النص الأصلي مستقل عن المعلومات المرجعية. هذه البطاقة لا تُعتمد إلا عبر المراجعة.</p></div>
    <div className="draft-state-line" data-testid="status-draft-state"><StatusBadge status={draft.status} />{draft.referenceCode && <span>الرقم المرجعي: {draft.referenceCode}</span>}{draft.statusNote && <span>{draft.statusNote}</span>}</div>
    {(error || assistantRetryAt) && <div className="error-state" role="alert" data-testid="status-draft-error">{error || 'أعاد مزوّد المساعد وقت انتظار؛ المعلومات المحفوظة متاحة.'}{assistantRetryAt && <AssistantWait until={assistantRetryAt} onElapsed={() => setAssistantRetryAt(null)} />}{assistantRetry && <button type="button" className="button-secondary" disabled={askAssistant.isPending || update.isPending} onClick={async () => { const status = await assistantStatus.refetch(); if (status.data?.status !== 'ready') { setError(status.data?.message || 'المساعد غير متاح الآن.'); return; } if (assistantRetry === 'initial') requestInitialAssistantQuestion(true); else requestAssistantQuestion(assistantRetry === 'unknown', true); }} data-testid="button-retry-assistant">إعادة محاولة المساعد</button>}{(assistantRetry || assistantRetryAt) && <button type="button" className="button-quiet" disabled={askAssistant.isPending || update.isPending} onClick={() => { setAssistantMode(false); setAssistantRetry(null); setError(''); setGuided(true); if (!guided) setStep(Math.max(nextMissing(fields), 0)); setLocation(`/draft/${id}?guided=1`); }} data-testid="button-continue-saved-manually">تابع من هنا دون المساعد</button>}</div>}{message && <div className="saving-state" role="status" data-testid="status-draft-message"><Check aria-hidden="true" />{message}</div>}
    {intake ? <div className="document-panel" data-testid="panel-assistant-intake"><h2>نستخرج معلومات الحرفة قبل تجهيز البطاقة</h2><p>النص محفوظ كما راجعته. لم تُجهّز بطاقة التوثيق النهائية بعد.</p><div className="review-original" data-testid="text-original-review">{draft.originalText}</div><AssistantConsent ready={assistantStatus.data?.status === 'ready'} loading={assistantStatus.isLoading} failed={assistantStatus.isError} message={assistantStatus.data?.message} checked={assistantConsent} onChange={setAssistantConsent} onRetry={() => { void assistantStatus.refetch(); }} /><div className="form-actions"><button type="button" className="button-primary" disabled={!assistantConsent || assistantStatus.data?.status !== 'ready' || askAssistant.isPending} onClick={() => requestInitialAssistantQuestion()} data-testid="button-assistant-review">{askAssistant.isPending ? 'جارٍ استخراج معلومات الحرفة…' : 'متابعة التوثيق'}</button><button type="button" className="button-quiet" disabled={askAssistant.isPending} onClick={() => { setAssistantMode(false); setAssistantFinished(false); setStep(Math.max(nextMissing(fields), 0)); setGuided(true); setLocation(`/draft/${id}?guided=1`); }} data-testid="button-manual-guidance">استكمل يدويًا دون المساعد</button></div></div> : guided && !activeQuestion ? <div className="document-panel" data-testid="panel-guidance-complete"><StorySummary fields={fields} /><h2>حُفظت المعلومات التي ذكرتها</h2><p>لا توجد أسئلة ناقصة أخرى. لن نفتح البطاقة النهائية قبل اختيارك تجهيزها.</p><button type="button" className="button-primary" onClick={() => { setGuided(false); setLocation(`/draft/${id}?review=1${assistantMode ? '&smart=1' : ''}`); }} data-testid="button-finish-review">جهّز بطاقة التوثيق</button></div> : guided && activeQuestion ? <div className="document-panel">{assistantMode ? <StorySummary fields={fields} /> : <div className="guide-progress" aria-label={`السؤال ${step + 1} من ${QUESTIONS.length}`}>{QUESTIONS.map((q, i) => <span className={i <= step ? 'done' : ''} key={q.key} />)}</div>}<div className="editor-title"><h2>{activeQuestion.title}</h2><span className="step-count">{assistantMode ? 'سؤال متابعة' : `السؤال ${step + 1} من ${QUESTIONS.length}`}</span></div><p className="question-prompt" data-testid="text-current-question">{assistantPrompt || activeQuestion.prompt}</p>
      <label className="field-label" htmlFor={`draft-${activeQuestion.key}`}>{activeQuestion.title}</label>{activeQuestion.key === 'craftName' ? <><input id={`draft-${activeQuestion.key}`} className="text-input" list="craft-name-options" value={value === UNKNOWN ? '' : value} maxLength={160} onChange={(event) => setFields((current) => ({ ...current, craftName: event.target.value }))} placeholder="اكتب اسم الحرفة كما تعرفه" data-testid="input-draft-craftName" /><datalist id="craft-name-options">{CRAFTS.map((craft) => <option value={craft.name} key={craft.slug} />)}</datalist></> : activeQuestion.key === 'adminRegionSlug' ? <select id={`draft-${activeQuestion.key}`} className="select-input" value={fields.adminRegionSlug || ''} onChange={(event) => { const selected = regionQuery.data?.find((region) => region.slug === event.target.value); setFields((current) => ({ ...current, adminRegionSlug: selected?.slug || null, region: selected?.name || '' })); }} data-testid="select-draft-region"><option value="">اختر المنطقة</option>{(regionQuery.data || []).map((region) => <option key={region.slug} value={region.slug}>{region.name}</option>)}</select> : activeQuestion.multiline ? <textarea id={`draft-${activeQuestion.key}`} className="text-area" value={value === UNKNOWN ? '' : value} maxLength={activeQuestion.key === 'steps' ? 4000 : activeQuestion.key === 'story' ? 8000 : 2000} onChange={(event) => setFields((current) => ({ ...current, [activeQuestion.key]: event.target.value }))} placeholder="اكتب ما تعرفه..." data-testid={`input-draft-${activeQuestion.key}`} /> : <input id={`draft-${activeQuestion.key}`} className="text-input" value={value === UNKNOWN ? '' : value} maxLength={activeQuestion.key === 'locality' ? 120 : 160} onChange={(event) => setFields((current) => ({ ...current, [activeQuestion.key]: event.target.value }))} placeholder="اكتب ما تعرفه..." data-testid={`input-draft-${activeQuestion.key}`} />}
      <p className="input-hint">{activeQuestion.hint}</p><AudioCapture compact storageKey={`draft-${id}`} isReady={transcription.data?.status === 'ready'} statusLoading={transcription.isLoading} statusError={transcription.isError} continuationPending={askAssistant.isPending || update.isPending} onTranscript={applyGuidedTranscript} />
      <AudioCapture key={activeQuestion.key} answerOnly storageKey={`draft-${id}-answer-${activeQuestion.key}`} isReady={transcription.data?.status === 'ready'} statusLoading={transcription.isLoading} statusError={transcription.isError} continuationPending={askAssistant.isPending || update.isPending} onTranscript={applyGuidedTranscript} />
      {assistantMode && <AssistantConsent ready={assistantStatus.data?.status === 'ready'} loading={assistantStatus.isLoading} failed={assistantStatus.isError} message={assistantStatus.data?.message} checked={assistantConsent} onChange={setAssistantConsent} onRetry={() => { void assistantStatus.refetch(); }} />}
      <div className="form-actions"><button type="button" className="button-quiet" disabled={update.isPending || askAssistant.isPending} onClick={() => saveAnswer(value, true)} data-testid="button-finish-review">جهّز بطاقة التوثيق</button><div className="answer-actions"><button type="button" className="button-secondary" disabled={assistantMode || step === 0} onClick={() => { setAssistantPrompt(''); setStep((s) => Math.max(s - 1, 0)); }} data-testid="button-previous-question"><ArrowRight aria-hidden="true" /> السابق</button><button type="button" className="button-quiet" disabled={assistantMode && !assistantConsent} onClick={() => assistantMode ? requestAssistantQuestion(true) : saveAnswer(UNKNOWN, false, true)} data-testid="button-unknown">لا أعرف</button><button type="button" className="button-primary" disabled={update.isPending || askAssistant.isPending || (assistantMode && !assistantConsent)} onClick={() => assistantMode ? requestAssistantQuestion() : saveAnswer(value)} data-testid="button-next-question">{update.isPending ? 'جارٍ الحفظ…' : askAssistant.isPending ? 'جارٍ اختيار السؤال…' : assistantMode ? 'متابعة مع المساعد' : 'التالي'} <ArrowLeft aria-hidden="true" /></button></div></div><div className="notice" style={{ marginTop: 22 }} data-testid="status-draft-assistant"><Hand aria-hidden="true" /><span>{assistantMode && assistantStatus.data?.status === 'ready' ? 'المعلومات التي ذكرتها محفوظة منفصلة عن النص الأصلي. يمكنك إيقاف الأسئلة وتجهيز البطاقة في أي وقت.' : assistantStatus.isLoading ? 'جارٍ التحقق من حالة المساعد…' : assistantStatus.isError ? 'تعذر التحقق من حالة المساعد؛ الإرشاد اليدوي متاح.' : assistantStatus.data?.status === 'ready' ? assistantStatus.data.message : assistantStatus.data?.message || 'الإرشاد يدوي؛ المساعد غير مهيأ.'}</span></div></div> :
      <>
        <StorySummary fields={fields} />
        <div className="small-meta"><span><Clock3 aria-hidden="true" /> أُنشئت: {formatDate(draft.createdAt)}</span><span><Save aria-hidden="true" /> آخر حفظ: {formatDate(draft.updatedAt)}</span></div>
        <div className="review-card"><div className="review-header"><h3>بطاقة الرواية</h3><button type="button" className="button-secondary" disabled={askAssistant.isPending} onClick={() => setEditingFields((v) => !v)} data-testid="button-edit-fields"><Pencil aria-hidden="true" /> {editingFields ? 'إغلاق التعديل' : 'تعديل الحقول'}</button></div><div className="review-body">
          <div className="editor-title"><h2>النص الأصلي</h2><button type="button" className="button-quiet" disabled={askAssistant.isPending} onClick={() => { setEditingOriginal((v) => !v); setOriginalText(draft.originalText); }} data-testid="button-toggle-original-edit"><Pencil aria-hidden="true" /> {editingOriginal ? 'إغلاق التعديل' : 'تعديل النص'}</button></div>
          {editingOriginal ? <div className="original-edit"><label className="field-label" htmlFor="edit-original-text">النص كما تود حفظه</label><textarea id="edit-original-text" className="text-area" maxLength={12000} value={originalText} onChange={(e) => setOriginalText(e.target.value)} data-testid="input-edit-original" /><button type="button" className="button-primary" onClick={() => save(fields, originalText, () => setEditingOriginal(false))} data-testid="button-save-original-edit"><Save aria-hidden="true" /> احفظ النص الأصلي</button></div> : <div className="review-original" data-testid="text-original-review">{draft.originalText || 'لا يوجد نص محفوظ.'}</div>}
          <AudioCapture compact storageKey={`draft-${id}`} isReady={transcription.data?.status === 'ready'} statusLoading={transcription.isLoading} statusError={transcription.isError} onTranscript={(text) => appendDraftTranscript(text)} continuationPending={update.isPending || askAssistant.isPending} />
    <h2 className="subsection-title">حقول الرواية</h2>{editingFields ? <><div className="review-grid">{QUESTIONS.map(({ key, title, multiline }) => <label className="review-item review-edit-item" key={key} data-testid={`field-review-${key}`}><span>{title}</span>{key === 'craftName' ? <input className="text-input" list="craft-name-options" value={fields.craftName === UNKNOWN ? '' : fields.craftName} maxLength={160} onChange={(event) => setFields((current) => ({ ...current, craftName: event.target.value }))} data-testid={`input-edit-${key}`} /> : key === 'adminRegionSlug' ? <select className="select-input" value={fields.adminRegionSlug || ''} onChange={(event) => { const selected = regionQuery.data?.find((region) => region.slug === event.target.value); setFields((current) => ({ ...current, adminRegionSlug: selected?.slug || null, region: selected?.name || '' })); }} data-testid={`input-edit-${key}`}><option value="">غير موثّق</option>{(regionQuery.data || []).map((region) => <option value={region.slug} key={region.slug}>{region.name}</option>)}</select> : multiline ? <textarea className="text-area" maxLength={key === 'steps' ? 4000 : key === 'story' ? 8000 : 2000} value={(fields[key] ?? '') === UNKNOWN ? '' : fields[key] ?? ''} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} data-testid={`input-edit-${key}`} /> : <input className="text-input" maxLength={key === 'locality' ? 120 : key === 'storytellerName' || key === 'knowledgeHolderName' ? 160 : 2000} value={(fields[key] ?? '') === UNKNOWN ? '' : fields[key] ?? ''} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} data-testid={`input-edit-${key}`} />}</label>)}</div><div className="form-actions"><span className="step-count">النص والحقول منفصلان</span><button type="button" className="button-primary" onClick={saveAllFields} disabled={update.isPending} data-testid="button-save-fields"><Save aria-hidden="true" /> احفظ الحقول</button></div></> : <div className="review-grid">{QUESTIONS.map(({ key, title }) => { const safeFields = normalizeDraftFields(draft.fields); const value = key === 'adminRegionSlug' ? safeFields.region : safeFields[key]; return <div className="review-item" key={key} data-testid={`field-review-${key}`}><span>{title}</span><strong>{cleanDraftValue(value) || UNKNOWN}</strong></div>; })}</div>}
        </div></div>
        {!assistantMode && assistantStatus.data?.status === 'ready' && <section className="assistant-consent-panel"><p>يمكن للمساعد استخراج ما ورد في نصك فقط، ثم اقتراح سؤال واحد عن أهم تفصيل ناقص. يتطلب ذلك إرسال النص إلى OpenAI عبر Replit AI Integrations.</p><label className="consent-row"><input type="checkbox" checked={assistantConsent} onChange={(event) => setAssistantConsent(event.target.checked)} data-testid="check-consent-assistant-send" /><span><strong>أوافق على إرسال نص حكايتي للمساعد</strong><small>لا يضيف المساعد معلومات من معرفته العامة، ويمكنك متابعة البطاقة يدويًا بدلًا من ذلك.</small></span></label><p className="input-hint">{!assistantConsent ? 'وافق على إرسال النص قبل بدء الاستخلاص.' : !draft.originalText.trim() ? 'أضف نص الحكاية أولًا.' : editingOriginal ? 'احفظ تعديل النص قبل الاستخلاص.' : askAssistant.isPending ? 'يجري طلب واحد الآن؛ لا ترسل طلبًا آخر.' : 'سيبدأ الاستخلاص عند الضغط على الزر.'}</p><button type="button" className="button-primary" onClick={() => requestInitialAssistantQuestion()} disabled={!assistantConsent || askAssistant.isPending || update.isPending || editingOriginal || !draft.originalText.trim()} data-testid="button-assistant-review">{askAssistant.isPending ? 'جارٍ استخراج ما ورد في الحكاية…' : 'استخرج ما ورد في حكايتي'}</button></section>}
        {assistantStatus.data?.status !== 'ready' && <div className="notice" data-testid="status-draft-assistant"><Hand aria-hidden="true" /><span>{assistantStatus.isLoading ? 'جارٍ التحقق من حالة المساعد…' : assistantStatus.isError ? 'تعذر التحقق من حالة المساعد؛ التوثيق اليدوي متاح.' : assistantStatus.data?.message || 'المساعد غير مهيأ؛ يمكنك متابعة الحقول يدويًا.'}</span></div>}
        <div className="form-actions"><span className="step-count">معلومات البطاقة محفوظة</span><div className="answer-actions"><button type="button" className="button-secondary" onClick={() => { const next = nextMissing(fields); if (next < 0) { setEditingFields(true); return; } setStep(next); setGuided(true); setLocation(`/draft/${id}?guided=1`); }} data-testid="button-continue-documentation"><Pencil aria-hidden="true" /> استكمل الحقول</button></div></div>
        {canSubmit ? <section className="consent-panel"><span className="eyebrow">قبل الإرسال للمراجعة</span><h2>موافقتان منفصلتان</h2><label className="consent-row"><input type="checkbox" checked={consentPublish} onChange={(event) => setConsentPublish(event.target.checked)} data-testid="check-consent-publish" /><span><strong>أوافق على النشر بعد الاعتماد</strong><small>لن تصبح الرواية عامة قبل اعتماد فريق المراجعة.</small></span></label><fieldset className="attribution-choice"><legend>كيف تود أن تُنسب الرواية؟</legend><label className="consent-row"><input type="radio" name={`attribution-${id}`} checked={consentAttribution === true} onChange={() => setConsentAttribution(true)} data-testid="radio-consent-attribution-name" /><span><strong>أوافق على إظهار الاسم الذي أدخلته</strong></span></label><label className="consent-row"><input type="radio" name={`attribution-${id}`} checked={consentAttribution === false} onChange={() => setConsentAttribution(false)} data-testid="radio-consent-attribution-anonymous" /><span><strong>أوافق على النشر دون إظهار اسمي</strong><small>ستظهر الرواية باسم «راوٍ غير منسوب». راجع القصة أيضًا حتى لا تتضمن اسمك داخل نصها.</small></span></label></fieldset><button type="button" className="button-primary" onClick={submitDraft} disabled={submit.isPending} data-testid="button-submit-review">{submit.isPending ? 'جارٍ الإرسال…' : 'أرسل للمراجعة'} <ArrowLeft aria-hidden="true" /></button><p className="input-hint">الإرسال يغيّر الحالة إلى «بانتظار المراجعة» فقط؛ لا يمكنك اعتماد روايتك بنفسك.</p></section> : <div className="notice" data-testid="status-submission-locked"><LockKeyhole aria-hidden="true" /><span>لا يمكن تعديل أو إعادة إرسال هذه البطاقة من حالتها الحالية.</span></div>}
      </>}
    </section></div>;
}

function ReviewPage() {
  const [adminStatus, setAdminStatus] = useState<{ configured: boolean; authenticated: boolean } | null>(null);
  const [adminStatusLoading, setAdminStatusLoading] = useState(true);
  const [adminCode, setAdminCode] = useState('');
  const [adminGateError, setAdminGateError] = useState('');
  const [adminGateBusy, setAdminGateBusy] = useState(false);
  const regions = useListNaqshRegions({ query: { queryKey: getListNaqshRegionsQueryKey() } });
  const catalog = useListNaqshAdminCrafts({ query: { queryKey: getListNaqshAdminCraftsQueryKey(), enabled: Boolean(adminStatus?.authenticated) } });
  const institutionInterests = useListNaqshInstitutionInterests({ query: { queryKey: getListNaqshInstitutionInterestsQueryKey(), enabled: Boolean(adminStatus?.authenticated) } });
  const params = { status: 'pending' as const };
  const query = useListNaqshSubmissions(params, { query: { queryKey: getListNaqshSubmissionsQueryKey(params), enabled: Boolean(adminStatus?.authenticated) } });
  const review = useReviewNaqshSubmission();
  const createCraft = useCreateNaqshCraft();
  const cache = useQueryClient();
  useEffect(() => {
    let active = true;
    void fetch(`${basePath}/api/naqsh/admin/status`, { credentials: 'same-origin' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || 'تعذر التحقق من حالة الإدارة.');
        if (active) setAdminStatus(data);
      })
      .catch((cause: unknown) => {
        if (active) setAdminGateError(cause instanceof Error ? cause.message : 'تعذر التحقق من حالة الإدارة.');
      })
      .finally(() => { if (active) setAdminStatusLoading(false); });
    return () => { active = false; };
  }, []);
  const [selected, setSelected] = useState<NaqshDraft | null>(null);
  const [reviewFields, setReviewFields] = useState<NaqshDraftFields>({ ...EMPTY_FIELDS });
  const [note, setNote] = useState('');
  const [reviewCraftSlug, setReviewCraftSlug] = useState('');
  const [reviewRegionSlug, setReviewRegionSlug] = useState('');
  const [reviewLocality, setReviewLocality] = useState('');
  const [error, setError] = useState('');
  const [createNotice, setCreateNotice] = useState('');
  const [createError, setCreateError] = useState('');
  const [newCraftRegions, setNewCraftRegions] = useState<string[]>([]);
  const [newCraftForm, setNewCraftForm] = useState({
    name: '', cardDescription: '', summary: '', materials: '', tools: '', uses: '', steps: '', methodNote: '',
  });
  const setCraftText = (key: keyof typeof newCraftForm, value: string) => setNewCraftForm((current) => ({ ...current, [key]: value }));
  const loginAdmin = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!adminCode) { setAdminGateError('أدخل رمز الإدارة للمتابعة.'); return; }
    const code = adminCode;
    setAdminCode('');
    setAdminGateBusy(true);
    setAdminGateError('');
    try {
      const response = await fetch(`${basePath}/api/naqsh/admin/login`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();
      if (response.status === 503) {
        setAdminStatus({ configured: false, authenticated: false });
        setAdminGateError('');
        return;
      }
      if (!response.ok) throw new Error(data?.error || 'تعذر بدء جلسة الإدارة.');
      setAdminStatus({ configured: true, authenticated: true });
      await cache.invalidateQueries({ queryKey: getListNaqshSubmissionsQueryKey(params) });
      await cache.invalidateQueries({ queryKey: getListNaqshAdminCraftsQueryKey() });
      await cache.invalidateQueries({ queryKey: getListNaqshInstitutionInterestsQueryKey() });
    } catch (cause) {
      setAdminGateError(cause instanceof Error ? cause.message : 'تعذر الاتصال بالخادم.');
    } finally {
      setAdminGateBusy(false);
    }
  };
  const logoutAdmin = async () => {
    setAdminGateBusy(true);
    try {
      await fetch(`${basePath}/api/naqsh/admin/logout`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      setAdminStatus((current) => current ? { ...current, authenticated: false } : current);
      setAdminCode('');
      await cache.invalidateQueries({ queryKey: getListNaqshSubmissionsQueryKey(params) });
      await cache.invalidateQueries({ queryKey: getListNaqshAdminCraftsQueryKey() });
      await cache.invalidateQueries({ queryKey: getListNaqshInstitutionInterestsQueryKey() });
    } catch {
      setAdminGateError('تعذر إنهاء جلسة الإدارة. أعد تحميل الصفحة.');
    } finally {
      setAdminGateBusy(false);
    }
  };
  const splitList = (value: string) => value.split('\n').map((item) => item.trim()).filter(Boolean);
  const createCraftRecord = () => {
    const data: NaqshCraftInput = {
      name: newCraftForm.name.trim(),
      cardDescription: newCraftForm.cardDescription.trim(),
      summary: newCraftForm.summary.trim(),
      materials: splitList(newCraftForm.materials),
      tools: splitList(newCraftForm.tools),
      uses: splitList(newCraftForm.uses),
      steps: splitList(newCraftForm.steps),
      methodNote: newCraftForm.methodNote.trim(),
      regionSlugs: newCraftRegions,
    };
    if (data.name.length < 2 || !data.cardDescription || !data.summary) {
      setCreateError('أدخل اسم الحرفة ووصف البطاقة والنبذة قبل الحفظ.');
      return;
    }
    setCreateError('');
    createCraft.mutate({ data }, {
      onSuccess: (craft) => {
        void catalog.refetch();
        void cache.invalidateQueries({ queryKey: getListNaqshCraftsQueryKey() });
        setCreateNotice(`حُفظت «${craft.name}» كحرفة خاصة، ولن تظهر للعامة قبل اعتماد أول رواية.`);
        setReviewCraftSlug(craft.slug);
        setNewCraftForm({ name: '', cardDescription: '', summary: '', materials: '', tools: '', uses: '', steps: '', methodNote: '' });
        setNewCraftRegions([]);
      },
      onError: () => setCreateError('تعذر حفظ الحرفة. تحقق من اتصالك ثم أعد المحاولة.'),
    });
  };
  const openReview = (item: NaqshDraft) => {
    setSelected(item);
    setReviewFields({ ...EMPTY_FIELDS, ...item.fields });
    setNote('');
    setReviewCraftSlug(item.craftSlug || catalog.data?.find((craft) => craft.name === item.fields.craftName)?.slug || '');
    setReviewRegionSlug(item.fields.adminRegionSlug || regions.data?.find((region) => region.name === item.fields.region)?.slug || '');
    setReviewLocality(item.fields.locality || '');
    setError('');
  };
  const reviewItem = (action: 'approve' | 'request_changes' | 'reject') => {
    if (!selected) return;
    if (action !== 'approve' && !note.trim()) { setError('اكتب ملاحظة للمشارك قبل إعادة البطاقة.'); return; }
    if (action === 'approve' && (!reviewCraftSlug || !reviewRegionSlug)) { setError('اختر الحرفة والمنطقة المرجعيتين قبل الاعتماد.'); return; }
    const canonicalCraftName = catalog.data?.find((craft) => craft.slug === reviewCraftSlug)?.name || reviewFields.craftName;
    const canonicalRegionName = regions.data?.find((region) => region.slug === reviewRegionSlug)?.name || reviewFields.region;
    const reviewedFields = { ...reviewFields, craftName: canonicalCraftName, adminRegionSlug: reviewRegionSlug || reviewFields.adminRegionSlug, region: canonicalRegionName, locality: reviewLocality || reviewFields.locality };
    const body: NaqshReviewInput = { action, note, craftSlug: reviewCraftSlug || selected.craftSlug || '', adminRegionSlug: reviewRegionSlug, locality: reviewLocality, fields: reviewedFields };
    review.mutate({ id: selected.id, data: body }, { onSuccess: () => { void query.refetch(); void catalog.refetch(); setSelected(null); setNote(''); setError(''); }, onError: () => setError('تعذر حفظ قرار المراجعة. تحقق من صلاحيات الحساب ثم أعد المحاولة.') });
  };
  if (adminStatusLoading) return <div className="page-frame"><LoadingState label="جارٍ التحقق من إعدادات المراجعة…" /></div>;
  if (!adminStatus) return <div className="page-frame"><div className="document-wrap document-panel empty-state" data-testid="status-review-error"><span className="empty-icon"><CircleAlert aria-hidden="true" /></span><h2>تعذر التحقق من لوحة المراجعة</h2><p>{adminGateError || 'تحقق من اتصالك ثم أعد تحميل الصفحة.'}</p></div></div>;
  if (!adminStatus.configured) return <div className="page-frame"><div className="document-wrap document-panel empty-state" data-testid="status-admin-code-missing"><span className="empty-icon"><LockKeyhole aria-hidden="true" /></span><h2>الإدارة غير متاحة حاليًا</h2><p>لوحة المراجعة غير متاحة في الوقت الحالي.</p></div></div>;
  if (!adminStatus.authenticated) return <div className="page-frame"><div className="document-wrap document-panel empty-state" data-testid="status-admin-login"><span className="empty-icon"><LockKeyhole aria-hidden="true" /></span><h2>أدخل رمز الإدارة</h2><p>هذا المسار مخصص لمراجعي نَقش.</p><form className="admin-code-form" onSubmit={loginAdmin}><label className="field-label" htmlFor="admin-code">رمز الإدارة<input id="admin-code" className="text-input" type="password" autoComplete="off" maxLength={512} value={adminCode} onChange={(event) => setAdminCode(event.target.value)} data-testid="input-admin-code" /></label><button type="submit" className="button-primary" disabled={adminGateBusy || !adminCode} data-testid="button-admin-login">{adminGateBusy ? 'جارٍ التحقق…' : 'دخول المراجعة'}</button></form>{adminGateError && <div className="error-state" role="alert" data-testid="status-admin-login-error">{adminGateError}</div>}<p className="input-hint">لا يُحفظ الرمز في المتصفح أو قاعدة البيانات، وتُحذف قيمته من الحقل بعد محاولة الدخول.</p></div></div>;
  return <div className="page-frame appear"><section className="explore-intro"><span className="eyebrow">مساحة المشرف</span><h1 className="page-title">مراجعة الروايات</h1><p className="page-lead">راجع النص الأصلي وحقول الرواية قبل اتخاذ قرار. المراجعة التحريرية ليست إثباتًا تاريخيًا مستقلًا.</p><button type="button" className="button-quiet" onClick={() => void logoutAdmin()} disabled={adminGateBusy} data-testid="button-admin-logout">إنهاء جلسة الإدارة</button></section>
    <details className="new-craft-panel document-panel" data-testid="panel-create-craft"><summary>إضافة حرفة إلى الدليل</summary><p className="input-hint">يُحفظ السجل خاصًا، ولا يظهر للعامة حتى اعتماد رواية مرتبطة به. يمكن حفظ السجل دون صورة.</p><div className="new-craft-grid">
      <label className="field-label">اسم الحرفة<input className="text-input" maxLength={160} value={newCraftForm.name} onChange={(event) => setCraftText('name', event.target.value)} data-testid="input-new-craft-name" /></label>
      <label className="field-label">وصف البطاقة<input className="text-input" maxLength={500} value={newCraftForm.cardDescription} onChange={(event) => setCraftText('cardDescription', event.target.value)} data-testid="input-new-craft-description" /></label>
      <label className="field-label craft-summary-field">نبذة الحرفة<textarea className="text-area" maxLength={4000} value={newCraftForm.summary} onChange={(event) => setCraftText('summary', event.target.value)} data-testid="input-new-craft-summary" /></label>
      <label className="field-label">الخامات (كل خامة في سطر)<textarea className="text-area" value={newCraftForm.materials} onChange={(event) => setCraftText('materials', event.target.value)} data-testid="input-new-craft-materials" /></label>
      <label className="field-label">الأدوات (كل أداة في سطر)<textarea className="text-area" value={newCraftForm.tools} onChange={(event) => setCraftText('tools', event.target.value)} data-testid="input-new-craft-tools" /></label>
      <label className="field-label">الاستخدامات (كل استخدام في سطر)<textarea className="text-area" value={newCraftForm.uses} onChange={(event) => setCraftText('uses', event.target.value)} data-testid="input-new-craft-uses" /></label>
      <label className="field-label">مراحل العمل (كل مرحلة في سطر)<textarea className="text-area" value={newCraftForm.steps} onChange={(event) => setCraftText('steps', event.target.value)} data-testid="input-new-craft-steps" /></label>
      <label className="field-label">ملاحظة اختلاف الطرق<textarea className="text-area" value={newCraftForm.methodNote} onChange={(event) => setCraftText('methodNote', event.target.value)} data-testid="input-new-craft-note" /></label>
    </div><fieldset className="region-checkbox-list"><legend>المناطق المعروفة للحرفة</legend>{(regions.data || []).map((region) => <label className="consent-row" key={region.slug}><input type="checkbox" checked={newCraftRegions.includes(region.slug)} onChange={(event) => setNewCraftRegions((current) => event.target.checked ? [...current, region.slug] : current.filter((slug) => slug !== region.slug))} /><span>{region.name}</span></label>)}</fieldset>{createError && <div className="error-state" role="alert" data-testid="status-create-craft-error">{createError}</div>}{createNotice && <div className="saving-state" role="status" data-testid="status-create-craft-success">{createNotice}</div>}<button type="button" className="button-primary" disabled={createCraft.isPending} onClick={createCraftRecord} data-testid="button-create-craft">{createCraft.isPending ? 'جارٍ الحفظ…' : 'حفظ الحرفة الخاصة'}</button></details>
    <details className="institution-admin-panel document-panel" data-testid="panel-institution-interests"><summary>طلبات اهتمام الجهات{institutionInterests.data?.length ? ` · ${institutionInterests.data.length}` : ''}</summary><p className="input-hint">تظهر بيانات الاتصال في هذه اللوحة المحمية لفريق نَقش فقط.</p>{institutionInterests.isLoading ? <LoadingState label="جارٍ تحميل طلبات الجهات…" /> : institutionInterests.isError ? <QueryError message="تعذر تحميل طلبات اهتمام الجهات." retry={() => { void institutionInterests.refetch(); }} /> : institutionInterests.data?.length ? <div className="institution-admin-list">{institutionInterests.data.map((interest) => <article className="institution-admin-card" key={interest.id} data-testid={`institution-interest-${interest.id}`}><header><strong>{interest.organizationName}</strong><time dateTime={interest.createdAt}>{formatDate(interest.createdAt)}</time></header><a href={`mailto:${encodeURIComponent(interest.contactEmail)}`}><Mail aria-hidden="true" />{interest.contactEmail}</a><p>{interest.needDescription}</p></article>)}</div> : <div className="empty-state institution-admin-empty" data-testid="status-institution-interests-empty"><h3>لا توجد طلبات اهتمام بعد</h3><p>ستظهر الطلبات الجديدة هنا عند حفظها.</p></div>}</details>
    {query.isLoading ? <LoadingState label="جارٍ تحميل البطاقات المرسلة…" /> : query.isError ? <QueryError message="تعذر تحميل قائمة المراجعة." retry={() => { void query.refetch(); }} /> : !query.data?.length ? <div className="empty-state document-panel" data-testid="status-review-empty"><span className="empty-icon"><Check aria-hidden="true" /></span><h2>لا توجد بطاقات بانتظار المراجعة</h2><p>ستظهر هنا البطاقات التي أرسلها أصحابها.</p></div> : <div className="review-queue">{query.data.map((item) => <article className="review-queue-card" key={item.id} data-testid={`review-submission-${item.id}`}><header><div><strong>{item.fields.craftName || 'رواية حرفة'}</strong><p>{formatDate(item.submittedAt || item.updatedAt)}</p></div><StatusBadge status={item.status} /></header><p className="review-original">{item.originalText}</p><button type="button" className="button-secondary" onClick={() => { setSelected(item); setNote(''); setReviewCraftSlug(item.craftSlug || catalog.data?.find((craft) => craft.name === item.fields.craftName)?.slug || ''); setReviewRegionSlug(item.fields.adminRegionSlug || regions.data?.find((region) => region.name === item.fields.region)?.slug || ''); setReviewLocality(item.fields.locality || ''); setError(''); }} data-testid={`button-open-review-${item.id}`}>فتح للمراجعة <ArrowLeft aria-hidden="true" /></button></article>)}</div>}
    {selected && <div className="review-modal-backdrop" role="presentation"><section className="review-modal document-panel" role="dialog" aria-modal="true" aria-labelledby="review-modal-title" data-testid="dialog-review"><button type="button" className="button-quiet modal-close" onClick={() => setSelected(null)} aria-label="إغلاق" data-testid="button-close-review"><X aria-hidden="true" /></button><span className="eyebrow">بطاقة {selected.referenceCode || selected.id}</span><h2 id="review-modal-title">مراجعة المشاركة</h2><p className="input-hint">النص الأصلي للقراءة فقط. حرّر حقول البطاقة صراحةً قبل الاعتماد؛ المراجعة ليست إثباتًا تاريخيًا مستقلًا.</p><div className="review-original">{selected.originalText || 'لم يكتب المشارك نصًا أصليًا.'}</div><div className="review-fields-editor">{QUESTIONS.map(({ key, title, multiline }) => <label className="field-label" key={key} htmlFor={`review-field-${key}`}>{title}{key === 'adminRegionSlug' ? <select id={`review-field-${key}`} className="select-input" value={reviewRegionSlug} onChange={(event) => setReviewRegionSlug(event.target.value)} data-testid="select-review-region"><option value="">غير موثّق</option>{(regions.data || []).map((region) => <option value={region.slug} key={region.slug}>{region.name}</option>)}</select> : multiline ? <textarea id={`review-field-${key}`} className="text-area" maxLength={key === 'story' ? 8000 : key === 'steps' ? 4000 : 2000} value={reviewFields[key] ?? ''} onChange={(event) => setReviewFields((current) => ({ ...current, [key]: event.target.value }))} data-testid={`input-review-field-${key}`} /> : <input id={`review-field-${key}`} className="text-input" maxLength={key === 'locality' ? 120 : 160} value={key === 'region' ? reviewFields.region : reviewFields[key] ?? ''} onChange={(event) => setReviewFields((current) => ({ ...current, [key]: event.target.value }))} data-testid={`input-review-field-${key}`} />}</label>)}</div><div className="review-canonical-fields"><label className="field-label" htmlFor="review-craft">ربط بالحرفة المرجعية</label><select id="review-craft" className="select-input" value={reviewCraftSlug} onChange={(event) => setReviewCraftSlug(event.target.value)} data-testid="select-review-craft"><option value="">اختر الحرفة</option>{(catalog.data || []).map((craft) => <option value={craft.slug} key={craft.slug}>{craft.name}{!craft.isUnderDocumentation ? '' : ' — قيد التوثيق'}</option>)}</select><label className="field-label" htmlFor="review-locality">المدينة أو القرية المرتبطة بالرواية</label><input id="review-locality" className="text-input" value={reviewLocality} onChange={(event) => setReviewLocality(event.target.value)} maxLength={120} data-testid="input-review-locality" /></div><label className="field-label" htmlFor="review-note">ملاحظة للمشارك عند الإعادة أو الرفض</label><textarea id="review-note" className="text-area" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} data-testid="input-review-note" />{regions.isError && <p className="input-hint">تعذر تحميل قائمة المناطق المرجعية.</p>}{catalog.isError && <p className="input-hint">تعذر تحميل دليل الحرف المرجعي.</p>}{error && <div className="error-state" role="alert" data-testid="status-review-error">{error}</div>}<div className="review-actions"><button type="button" className="button-secondary" disabled={review.isPending} onClick={() => reviewItem('request_changes')} data-testid="button-request-changes">إعادة للتعديل</button><button type="button" className="button-danger" disabled={review.isPending} onClick={() => reviewItem('reject')} data-testid="button-reject-submission">رفض</button><button type="button" className="button-primary" disabled={review.isPending} onClick={() => reviewItem('approve')} data-testid="button-approve-submission">{review.isPending ? 'جارٍ الحفظ…' : 'اعتماد المشاركة'} <Check aria-hidden="true" /></button></div><p className="input-hint">تظهر الرواية للعامة بعد الاعتماد فقط، مع موافقتَي صاحبها.</p></section></div>}
  </div>;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'غير متاح' : new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
function NotFoundPage() {
  return <div className="page-frame"><div className="document-wrap document-panel empty-state"><span className="empty-icon"><CircleAlert aria-hidden="true" /></span><h2>هذه الصفحة غير موجودة</h2><p>يمكنك العودة إلى الدليل أو بدء توثيق كتابي.</p><div className="hero-actions" style={{ justifyContent: 'center' }}><Link href="/explore" className="button-secondary" data-testid="link-not-found-explore">استكشاف الحرف</Link><Link href="/document" className="button-primary" data-testid="link-not-found-document">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link></div></div></div>;
}

export default App;
