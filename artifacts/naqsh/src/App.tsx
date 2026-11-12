import { useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetNaqshDraftQueryKey,
  useCreateNaqshDraft,
  useGetNaqshDraft,
  useUpdateNaqshDraft,
} from '@workspace/api-client-react';
import type { NaqshDraft, NaqshDraftFields, NaqshDraftInput } from '@workspace/api-client-react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  CircleAlert,
  CircleHelp,
  Clock3,
  FileText,
  Hand,
  Info,
  LockKeyhole,
  Pencil,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { Link, Route, Switch, Router as WouterRouter, useLocation, useParams, useRoute } from 'wouter';
import { CRAFTS, type CraftRecord } from './data/crafts';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

const UNKNOWN = 'غير موثّق';
const EMPTY_FIELDS: NaqshDraftFields = {
  craftName: '',
  region: '',
  tools: '',
  materials: '',
  steps: '',
  story: '',
  storytellerName: '',
};

const FIELD_LIMITS: Record<keyof NaqshDraftFields, number> = {
  craftName: 160,
  region: 120,
  tools: 2000,
  materials: 2000,
  steps: 4000,
  story: 8000,
  storytellerName: 160,
};

function normalizeFields(values: NaqshDraftFields): NaqshDraftFields {
  return {
    craftName: values.craftName.trim() || UNKNOWN,
    region: values.region.trim() || UNKNOWN,
    tools: values.tools.trim() || UNKNOWN,
    materials: values.materials.trim() || UNKNOWN,
    steps: values.steps.trim() || UNKNOWN,
    story: values.story.trim() || UNKNOWN,
    storytellerName: values.storytellerName.trim() || UNKNOWN,
  };
}

const QUESTIONS: Array<{
  key: keyof NaqshDraftFields;
  title: string;
  prompt: string;
  hint: string;
  multiline?: boolean;
}> = [
  { key: 'craftName', title: 'اسم الحرفة', prompt: 'ما اسم الحرفة التي تتحدث عنها؟', hint: 'اكتب الاسم كما تعرفه، أو اختر اسمًا من الأسماء المتاحة.' },
  { key: 'region', title: 'المكان', prompt: 'في أي منطقة أو مكان عُرفت هذه الحرفة في تجربتك؟', hint: 'اكتب ما تتذكره فقط؛ لن نضيف اسم مكان من عندنا.' },
  { key: 'tools', title: 'الأدوات', prompt: 'ما الأدوات التي كانت تُستخدم؟', hint: 'يمكنك ذكر الأسماء باللهجة التي تفضّلها.', multiline: true },
  { key: 'materials', title: 'المواد', prompt: 'ما المواد التي تتذكر استخدامها؟', hint: 'اكتب ما تعرفه، ولو كانت معلومة واحدة.', multiline: true },
  { key: 'steps', title: 'خطوات العمل', prompt: 'كيف كانت تتم الحرفة، خطوةً خطوة؟', hint: 'اكتب وصفك بطريقتك؛ النص الأصلي محفوظ كما كتبته.', multiline: true },
  { key: 'story', title: 'الحكاية', prompt: 'هل ترتبط الحرفة بذكرى أو حكاية تود حفظها؟', hint: 'هذه المساحة لحكايتك أنت، لا لتفاصيل نضيفها نيابةً عنك.', multiline: true },
  { key: 'storytellerName', title: 'اسم الراوي', prompt: 'كيف تحب أن يظهر اسم الراوي في هذه المسودة؟', hint: 'يمكنك كتابة اسمك، أو اختيار «لا أعرف» لتُحفظ المعلومة غير موثّقة.' },
];

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <SiteShell />
      </WouterRouter>
    </QueryClientProvider>
  );
}

function SiteShell() {
  const [location] = useLocation();
  const onHome = location === '/';
  const onExplore = location.startsWith('/explore') || location.startsWith('/craft/');
  return (
    <div className="naqsh-app" dir="rtl">
      <header className="site-header">
        <Link href="/" className="brand" aria-label="نَقش، الصفحة الرئيسية" data-testid="link-home-brand">
          <span className="brand-mark"><Hand aria-hidden="true" size={22} /></span>
          <span><span className="brand-name">نَقش</span><span className="brand-subtitle">حكايات الحرفة السعودية</span></span>
        </Link>
        <nav className="main-nav" aria-label="التنقل الرئيسي">
          <Link href="/" className={`nav-link${onHome ? ' active' : ''}`} data-testid="link-nav-home">الرئيسية</Link>
          <Link href="/explore" className={`nav-link${onExplore ? ' active' : ''}`} data-testid="link-nav-explore">استكشاف الحرف</Link>
        </nav>
        <Link href="/document" className="header-action" data-testid="link-start-documentation"><FileText aria-hidden="true" /> ابدأ التوثيق</Link>
      </header>
      <main>
        <Switch>
          <Route path="/" component={HomePage} />
          <Route path="/explore" component={ExplorePage} />
          <Route path="/craft/sadu" component={SaduPage} />
          <Route path="/craft/khous" component={KhousPage} />
          <Route path="/document" component={NewDraftPage} />
          <Route path="/draft/:id" component={DraftPage} />
          <Route component={NotFoundPage} />
        </Switch>
      </main>
      <footer className="app-footer">
        <p>نَقش يحفظ ما يرويه الناس، كما يروونه.</p>
        <p>الإرشاد يدوي. الصوت والمساعد الذكي لم يُفعّلا بعد.</p>
      </footer>
    </div>
  );
}

function HomePage() {
  return (
    <>
      <div className="page-frame">
        <section className="hero appear">
          <div>
            <span className="eyebrow">ذاكرة تُروى بأمانة</span>
            <h1>لكل صنعة حكاية<br /><em>تستحق البقاء.</em></h1>
            <p className="hero-copy">نحفظ الحرف السعودية وقصص أصحابها، لتبقى معرفتها حيّة للأجيال القادمة</p>
            <div className="hero-actions">
              <Link href="/explore" className="button-primary" data-testid="link-home-explore">استكشف الحرف <ArrowLeft aria-hidden="true" /></Link>
              <Link href="/document" className="button-secondary" data-testid="link-home-document"><FileText aria-hidden="true" /> وثّق حرفة</Link>
            </div>
          </div>
          <div className="hero-visual">
            <img
              className="hero-image"
              src={`${import.meta.env.BASE_URL}images/home-weaving.jpg`}
              alt="يدان تعملان على تجديل شرائح الخوص"
              fetchPriority="high"
            />
          </div>
        </section>

        <section className="section">
          <div className="section-heading">
            <div><span className="eyebrow">بداية التوثيق</span><h2>حرفتان، وما زال لكل حكاية مكان.</h2></div>
            <p>اكتشف الحرف السعودية، وتعرّف على قصصها وأدواتها وكيف تصنعها الأيدي</p>
          </div>
          <CraftCards />
        </section>

        <section className="section">
          <div className="promise-band">
            <span className="promise-icon"><LockKeyhole aria-hidden="true" /></span>
            <div><h3>نحفظ كلامك قبل أن نرتّبه.</h3><p>النص الأصلي يظل كما كتبته. الحقول المنفصلة قابلة للتعديل، وما لا تعرفه يبقى «غير موثّق».</p></div>
            <Link href="/document" className="button-secondary" data-testid="link-home-preserve">ابدأ الكتابة <ArrowLeft aria-hidden="true" /></Link>
          </div>
        </section>

        <section className="section">
          <div className="section-heading">
            <div><span className="eyebrow">رحلة واضحة</span><h2>توثيق هادئ، سؤالًا واحدًا كل مرة.</h2></div>
          </div>
          <div className="craft-grid journey-grid">
            <div className="craft-card"><div className="craft-card-top"><span className="craft-number">١ — اكتب</span><span className="craft-glyph"><Pencil aria-hidden="true" /></span></div><div><h3>احكِ قصتك</h3><p>ابدأ بالنص كما ترويه، ويبقى محفوظًا كما كتبته.</p></div></div>
            <div className="craft-card khous"><div className="craft-card-top"><span className="craft-number">٢ — استكمل</span><span className="craft-glyph"><Hand aria-hidden="true" /></span></div><div><h3>استكمل تفاصيلها</h3><p>أجب عمّا تعرفه فقط، أو اختر «لا أعرف» للمعلومة غير الموثّقة.</p></div></div>
            <div className="craft-card"><div className="craft-card-top"><span className="craft-number">٣ — راجع</span><span className="craft-glyph"><Check aria-hidden="true" /></span></div><div><h3>راجع توثيقك</h3><p>راجع النص والحقول وعدّلها قبل أي خطوة لاحقة.</p></div></div>
          </div>
          <div className="notice" style={{ marginTop: 20 }}><Info aria-hidden="true" /><span>لا يوجد توثيق صوتي أو مساعد ذكي في هذه المرحلة. لا تُستخرج المعلومات آليًا، ولا تُنشر المسودات من هذه الواجهة.</span></div>
        </section>
      </div>
    </>
  );
}

function CraftCards({ crafts = CRAFTS }: { crafts?: CraftRecord[] }) {
  return (
    <div className="craft-grid">
      {crafts.map((craft) => (
        <Link
          key={craft.slug}
          href={`/craft/${craft.slug}`}
          className={`craft-card${craft.slug === 'khous' ? ' khous' : ''}`}
          data-testid={`card-craft-${craft.slug}`}
        >
          <div className="craft-card-media">
            <img src={craft.image} alt={craft.imageAlt} loading="lazy" />
          </div>
          <div className="craft-card-copy">
            <h3>{craft.name}</h3>
            <p>{craft.cardDescription}</p>
          </div>
          <div className="craft-card-bottom"><span>تعرّف على الحرفة</span><span className="round-arrow"><ArrowLeft aria-hidden="true" /></span></div>
        </Link>
      ))}
    </div>
  );
}

function ExplorePage() {
  const [search, setSearch] = useState('');
  const [craftFilter, setCraftFilter] = useState('all');
  const visibleCrafts = useMemo(
    () => CRAFTS.filter((craft) => {
      const matchesSearch = craft.name.includes(search.trim());
      const matchesCraft = craftFilter === 'all' || craft.slug === craftFilter;
      return matchesSearch && matchesCraft;
    }),
    [search, craftFilter],
  );

  return (
    <div className="page-frame appear">
      <section className="explore-intro">
        <span className="eyebrow">دليل الحرف</span>
        <h1 className="page-title">استكشاف الحرف</h1>
        <p className="page-lead">اكتشف الحرف السعودية، وتعرّف على قصصها وأدواتها وكيف تصنعها الأيدي</p>
      </section>
      <section className="section" style={{ borderTop: 0, paddingTop: 36 }}>
        <div className="section-heading"><div><span className="eyebrow">الحرف</span><h2>اختر حرفة للتعرّف عليها.</h2></div></div>
        <div className="filter-bar">
          <label className="search-box">
            <Search aria-hidden="true" />
            <span className="visually-hidden">ابحث عن حرفة</span>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن حرفة بالاسم" data-testid="input-craft-search" />
          </label>
          <label className="filter-box">
            <SlidersHorizontal aria-hidden="true" />
            <span className="visually-hidden">تصفية الحرف</span>
            <select value={craftFilter} onChange={(event) => setCraftFilter(event.target.value)} data-testid="select-craft-filter">
              <option value="all">كل الحرف</option>
              {CRAFTS.map((craft) => <option value={craft.slug} key={craft.slug}>{craft.name}</option>)}
            </select>
          </label>
        </div>
        {visibleCrafts.length > 0 ? (
          <CraftCards crafts={visibleCrafts} />
        ) : (
          <div className="empty-state explore-empty" role="status" data-testid="status-no-crafts">
            <span className="empty-icon"><Search aria-hidden="true" /></span>
            <h2>لا توجد حرفة بهذه المواصفات بعد</h2>
            <p>لم نعثر على حرفة تطابق البحث والتصفية. جرّب تغيير الكلمات أو اختر «كل الحرف».</p>
            <button type="button" className="button-secondary" onClick={() => { setSearch(''); setCraftFilter('all'); }} data-testid="button-reset-craft-filter">إعادة ضبط البحث</button>
          </div>
        )}
      </section>
      <div className="promise-band">
        <span className="promise-icon"><CircleHelp aria-hidden="true" /></span>
        <div><h3>لديك حكاية عن حرفة؟</h3><p>يمكنك بدء مسودة كتابية وإكمال ما تعرفه فقط.</p></div>
        <Link href="/document" className="button-secondary" data-testid="link-explore-document">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link>
      </div>
    </div>
  );
}

function CraftDetailPage({ craft }: { craft: CraftRecord }) {
  return (
    <div className="page-frame appear">
      <div style={{ paddingTop: 24 }}>
        <Link href="/explore" className="button-quiet" data-testid="link-back-explore"><ChevronLeft aria-hidden="true" /> العودة إلى استكشاف الحرف</Link>
      </div>
      <section className={`craft-detail-head craft-${craft.slug}`}>
        <div>
          <span className="eyebrow">من الحرف السعودية</span>
          <h1 className="page-title">{craft.name}</h1>
          <p className="page-lead">{craft.summary}</p>
        </div>
        <div className="detail-image-frame">
          <img className="detail-image" src={craft.image} alt={craft.imageAlt} fetchPriority="high" />
        </div>
      </section>
      <section className="detail-section">
        <div className="detail-section-heading">
          <h2>المناطق المرتبطة</h2>
          <p>أمثلة لمناطق تمارس الحرفة، وليست قائمة حصرية أو شاملة.</p>
        </div>
        <div className="region-list">
          {craft.regions.map((region) => <span className="region-chip" key={region}>{region}</span>)}
        </div>
      </section>
      <section className="detail-section">
        <h2>الخامات والأدوات</h2>
        <div className="detail-fields">
          <div className="detail-field"><strong>الخامات</strong><ul>{craft.materials.map((item) => <li key={item}>{item}</li>)}</ul></div>
          <div className="detail-field"><strong>الأدوات</strong><ul>{craft.tools.map((item) => <li key={item}>{item}</li>)}</ul></div>
        </div>
      </section>
      <section className="detail-section">
        <h2>الاستخدامات</h2>
        <ul className="use-list">{craft.uses.map((item) => <li key={item}>{item}</li>)}</ul>
      </section>
      <section className="detail-section">
        <h2>مراحل العمل</h2>
        <ol className="craft-steps">{craft.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        <p className="method-note">{craft.methodNote}</p>
      </section>
      {craft.participantStories && craft.participantStories.length > 0 && (
        <section className="detail-section">
          <h2>روايات المشاركين</h2>
          <div className="participant-stories">
            {craft.participantStories.map((entry, index) => (
              <article className="participant-story" key={`${entry.storyteller}-${index}`}>
                <blockquote>{entry.story}</blockquote>
                <p>رواية منسوبة إلى: {entry.storyteller}</p>
              </article>
            ))}
          </div>
          <p className="review-disclaimer">المراجعة التحريرية لا تُعد إثباتًا تاريخيًا مستقلًا.</p>
        </section>
      )}
      <section className="detail-section references-section">
        <h2>المراجع</h2>
        <ul className="reference-list">
          {craft.references.map((reference) => (
            <li key={reference.url}>
              <a href={reference.url} target="_blank" rel="noreferrer">{reference.title}<ArrowLeft aria-hidden="true" /></a>
            </li>
          ))}
        </ul>
      </section>
      <Link href="/document" className="button-primary" data-testid="link-detail-document"><FileText aria-hidden="true" /> أضف روايتك كتابةً</Link>
    </div>
  );
}

function SaduPage() { return <CraftDetailPage craft={CRAFTS.find((craft) => craft.slug === 'sadu')!} />; }
function KhousPage() { return <CraftDetailPage craft={CRAFTS.find((craft) => craft.slug === 'khous')!} />; }

function NewDraftPage() {
  const [originalText, setOriginalText] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [, setLocation] = useLocation();
  const createDraft = useCreateNaqshDraft();

  const startDraft = () => {
    if (!originalText.trim()) {
      setErrorMessage('اكتب النص الذي تريد حفظه أولًا. يمكنك البدء بجملة واحدة.');
      return;
    }
    setErrorMessage('');
    const data: NaqshDraftInput = { originalText, fields: { ...EMPTY_FIELDS } };
    createDraft.mutate({ data }, {
      onSuccess: (draft) => {
        queryClient.setQueryData(getGetNaqshDraftQueryKey(draft.id), draft);
        setLocation(`/draft/${draft.id}?guided=1`);
      },
      onError: () => setErrorMessage('تعذّر حفظ المسودة على الخادم. تحقّق من الاتصال ثم أعد المحاولة.'),
    });
  };

  return (
    <div className="page-frame appear">
      <section className="document-wrap">
        <div className="document-heading">
          <span className="eyebrow">توثيق كتابي</span>
          <h1 className="page-title">ابدأ بما تريد أن يُحفظ.</h1>
          <p className="page-lead">اكتب روايتك أولًا. سيبقى هذا النص الأصلي مستقلًا عن حقول التوثيق التي يمكنك استكمالها لاحقًا.</p>
        </div>
        <div className="document-panel">
          <h2>النص الأصلي</h2>
          <p>اكتب كما تحب، وباللهجة التي تفضّلها. لا نعيد صياغة كلامك ولا نستخرج منه معلومات تلقائيًا.</p>
          <label className="field-label" htmlFor="original-text">ما الذي تود توثيقه؟</label>
          <textarea
            id="original-text"
            className="text-area"
            value={originalText}
            maxLength={12000}
            onChange={(event) => { setOriginalText(event.target.value); setErrorMessage(''); }}
            placeholder="اكتب الحكاية أو ما تتذكره عن الحرفة..."
            data-testid="input-original-text"
          />
          <p className="input-hint">حتى ١٢٬٠٠٠ حرف. سيتم حفظ النص كما كتبته في مسودة على الخادم.</p>
          {errorMessage && <div className="error-state" role="alert" data-testid="status-create-error">{errorMessage}</div>}
          <div className="form-actions">
            <span className="step-count">خطوة ١ من ٢ — النص الأصلي</span>
            <button type="button" className="button-primary" disabled={createDraft.isPending} onClick={startDraft} data-testid="button-save-original">
              {createDraft.isPending ? 'جارٍ حفظ المسودة…' : 'احفظ النص وابدأ الإرشاد'} <ArrowLeft aria-hidden="true" />
            </button>
          </div>
          <div className="notice" style={{ marginTop: 24 }}><ShieldCheck aria-hidden="true" /><span>الإرشاد الذي يلي الكتابة ثابت ويدوي. الصوت والمساعد الذكي لم يُفعّلا بعد.</span></div>
        </div>
      </section>
    </div>
  );
}

function DraftPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const queryClientRef = useQueryClient();
  const fromNewDraft = new URLSearchParams(window.location.search).get('guided') === '1';
  const [guided, setGuided] = useState(fromNewDraft);
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState<NaqshDraftFields>({ ...EMPTY_FIELDS });
  const [originalText, setOriginalText] = useState('');
  const [editingOriginal, setEditingOriginal] = useState(false);
  const [editingFields, setEditingFields] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [mutationError, setMutationError] = useState('');
  const initializedForId = useRef('');
  const draftQuery = useGetNaqshDraft(id, { query: { queryKey: getGetNaqshDraftQueryKey(id) } });
  const updateDraft = useUpdateNaqshDraft();
  const draft = draftQuery.data as NaqshDraft | undefined;
  const question = QUESTIONS[step];
  const nextUnanswered = (values: NaqshDraftFields, afterIndex = -1) =>
    QUESTIONS.findIndex(
      ({ key }, index) => index > afterIndex && !values[key].trim(),
    );

  useEffect(() => {
    if (draft && initializedForId.current !== id) {
      initializedForId.current = id;
      setFields({ ...EMPTY_FIELDS, ...draft.fields });
      setOriginalText(draft.originalText);
      setEditingFields(false);
    }
  }, [draft, id]);

  const writeDraft = (nextFields: NaqshDraftFields, nextOriginal: string, onSaved?: () => void) => {
    setMutationError('');
    setStatusMessage('');
    if (
      draft &&
      draft.originalText === nextOriginal &&
      JSON.stringify(draft.fields) === JSON.stringify(nextFields)
    ) {
      setStatusMessage('المسودة محفوظة على الخادم.');
      onSaved?.();
      return;
    }
    updateDraft.mutate({ id, data: { originalText: nextOriginal, fields: nextFields } }, {
      onSuccess: (saved) => {
        queryClientRef.setQueryData(getGetNaqshDraftQueryKey(id), saved);
        setFields({ ...EMPTY_FIELDS, ...saved.fields });
        setOriginalText(saved.originalText);
        setStatusMessage('حُفظت المسودة على الخادم.');
        onSaved?.();
      },
      onError: () => setMutationError('تعذّر حفظ التغييرات. بقيت مدخلاتك ظاهرة؛ تحقّق من الاتصال ثم أعد المحاولة.'),
    });
  };

  useEffect(() => {
    if (
      !draft ||
      initializedForId.current !== id ||
      updateDraft.isPending ||
      (!guided && !editingOriginal && !editingFields)
    ) {
      return;
    }

    const savedFields =
      editingFields || editingOriginal ? normalizeFields(fields) : fields;
    const hasChanges =
      draft.originalText !== originalText ||
      JSON.stringify(draft.fields) !== JSON.stringify(savedFields);
    if (!hasChanges) return;

    const timer = window.setTimeout(() => {
      setMutationError('');
      setStatusMessage('جارٍ حفظ التغييرات على الخادم…');
      updateDraft.mutate(
        { id, data: { originalText, fields: savedFields } },
        {
          onSuccess: (saved) => {
            queryClientRef.setQueryData(getGetNaqshDraftQueryKey(id), saved);
            setFields({ ...EMPTY_FIELDS, ...saved.fields });
            setOriginalText(saved.originalText);
            setStatusMessage('حُفظت التغييرات تلقائيًا على الخادم.');
          },
          onError: () =>
            setMutationError(
              'تعذّر الحفظ التلقائي. بقيت مدخلاتك ظاهرة؛ تحقّق من الاتصال ثم أعد المحاولة.',
            ),
        },
      );
    }, 850);

    return () => window.clearTimeout(timer);
  }, [
    draft,
    editingFields,
    editingOriginal,
    fields,
    guided,
    id,
    originalText,
    queryClientRef,
    updateDraft.isPending,
    updateDraft.mutate,
  ]);

  const saveQuestion = (value: string, finish = false, explicitlyUnknown = false) => {
    if (!finish && !explicitlyUnknown && !value.trim()) {
      setMutationError('اكتب إجابتك، أو اختر «لا أعرف» إذا لم تكن المعلومة معروفة.');
      return;
    }
    const nextFields = { ...fields, [question.key]: value.trim() || UNKNOWN };
    const nextStep = nextUnanswered(nextFields, step);
    const complete = finish || nextStep === -1;
    const savedFields = complete ? normalizeFields(nextFields) : nextFields;
    setFields(savedFields);
    writeDraft(savedFields, originalText, () => {
      if (complete) {
        setGuided(false);
        setLocation(`/draft/${id}`);
      } else {
        setStep(nextStep);
      }
    });
  };

  const saveFields = () => {
    const savedFields = normalizeFields(fields);
    writeDraft(savedFields, originalText, () => setEditingFields(false));
  };

  const saveOriginal = () => {
    writeDraft(fields, originalText, () => setEditingOriginal(false));
  };

  const beginGuide = () => {
    const firstUnanswered = nextUnanswered(fields);
    if (firstUnanswered === -1) {
      setGuided(false);
      setEditingFields(true);
      return;
    }
    setStep(firstUnanswered);
    setGuided(true);
    setEditingFields(false);
    setStatusMessage('');
    setLocation(`/draft/${id}?guided=1`);
  };

  if (draftQuery.isLoading) {
    return <div className="page-frame"><div className="document-wrap loading-card" role="status" data-testid="status-draft-loading"><div className="skeleton wide" /><div className="skeleton" /><div className="skeleton short" /><p>جارٍ استعادة المسودة من الخادم…</p></div></div>;
  }
  if (draftQuery.isError || !draft) {
    return (
      <div className="page-frame"><div className="document-wrap document-panel empty-state">
        <span className="empty-icon"><CircleAlert aria-hidden="true" /></span>
        <h2>لم نتمكن من استعادة المسودة</h2>
        <p>قد يكون الاتصال بالخادم منقطعًا، أو أن المسودة غير متاحة. أعد المحاولة أو ابدأ مسودة جديدة.</p>
        <div className="hero-actions" style={{ justifyContent: 'center' }}>
          <button type="button" className="button-primary" onClick={() => { void draftQuery.refetch(); }} data-testid="button-retry-draft"><RefreshCw aria-hidden="true" /> أعد المحاولة</button>
          <Link href="/document" className="button-secondary" data-testid="link-new-draft-error">مسودة جديدة</Link>
        </div>
      </div></div>
    );
  }

  const isGuided = guided && !!question;
  const fieldValue = fields[question?.key ?? 'craftName'];

  return (
    <div className="page-frame appear">
      <section className="document-wrap">
        <div className="document-heading">
          <span className="eyebrow">مسودة توثيق كتابي</span>
          <h1 className="page-title">{isGuided ? 'سؤال واحد في كل مرة.' : 'بطاقة مسودتك'}</h1>
          <p className="page-lead">هذه مسودة محفوظة فقط. لا تعني اعتمادًا أو نشرًا.</p>
        </div>

        {mutationError && <div className="error-state" role="alert" data-testid="status-save-error">{mutationError}</div>}
        {(statusMessage || updateDraft.isPending) && <div className="saving-state" role="status" data-testid="status-save-success"><Check aria-hidden="true" size={18} /> {updateDraft.isPending ? 'جارٍ حفظ التغييرات…' : statusMessage}</div>}

        {isGuided ? (
          <div className="document-panel">
            <div className="guide-progress" aria-label={`السؤال ${step + 1} من ${QUESTIONS.length}`}>
              {QUESTIONS.map((item, index) => <span className={index <= step ? 'done' : ''} key={item.key} />)}
            </div>
            <div className="editor-title"><h2>{question.title}</h2><span className="step-count">السؤال {step + 1} من {QUESTIONS.length}</span></div>
            <p style={{ fontSize: 20, fontWeight: 600, color: '#49382a', lineHeight: 1.8 }}>{question.prompt}</p>
            {question.key === 'craftName' ? (
              <div>
                <label className="field-label" htmlFor="draft-craft-name">اختر اسم الحرفة</label>
                <select className="select-input" id="draft-craft-name" value={fieldValue} disabled={updateDraft.isPending} onChange={(event) => setFields((current) => ({ ...current, craftName: event.target.value }))} data-testid="select-craft-name">
                  <option value="" disabled>اختر الحرفة</option>
                  <option value={UNKNOWN}>غير موثّق</option>
                  <option value="السدو">السدو</option>
                  <option value="صناعة الخوص">صناعة الخوص</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="field-label" htmlFor={`draft-field-${question.key}`}>{question.title}</label>
                {question.multiline ? (
                  <textarea id={`draft-field-${question.key}`} className="text-area" value={fieldValue === UNKNOWN ? '' : fieldValue} maxLength={FIELD_LIMITS[question.key]} disabled={updateDraft.isPending} onChange={(event) => setFields((current) => ({ ...current, [question.key]: event.target.value }))} placeholder="اكتب ما تعرفه..." data-testid={`input-draft-${question.key}`} />
                ) : (
                  <input id={`draft-field-${question.key}`} className="text-input" value={fieldValue === UNKNOWN ? '' : fieldValue} maxLength={FIELD_LIMITS[question.key]} disabled={updateDraft.isPending} onChange={(event) => setFields((current) => ({ ...current, [question.key]: event.target.value }))} placeholder="اكتب ما تعرفه..." data-testid={`input-draft-${question.key}`} />
                )}
              </div>
            )}
            <p className="input-hint">{question.hint}</p>
            <div className="form-actions">
              <button type="button" className="button-quiet" disabled={updateDraft.isPending} onClick={() => saveQuestion(fieldValue, true)} data-testid="button-finish-review">إنهاء ومراجعة البطاقة</button>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="button-secondary" disabled={updateDraft.isPending || step === 0} onClick={() => setStep((current) => Math.max(current - 1, 0))} data-testid="button-previous-question"><ArrowRight aria-hidden="true" /> السابق</button>
                <button type="button" className="button-quiet" disabled={updateDraft.isPending} onClick={() => saveQuestion(UNKNOWN, false, true)} data-testid="button-unknown">{updateDraft.isPending ? 'جارٍ الحفظ…' : 'لا أعرف'}</button>
                <button type="button" className="button-primary" disabled={updateDraft.isPending} onClick={() => saveQuestion(fieldValue)} data-testid="button-next-question">
                  {updateDraft.isPending ? 'جارٍ الحفظ…' : step === QUESTIONS.length - 1 ? 'حفظ ومراجعة' : 'حفظ ومتابعة'} <ArrowLeft aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="notice" style={{ marginTop: 22 }}><Hand aria-hidden="true" /><span>هذا إرشاد ثابت وليس ذكاءً اصطناعيًا. لا يُستخرج شيء من نصك تلقائيًا.</span></div>
          </div>
        ) : (
          <>
            <div className="small-meta">
              <span><Clock3 aria-hidden="true" /> أُنشئت: {formatDate(draft.createdAt)}</span>
              <span><Save aria-hidden="true" /> آخر حفظ: {formatDate(draft.updatedAt)}</span>
            </div>
            <div className="review-card">
              <div className="review-header"><h3>بطاقة التوثيق</h3><button type="button" className="button-secondary" onClick={() => setEditingFields((value) => !value)} data-testid="button-edit-fields"><Pencil aria-hidden="true" /> {editingFields ? 'إلغاء تعديل الحقول' : 'تعديل الحقول'}</button></div>
              <div className="review-body">
                <div className="editor-title"><h2>النص الأصلي</h2><button type="button" className="button-quiet" onClick={() => { setEditingOriginal((value) => !value); setOriginalText(draft.originalText); }} data-testid="button-toggle-original-edit"><Pencil aria-hidden="true" /> {editingOriginal ? 'إلغاء التعديل' : 'تعديل النص'}</button></div>
                {editingOriginal ? (
                  <div className="original-edit">
                    <label className="field-label" htmlFor="edit-original-text">النص كما تود حفظه</label>
                    <textarea id="edit-original-text" className="text-area" maxLength={12000} disabled={updateDraft.isPending} value={originalText} onChange={(event) => setOriginalText(event.target.value)} data-testid="input-edit-original" />
                    <div className="form-actions">
                      <span className="step-count">يبقى النص مستقلًا عن الحقول</span>
                      <button type="button" className="button-primary" disabled={updateDraft.isPending} onClick={saveOriginal} data-testid="button-save-original-edit"><Save aria-hidden="true" /> {updateDraft.isPending ? 'جارٍ الحفظ…' : 'احفظ النص الأصلي'}</button>
                    </div>
                  </div>
                ) : (
                  <div className="review-original" data-testid="text-original-review">{draft.originalText || 'لا يوجد نص محفوظ.'}</div>
                )}
                {editingFields ? (
                  <>
                    <div className="review-grid">
                      {QUESTIONS.map(({ key, title, multiline }) => (
                        <label className="review-item review-edit-item" key={key} data-testid={`field-review-${key}`}>
                          <span>{title}</span>
                          {key === 'craftName' ? (
                            <select className="select-input" value={fields[key]} disabled={updateDraft.isPending} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} data-testid={`input-edit-${key}`}>
                              <option value="">اختر الحرفة</option>
                              <option value="السدو">السدو</option>
                              <option value="صناعة الخوص">صناعة الخوص</option>
                              <option value={UNKNOWN}>{UNKNOWN}</option>
                            </select>
                          ) : multiline ? (
                            <textarea className="text-area" maxLength={FIELD_LIMITS[key]} value={fields[key] === UNKNOWN ? '' : fields[key]} disabled={updateDraft.isPending} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} placeholder={UNKNOWN} data-testid={`input-edit-${key}`} />
                          ) : (
                            <input className="text-input" maxLength={FIELD_LIMITS[key]} value={fields[key] === UNKNOWN ? '' : fields[key]} disabled={updateDraft.isPending} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} placeholder={UNKNOWN} data-testid={`input-edit-${key}`} />
                          )}
                        </label>
                      ))}
                    </div>
                    <div className="form-actions">
                      <span className="step-count">الحقول مستقلة عن النص الأصلي</span>
                      <button type="button" className="button-primary" disabled={updateDraft.isPending} onClick={saveFields} data-testid="button-save-fields"><Save aria-hidden="true" /> {updateDraft.isPending ? 'جارٍ الحفظ…' : 'احفظ التعديلات'}</button>
                    </div>
                  </>
                ) : (
                  <div className="review-grid">
                    {QUESTIONS.map(({ key, title }) => (
                      <div className="review-item" key={key} data-testid={`field-review-${key}`}><span>{title}</span><strong>{draft.fields?.[key] || UNKNOWN}</strong></div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="form-actions">
              <span className="step-count">مسودة محفوظة على الخادم</span>
              <button type="button" className="button-primary" onClick={beginGuide} data-testid="button-continue-documentation"><Pencil aria-hidden="true" /> استكمل الحقول الناقصة</button>
            </div>
            <div className="notice" style={{ marginTop: 22 }}><LockKeyhole aria-hidden="true" /><span>الحفظ هنا مسودة فقط. الإرشاد يدوي؛ ولا يوجد صوت أو مساعد ذكي أو نشر ضمن هذه المرحلة.</span></div>
          </>
        )}
      </section>
    </div>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'غير متاح';
  return new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function NotFoundPage() {
  const [isDraftRoute] = useRoute('/draft/:id');
  return (
    <div className="page-frame"><div className="document-wrap document-panel empty-state">
      <span className="empty-icon"><CircleHelp aria-hidden="true" /></span>
      <h2>{isDraftRoute ? 'المسودة غير متاحة' : 'هذه الصفحة غير موجودة'}</h2>
      <p>يمكنك العودة إلى استكشاف الحرف أو بدء توثيق كتابي جديد.</p>
      <div className="hero-actions" style={{ justifyContent: 'center' }}>
        <Link href="/explore" className="button-secondary" data-testid="link-not-found-explore">استكشاف الحرف</Link>
        <Link href="/document" className="button-primary" data-testid="link-not-found-document">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link>
      </div>
    </div></div>
  );
}

export default App;
