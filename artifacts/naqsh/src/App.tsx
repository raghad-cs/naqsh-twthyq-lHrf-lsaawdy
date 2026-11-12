import { useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetNaqshAssistantStatusQueryKey, getGetNaqshCraftQueryKey, getGetNaqshDraftQueryKey,
  getGetNaqshMeQueryKey, getGetNaqshTranscriptionStatusQueryKey, getListNaqshCraftsQueryKey,
  getListNaqshRegionsQueryKey, getListNaqshSubmissionsQueryKey, getListMyNaqshDraftsQueryKey,
  useCreateNaqshCraft, useCreateNaqshDraft, useGetNaqshCraft, useGetNaqshDraft, useGetNaqshMe,
  useGetNaqshAssistantStatus, useGetNaqshTranscriptionStatus, useListNaqshCrafts,
  useGetNaqshNextQuestion, useListNaqshRegions, useListMyNaqshDrafts, useListNaqshSubmissions, useReviewNaqshSubmission,
  useSubmitNaqshDraft, useUpdateNaqshDraft,
} from '@workspace/api-client-react';
import type { NaqshCraftInput, NaqshDraft, NaqshDraftFields, NaqshDraftInput, NaqshReviewInput } from '@workspace/api-client-react';
import { ClerkProvider, SignIn, SignUp, useAuth, useClerk, useUser } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { arSA } from '@clerk/localizations';
import { shadcn } from '@clerk/themes';
import {
  ArrowLeft, ArrowRight, Check, ChevronLeft, CircleAlert, Clock3, FileText, Hand,
  Info, LockKeyhole, MapPin, Pencil, RefreshCw, Save, Search, ShieldCheck, SlidersHorizontal,
  Mic, Square, X, BookOpen, ExternalLink, Trash2, Upload, AudioLines,
} from 'lucide-react';
import { Link, Route, Switch, Router as WouterRouter, useLocation, useParams } from 'wouter';
import { CRAFTS } from './data/crafts';
import { SaudiRegionsMap } from './components/SaudiRegionsMap';
import { deleteLocalRecording, moveLocalRecording, readLocalRecording, saveLocalRecording } from './lib/local-audio';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const UNKNOWN = 'غير موثّق';
const EMPTY_FIELDS: NaqshDraftFields = {
  craftName: '', region: '', adminRegionSlug: null, locality: '', knowledgeHolderName: '',
  tools: '', materials: '', steps: '', uses: '', story: '', storytellerName: '',
};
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
  { key: 'storytellerName', title: 'اسم الراوي', prompt: 'كيف تحب أن يظهر اسم الراوي؟', hint: 'الاسم اختياري عند عرض الرواية للعامة.' },
];
const imageFor = (slug: string, apiImage?: string) => CRAFTS.find((craft) => craft.slug === slug)?.image || apiImage?.trim() || '';
const altFor = (slug: string, apiAlt?: string) => CRAFTS.find((craft) => craft.slug === slug)?.imageAlt || apiAlt || 'صورة لحرفة من الحرف السعودية';
const emptyValue = (value: string) => value.trim() || UNKNOWN;

function App() {
  return <QueryClientProvider client={queryClient}><WouterRouter base={basePath}><ClerkApp /></WouterRouter></QueryClientProvider>;
}

function ClerkApp() {
  const [, setLocation] = useLocation();
  if (!clerkPubKey) throw new Error('لم تكتمل إعدادات تسجيل الدخول في المشروع.');
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} localization={arSA} appearance={clerkAppearance} routerPush={(to) => setLocation(stripBase(to))} routerReplace={(to) => setLocation(stripBase(to), { replace: true })}>
    <ClerkQueryClientCacheInvalidator />
    <SiteShell />
  </ClerkProvider>;
}

function stripBase(path: string) {
  return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#704b35',
    colorForeground: '#392a20',
    colorMutedForeground: '#786b5e',
    colorDanger: '#914839',
    colorBackground: '#fbf7ee',
    colorInput: '#fcf8ef',
    colorInputForeground: '#392a20',
    colorNeutral: '#392a20',
    fontFamily: "'IBM Plex Sans Arabic', sans-serif",
    borderRadius: '14px',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-[#f8f2e7] border border-[#ddcbb5] rounded-2xl w-[440px] max-w-full overflow-hidden',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: '!text-[#392a20] !font-semibold',
    headerSubtitle: '!text-[#786b5e]',
    socialButtonsBlockButtonText: '!text-[#392a20]',
    formFieldLabel: '!text-[#392a20]',
    footerActionLink: '!text-[#704b35]',
    footerActionText: '!text-[#786b5e]',
    dividerText: '!text-[#786b5e]',
    identityPreviewEditButton: '!text-[#704b35]',
    formFieldSuccessText: '!text-[#456147]',
    alertText: '!text-[#914839]',
    logoBox: 'mx-auto',
    logoImage: 'max-h-12',
    socialButtonsBlockButton: 'min-h-12 border-[#ddcbb5] bg-[#fbf7ee]',
    formButtonPrimary: 'min-h-12 bg-[#704b35] text-[#fff8ea]',
    formFieldInput: 'min-h-12 border-[#cdbca6] bg-[#fcf8ef] text-[#392a20]',
    footerAction: 'text-[#786b5e]',
    dividerLine: 'bg-[#ddcbb5]',
    alert: 'border-[#dfbdb0] bg-[#f4e3dd]',
    otpCodeFieldInput: 'border-[#cdbca6] bg-[#fcf8ef] text-[#392a20]',
    formFieldRow: 'gap-2',
    main: 'text-[#392a20]',
  },
};

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const cache = useQueryClient();
  const previousUserId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const nextUserId = user?.id ?? null;
      if (previousUserId.current !== undefined && previousUserId.current !== nextUserId) cache.clear();
      previousUserId.current = nextUserId;
    });
    return unsubscribe;
  }, [addListener, cache]);
  return null;
}

function SiteShell() {
  const [location] = useLocation();
  const auth = useAuth();
  const { signOut } = useClerk();
  const me = useGetNaqshMe({ query: { queryKey: getGetNaqshMeQueryKey(), enabled: Boolean(auth.isLoaded && auth.isSignedIn) } });
  const isExplore = location.startsWith('/explore') || location.startsWith('/craft/');
  return <div className="naqsh-app" dir="rtl">
    <header className="site-header">
      <Link href="/" className="brand" aria-label="نَقش، الصفحة الرئيسية" data-testid="link-home-brand"><span className="brand-mark"><Hand aria-hidden="true" size={22} /></span><span><span className="brand-name">نَقش</span><span className="brand-subtitle">حكايات الحرفة السعودية</span></span></Link>
      <nav className="main-nav" aria-label="التنقل الرئيسي"><Link href="/" className={`nav-link${location === '/' ? ' active' : ''}`} data-testid="link-nav-home">الرئيسية</Link><Link href="/explore" className={`nav-link${isExplore ? ' active' : ''}`} data-testid="link-nav-explore">استكشاف الحرف</Link>{auth.isSignedIn && <Link href="/my-drafts" className={`nav-link${location === '/my-drafts' ? ' active' : ''}`} data-testid="link-nav-drafts">مسوداتي</Link>}{me.data?.role === 'admin' && <Link href="/review" className={`nav-link${location === '/review' ? ' active' : ''}`} data-testid="link-nav-review">مراجعة المشاركات</Link>}</nav>
      <div className="header-actions">{auth.isLoaded && auth.isSignedIn ? <button type="button" className="button-quiet account-action" onClick={() => void signOut({ redirectUrl: basePath || '/' })} data-testid="button-sign-out">تسجيل الخروج</button> : <Link href="/sign-in" className="button-quiet account-action" data-testid="link-header-sign-in">تسجيل الدخول</Link>}<Link href="/document" className="header-action" data-testid="link-start-documentation"><FileText aria-hidden="true" /> وثّق حرفة</Link></div>
    </header>
    <main><Switch>
      <Route path="/" component={HomePage} />
      <Route path="/explore" component={ExplorePage} />
      <Route path="/craft/:slug" component={CraftPage} />
      <Route path="/document" component={NewDraftPage} />
      <Route path="/draft/:id" component={DraftPage} />
      <Route path="/my-drafts" component={MyDraftsPage} />
      <Route path="/review" component={ReviewPage} />
      <Route path="/sign-in/*?" component={SignInPage} />
      <Route path="/sign-up/*?" component={SignUpPage} />
      <Route component={NotFoundPage} />
    </Switch></main>
    <footer className="app-footer"><p>نَقش يحفظ ما يرويه الناس، كما يروونه.</p><p>المعرفة المرجعية وروايات المشاركين مساران منفصلان.</p></footer>
  </div>;
}

function QueryError({ message, retry, testId = 'status-api-error' }: { message: string; retry?: () => void; testId?: string }) {
  return <div className="error-state" role="alert" data-testid={testId}><CircleAlert aria-hidden="true" /> {message}{retry && <button type="button" className="button-quiet" onClick={retry} data-testid="button-retry-query">إعادة المحاولة</button>}</div>;
}
function LoadingState({ label }: { label: string }) { return <div className="document-panel loading-card" role="status" data-testid="status-loading"><div className="skeleton wide" /><div className="skeleton" /><div className="skeleton short" /><p>{label}</p></div>; }

function HomePage() {
  const query = useListNaqshCrafts(undefined, { query: { queryKey: getListNaqshCraftsQueryKey() } });
  return <div className="page-frame">
    <section className="hero appear"><div><span className="eyebrow">ذاكرة تُروى بأمانة</span><h1>لكل صنعة حكاية<br /><em>تستحق البقاء</em></h1><p className="hero-copy">نحفظ الحرف السعودية وقصص أصحابها، لتبقى معرفتها حيّة للأجيال القادمة</p><div className="hero-actions"><Link href="/explore" className="button-primary" data-testid="link-home-explore">استكشف الحرف <ArrowLeft aria-hidden="true" /></Link><Link href="/document" className="button-secondary" data-testid="link-home-document"><FileText aria-hidden="true" /> وثّق حرفة</Link></div><div className="home-note"><ShieldCheck aria-hidden="true" /><span>كل رواية عامة تمر بمراجعة قبل اعتمادها.</span></div></div><div className="hero-visual"><img className="hero-image" src={`${import.meta.env.BASE_URL}images/home-weaving.jpg`} alt="يدان تجدلان شرائح الخوص" fetchPriority="high" /></div></section>
    <section className="section"><div className="section-heading"><div><span className="eyebrow">دليل الحرف</span><h2>تعرّف على الحرفة من مصادرها.</h2></div><p>المعلومات المرجعية مستقلة، وروايات المشاركين المعتمدة تظهر في مساحتها الخاصة.</p></div>
      {query.isLoading ? <LoadingState label="جارٍ تحميل دليل الحرف من الخدمة…" /> : query.isError ? <QueryError message="تعذر تحميل الحرف من الخدمة." retry={() => { void query.refetch(); }} /> : query.data?.length ? <CraftCards crafts={query.data.slice(0, 2)} /> : <div className="empty-state" data-testid="status-home-crafts-empty"><h2>لا توجد حرف منشورة بعد</h2><p>سيظهر هنا محتوى الدليل عند توفره.</p></div>}
      <div className="section-foot-link"><Link href="/explore" className="button-quiet" data-testid="link-home-all-crafts">تصفّح الدليل كاملًا <ArrowLeft aria-hidden="true" /></Link></div>
    </section>
    <section className="section"><div className="promise-band"><span className="promise-icon"><LockKeyhole aria-hidden="true" /></span><div><h3>احكِ لنا عن حرفتك</h3><p>شارك قصتك بصوتك أو بالكتابة، وسنساعدك على توثيق تفاصيلها خطوة بخطوة.</p></div><Link href="/document" className="button-secondary" data-testid="link-home-preserve">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link></div></section>
    <section className="section journey-section"><div className="section-heading"><div><span className="eyebrow">رحلة التوثيق</span><h2>من حكايتك إلى توثيق محفوظ</h2></div></div><div className="journey-rail"><article><span>١</span><div><h3>احكِ قصتك</h3><p>اكتبها أو سجّلها بالطريقة التي تريحك.</p></div></article><article><span>٢</span><div><h3>استكمل تفاصيلها</h3><p>أضف ما تعرفه، واترك ما لا تتذكره «غير موثّق».</p></div></article><article><span>٣</span><div><h3>راجع توثيقك</h3><p>راجع البطاقة ووافق على النشر ونسبة الرواية كلٌّ على حدة.</p></div></article></div></section>
  </div>;
}

function CraftCards({ crafts }: { crafts: Array<{ slug: string; name: string; cardDescription: string; image?: string; imageAlt?: string }> }) {
  return <div className="craft-grid">{crafts.map((craft) => <Link key={craft.slug} href={`/craft/${craft.slug}`} className={`craft-card${craft.slug === 'khous' ? ' khous' : ''}`} data-testid={`card-craft-${craft.slug}`}><div className="craft-card-media"><CraftImage slug={craft.slug} image={craft.image} alt={altFor(craft.slug, craft.imageAlt)} loading="lazy" /></div><div className="craft-card-copy"><h3>{craft.name}</h3><p>{craft.cardDescription}</p></div><div className="craft-card-bottom"><span>تعرّف على الحرفة</span><span className="round-arrow"><ArrowLeft aria-hidden="true" /></span></div></Link>)}</div>;
}

function CraftImage({ slug, image, alt, loading = 'lazy', className = '' }: { slug: string; image?: string; alt: string; loading?: 'lazy' | 'eager'; className?: string }) {
  const source = imageFor(slug, image);
  return source
    ? <><img className={className} src={source} alt={alt} loading={loading} /><span className="image-attribution">صورة مرفقة؛ مصدرها وترخيصها غير موثقين</span></>
    : <div className="craft-image-placeholder" role="img" aria-label={`لا توجد صورة موثقة لحرفة ${alt}`}><AudioLines aria-hidden="true" /><span>لا تتوفر صورة موثقة لهذه الحرفة بعد</span></div>;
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
      {regions.data?.length ? <section className="region-map-panel" aria-labelledby="region-map-title"><div className="region-map-heading"><div><span className="eyebrow">تصفية مكانية</span><h2 id="region-map-title">مناطق الدليل</h2></div><span>اختر منطقة من الخريطة أو القائمة</span></div><SaudiRegionsMap regions={regions.data} selectedRegion={region} onSelect={setRegion} /><div className="region-map region-picker" role="group" aria-label="اختيار منطقة"><button type="button" className={`region-map-item region-map-all${region === '' ? ' selected' : ''}`} aria-pressed={region === ''} onClick={() => setRegion('')} data-testid="button-region-all">كل المناطق</button>{regions.data.map((item) => <button type="button" key={item.slug} className={`region-map-item${region === item.slug ? ' selected' : ''}`} aria-pressed={region === item.slug} onClick={() => setRegion(item.slug)} data-testid={`button-region-${item.slug}`}>{item.name}</button>)}</div><p className="region-map-footnote">حدود المناطق: geoBoundaries (gbOpen ADM1)، بيانات OpenStreetMap / Wambacher (2017)، بترخيص ODbL 1.0. <a href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">المصدر والترخيص <ExternalLink aria-hidden="true" /></a></p></section> : null}
      {crafts.isLoading ? <LoadingState label="جارٍ البحث في الدليل…" /> : crafts.isError ? <QueryError message="تعذر تحميل نتائج البحث." retry={() => { void crafts.refetch(); }} /> : crafts.data?.length ? <CraftCards crafts={crafts.data} /> : region && !search.trim() ? <div className="empty-state explore-empty region-empty" role="status" data-testid="status-region-empty"><span className="empty-icon"><MapPin aria-hidden="true" /></span><h2>لم تُضف حكايات لهذه المنطقة بعد</h2><p>{selectedRegion ? `لم تُضف حكايات إلى ${selectedRegion.name} بعد. يمكنك المشاركة بحكاية.` : 'لم تُضف حكايات لهذه المنطقة بعد.'}</p><Link href={`/document?region=${encodeURIComponent(region)}`} className="button-primary" data-testid="link-region-share-story">شارك بحكاية <ArrowLeft aria-hidden="true" /></Link></div> : <div className="empty-state explore-empty" role="status" data-testid="status-no-crafts"><span className="empty-icon"><Search aria-hidden="true" /></span><h2>لا توجد نتائج مطابقة</h2><p>جرّب اسمًا آخر أو أزل تصفية المنطقة.</p><button type="button" className="button-secondary" onClick={() => { setSearch(''); setRegion(''); }} data-testid="button-reset-craft-filter">إعادة ضبط البحث</button></div>}
    </section><div className="promise-band"><span className="promise-icon"><BookOpen aria-hidden="true" /></span><div><h3>لديك حكاية عن حرفة؟</h3><p>ابدأ مسودة آمنة، ثم راجعها قبل إرسالها.</p></div><Link href="/document" className="button-secondary" data-testid="link-explore-document">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link></div></div>;
}

function CraftPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const query = useGetNaqshCraft(slug, { query: { enabled: !!slug, queryKey: getGetNaqshCraftQueryKey(slug) } });
  const craft = query.data;
  if (query.isLoading) return <div className="page-frame"><LoadingState label="جارٍ تحميل الحرفة ورواياتها المعتمدة…" /></div>;
  if (query.isError || !craft) return <div className="page-frame"><QueryError message="تعذر العثور على هذه الحرفة في الدليل." retry={() => { void query.refetch(); }} /><Link href="/explore" className="button-secondary" data-testid="link-craft-error-explore">العودة إلى الدليل</Link></div>;
  return <div className="page-frame appear"><div style={{ paddingTop: 24 }}><Link href="/explore" className="button-quiet" data-testid="link-back-explore"><ChevronLeft aria-hidden="true" /> العودة إلى استكشاف الحرف</Link></div>
    <section className={`craft-detail-head craft-${craft.slug}`}><div><span className="eyebrow">المعرفة المرجعية</span>{craft.isUnderDocumentation && <span className="documentation-badge" data-testid="badge-under-documentation">محتوى تجريبي قيد التوثيق</span>}<h1 className="page-title">{craft.name}</h1><p className="page-lead">{craft.summary}</p></div><div><div className="detail-image-frame"><CraftImage slug={craft.slug} image={craft.image} alt={altFor(craft.slug, craft.imageAlt)} loading="eager" className="detail-image" /></div>{imageFor(craft.slug, craft.image) && <p className="image-source-note">صورة مرفقة بالمشروع؛ مصدرها وترخيصها غير موثقين.</p>}</div></section>
    <section className="detail-section"><div className="detail-section-heading"><h2>المناطق المرتبطة</h2><p>قد ترتبط الحرفة بأكثر من منطقة، ولا تُعرض على أنها حصرية.</p></div><div className="region-list">{craft.regions.map((r) => <span className="region-chip" key={r.slug}>{r.displayName || r.name}</span>)}</div></section>
    <section className="detail-section"><h2>الخامات والأدوات</h2><div className="detail-fields"><div className="detail-field"><strong>الخامات</strong><ul>{craft.materials.map((x, i) => <li key={`${i}-${x}`}>{x}</li>)}</ul></div><div className="detail-field"><strong>الأدوات</strong><ul>{craft.tools.map((x, i) => <li key={`${i}-${x}`}>{x}</li>)}</ul></div></div></section>
    <section className="detail-section"><h2>الاستخدامات</h2><ul className="use-list">{craft.uses.map((x, i) => <li key={`${i}-${x}`}>{x}</li>)}</ul></section>
    <section className="detail-section"><h2>مراحل العمل</h2><ol className="craft-steps">{craft.steps.map((x, i) => <li key={`${i}-${x}`}>{x}</li>)}</ol><p className="method-note">{craft.methodNote}</p></section>
    <section className="detail-section stories-section"><div className="detail-section-heading"><h2>روايات المشاركين المعتمدة</h2><p>مساحة مستقلة عن معلومات الحرفة المرجعية.</p></div>{craft.stories.length ? <div className="participant-stories">{craft.stories.map((story) => <article className="participant-story" key={story.id} data-testid={`story-approved-${story.id}`}><blockquote>{story.story}</blockquote><p>{story.storytellerName || 'راوٍ غير منسوب'} · {[story.locality, story.regionName].filter(Boolean).join('، ')}</p><time dateTime={story.approvedAt}>اعتمدت في {formatDate(story.approvedAt)}</time></article>)}</div> : <div className="empty-story" data-testid="status-no-approved-stories"><Info aria-hidden="true" /><span>لا توجد روايات مشاركين معتمدة لهذه الحرفة حتى الآن.</span></div>}<p className="review-disclaimer">المراجعة التحريرية لا تُعد إثباتًا تاريخيًا مستقلًا.</p></section>
    <section className="detail-section references-section"><h2>المراجع</h2><ul className="reference-list">{craft.references.map((reference) => <li key={reference.url}><a href={reference.url} target="_blank" rel="noreferrer">{reference.title}<ExternalLink aria-hidden="true" /></a></li>)}</ul></section>
    <Link href="/document" className="button-primary" data-testid="link-detail-document"><FileText aria-hidden="true" /> أضف روايتك كتابةً</Link></div>;
}

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MAX_RECORDING_SECONDS = 120;
const ACCEPTED_AUDIO_EXTENSIONS = new Set(['wav', 'mp3', 'webm', 'ogg', 'mp4', 'm4a', 'mpga', 'mpeg']);

function AudioCapture({
  storageKey,
  isReady,
  statusMessage,
  statusLoading,
  statusError,
  onTranscript,
  onHasAudio,
}: {
  storageKey: string;
  isReady: boolean;
  statusMessage?: string;
  statusLoading: boolean;
  statusError: boolean;
  onTranscript: (text: string) => void;
  onHasAudio?: (hasAudio: boolean) => void;
}) {
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [fileName, setFileName] = useState('');
  const [audioError, setAudioError] = useState('');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const requestInFlight = useRef(false);
  const audioUrl = useMemo(() => audioBlob ? URL.createObjectURL(audioBlob) : '', [audioBlob]);

  useEffect(() => {
    let active = true;
    void readLocalRecording(storageKey).then((stored) => {
      if (!active || !stored) return;
      setAudioBlob(stored.blob);
      setFileName(stored.fileName);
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

  const storeAudio = async (blob: Blob, name: string) => {
    setAudioBlob(blob);
    setFileName(name);
    onHasAudio?.(true);
    try {
      await saveLocalRecording(storageKey, blob, name);
      setAudioError('');
    } catch {
      setAudioError('تعذّر حفظ التسجيل على هذا الجهاز؛ أبقِ الصفحة مفتوحة حتى تحفظ المسودة.');
    }
  };

  const startRecording = async () => {
    setAudioError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setAudioError('التسجيل غير مدعوم في هذا المتصفح. يمكنك رفع ملف صوتي أو الكتابة.');
      return;
    }
    try {
      const activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supportedMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const mediaRecorder = supportedMime
        ? new MediaRecorder(activeStream, { mimeType: supportedMime })
        : new MediaRecorder(activeStream);
      stream.current = activeStream;
      recorder.current = mediaRecorder;
      chunks.current = [];
      mediaRecorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks.current, { type: mediaRecorder.mimeType || 'audio/webm' });
        activeStream.getTracks().forEach((track) => track.stop());
        stream.current = null;
        setRecording(false);
        if (!blob.size) {
          setAudioError('التسجيل فارغ؛ لم يُحفظ. حاول مرة أخرى أو اكتب قصتك.');
          return;
        }
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        void storeAudio(blob, `naqsh-recording.${ext}`);
      };
      startedAt.current = Date.now();
      setSeconds(0);
      mediaRecorder.start(1000);
      setRecording(true);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') setAudioError('لم يُسمح باستخدام الميكروفون. غيّر الإذن من إعدادات المتصفح أو تابع بالكتابة.');
      else if (name === 'NotFoundError') setAudioError('لم نعثر على ميكروفون متاح. يمكنك رفع ملف صوتي أو الكتابة.');
      else if (name === 'NotReadableError') setAudioError('الميكروفون مشغول أو تعذّر تشغيله. أغلق التطبيق الآخر وحاول مجددًا.');
      else setAudioError('تعذّر بدء التسجيل. يمكنك رفع ملف صوتي أو متابعة التوثيق كتابةً.');
    }
  };

  const stopRecording = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    setRecording(false);
  };

  const chooseFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    if (file.size === 0) { setAudioError('الملف فارغ. اختر تسجيلًا آخر.'); return; }
    if (file.size > MAX_AUDIO_BYTES) { setAudioError('حجم الملف يتجاوز ٢٥ ميغابايت. اختر ملفًا أصغر.'); return; }
    if (!ACCEPTED_AUDIO_EXTENSIONS.has(extension) && !file.type.startsWith('audio/')) {
      setAudioError('صيغة الملف غير مدعومة. اختر WAV أو MP3 أو M4A أو WebM أو OGG.');
      return;
    }
    setTranscript('');
    void storeAudio(file, file.name);
  };

  const removeAudio = () => {
    setAudioBlob(null);
    setFileName('');
    setTranscript('');
    setAudioError('');
    setSeconds(0);
    onHasAudio?.(false);
    void deleteLocalRecording(storageKey).catch(() => setAudioError('تعذّر حذف النسخة المحلية.'));
  };

  const transcribe = async () => {
    if (!audioBlob || !isReady || requestInFlight.current) return;
    requestInFlight.current = true;
    setTranscribing(true);
    setAudioError('');
    try {
      const form = new FormData();
      form.append('audio', audioBlob, fileName || 'naqsh-recording.webm');
      const response = await fetch('/api/naqsh/transcription', { method: 'POST', body: form, credentials: 'include' });
      if (response.status === 503) throw new Error('transcription-unavailable');
      if (response.status === 413) throw new Error('file-too-large');
      if (response.status === 415) throw new Error('unsupported-file');
      if (!response.ok) throw new Error('request-failed');
      const result = await response.json() as { text?: string };
      if (!result.text?.trim()) throw new Error('empty-transcript');
      setTranscript(result.text);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'transcription-unavailable') setAudioError('خدمة التحويل غير مفعّلة بعد. بقي التسجيل كما هو، ويمكنك متابعة الكتابة.');
      else if (code === 'file-too-large') setAudioError('حجم التسجيل أكبر من الحد المسموح.');
      else if (code === 'unsupported-file') setAudioError('صيغة التسجيل غير مدعومة.');
      else if (code === 'empty-transcript') setAudioError('لم يظهر كلام واضح في التسجيل. لم يتغير النص الأصلي.');
      else setAudioError('تعذّر الاتصال بخدمة التحويل. لم يتغير النص الأصلي؛ حاول لاحقًا.');
    } finally {
      requestInFlight.current = false;
      setTranscribing(false);
    }
  };

  return <div className="audio-box"><div><strong>التسجيل الصوتي (اختياري)</strong><p>سجّل ثم أوقف التسجيل للاستماع إليه أو إعادته. يبقى الصوت على هذا الجهاز حتى تطلب تحويله بعد تفعيل الخدمة.</p></div>
    <div className="audio-actions">{recording ? <button type="button" className="button-danger" onClick={stopRecording} data-testid="button-stop-recording"><Square aria-hidden="true" /> إيقاف التسجيل · {toArabicDigits(seconds)} / ١٢٠ ثانية</button> : <button type="button" className="button-secondary" onClick={() => { void startRecording(); }} data-testid="button-start-recording"><Mic aria-hidden="true" /> {audioBlob ? 'إعادة التسجيل' : 'ابدأ التسجيل'}</button>}
      <label className="button-secondary file-audio-button"><Upload aria-hidden="true" /> اختر ملفًا صوتيًا<input type="file" accept="audio/*,.wav,.mp3,.m4a,.mp4,.webm,.ogg" onChange={chooseFile} data-testid="input-audio-file" /></label>
      {audioBlob && <><audio controls src={audioUrl} data-testid="audio-local-preview" /><span className="audio-file-name">{fileName}</span><button type="button" className="button-quiet" onClick={removeAudio} data-testid="button-remove-audio"><Trash2 aria-hidden="true" /> حذف التسجيل</button><button type="button" className="button-primary" disabled={!isReady || transcribing} onClick={() => { void transcribe(); }} data-testid="button-transcribe-audio">{transcribing ? 'جارٍ التحويل…' : 'حوّل التسجيل إلى نص'}</button></>}
    </div>
    {statusLoading ? <p className="input-hint" data-testid="status-transcription-loading">جارٍ التحقق من إتاحة تحويل الصوت…</p> : statusError ? <p className="input-hint" data-testid="status-transcription-error">تعذّر التحقق من الخدمة؛ التسجيل والاستماع المحليان ما زالا متاحين.</p> : statusMessage && <p className="input-hint" data-testid="status-transcription">{statusMessage}</p>}
    {transcript && <div className="transcript-review"><label className="field-label" htmlFor="transcript-review">راجع النص قبل إضافته إلى قصتك</label><textarea id="transcript-review" className="text-area" value={transcript} maxLength={12000} onChange={(event) => setTranscript(event.target.value)} data-testid="input-transcript-review" /><button type="button" className="button-secondary" onClick={() => { onTranscript(transcript.trim()); setTranscript(''); }} data-testid="button-apply-transcript">أضف النص بعد مراجعته</button><p className="input-hint">لا يستبدل هذا النص الأصلي؛ ستتم إضافته بعد موافقتك.</p></div>}
    {audioError && <div className="error-state" role="alert" data-testid="status-audio-error">{audioError}</div>}
  </div>;
}

function toArabicDigits(value: number) {
  return new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 0 }).format(value);
}

function NewDraftPage() {
  const [originalText, setOriginalText] = useState('');
  const [hasAudio, setHasAudio] = useState(false);
  const [error, setError] = useState('');
  const [, setLocation] = useLocation();
  const createDraft = useCreateNaqshDraft();
  const auth = useAuth();
  const { user } = useUser();
  const me = useGetNaqshMe({ query: { queryKey: getGetNaqshMeQueryKey(), enabled: Boolean(auth.isLoaded && auth.isSignedIn) } });
  const assistant = useGetNaqshAssistantStatus({ query: { queryKey: getGetNaqshAssistantStatusQueryKey() } });
  const transcription = useGetNaqshTranscriptionStatus({ query: { queryKey: getGetNaqshTranscriptionStatusQueryKey() } });
  const regionQuery = useListNaqshRegions({ query: { queryKey: getListNaqshRegionsQueryKey() } });
  const requestedRegion = new URLSearchParams(window.location.search).get('region') || '';
  const audioKey = user?.id ? `new-${user.id}` : 'new-anonymous';
  useEffect(() => {
    if (!user?.id) return;
    void readLocalRecording(`new-${user.id}`).then((existing) => {
      if (!existing) void moveLocalRecording('new-anonymous', `new-${user.id}`);
    }).catch(() => {});
  }, [user?.id]);

  const addTranscript = (text: string) => setOriginalText((current) => current.trim() ? `${current.trim()}\n${text}` : text);
  const startDraft = () => {
    if (!originalText.trim() && !hasAudio) { setError('اكتب جملة عن الحرفة أو سجّل قصة صوتية أولًا.'); return; }
    if (me.isError || !me.data) { setError('سجّل الدخول لحفظ مسودة خاصة بك.'); return; }
    setError('');
    const initialFields = { ...EMPTY_FIELDS, story: originalText.trim() };
    const chosenRegion = regionQuery.data?.find((region) => region.slug === requestedRegion);
    if (chosenRegion) {
      initialFields.adminRegionSlug = chosenRegion.slug;
      initialFields.region = chosenRegion.name;
    }
    const data: NaqshDraftInput = { originalText, fields: initialFields };
    createDraft.mutate({ data }, { onSuccess: (draft) => {
      queryClient.setQueryData(getGetNaqshDraftQueryKey(draft.id), draft);
      void moveLocalRecording(audioKey, `draft-${draft.id}`);
      setLocation(`/draft/${draft.id}?guided=1`);
    }, onError: () => setError('تعذر حفظ المسودة. تحقق من اتصالك ثم أعد المحاولة.') });
  };

  return <div className="page-frame appear"><section className="document-wrap"><div className="document-heading"><span className="eyebrow">توثيق حرفة</span><h1 className="page-title">ابدأ بما تريد أن يُحفظ.</h1><p className="page-lead">اكتب قصتك أو سجّلها. يبقى كلامك الأصلي محفوظًا كما كتبته، وتراجع أي نص محوّل قبل إضافته.</p></div>
    <div className="document-panel"><h2>قصتك</h2><p>اكتب باللهجة التي تفضلها. لن نعيد صياغة كلامك أو نستبدله بملخص.</p><label className="field-label" htmlFor="original-text">ما الذي تود توثيقه؟</label><textarea id="original-text" className="text-area" value={originalText} maxLength={12000} onChange={(event) => { setOriginalText(event.target.value); setError(''); }} placeholder="اكتب الحكاية أو ما تتذكره عن الحرفة..." data-testid="input-original-text" /><p className="input-hint">حتى ١٢٬٠٠٠ حرف. اضغط «احفظ المسودة» لحفظ النص في حسابك.</p>
      <AudioCapture storageKey={audioKey} isReady={transcription.data?.status === 'ready'} statusMessage={transcription.data?.message} statusLoading={transcription.isLoading} statusError={transcription.isError} onTranscript={addTranscript} onHasAudio={setHasAudio} />
      {assistant.isError ? <div className="notice" data-testid="status-assistant-unavailable"><Info aria-hidden="true" /> تعذّر التحقق من الإرشاد؛ يمكنك إكمال البطاقة يدويًا.</div> : assistant.data?.status !== 'ready' ? <div className="notice" data-testid="status-assistant-disabled"><Info aria-hidden="true" /><span>الإرشاد اليدوي متاح. المساعدة الآلية غير مفعّلة حاليًا.</span></div> : <div className="notice" data-testid="status-assistant"><Info aria-hidden="true" /><span>{assistant.data.message}</span></div>}
      {error && <div className="error-state" role="alert" data-testid="status-create-error">{error}{!auth.isSignedIn && <Link href="/sign-in" className="button-quiet" data-testid="link-sign-in-required">تسجيل الدخول</Link>}</div>}
      <div className="form-actions"><span className="step-count">مسودة خاصة، لا تُنشر تلقائيًا</span><button type="button" className="button-primary" disabled={createDraft.isPending || !auth.isLoaded} onClick={startDraft} data-testid="button-save-original">{createDraft.isPending ? 'جارٍ حفظ المسودة…' : 'احفظ المسودة وابدأ الإرشاد'} <ArrowLeft aria-hidden="true" /></button></div>
      <div className="notice" style={{ marginTop: 24 }}><ShieldCheck aria-hidden="true" /><span>المسودة خاصة بحسابك. الإرسال للمراجعة منفصل ويتطلب موافقتين واضحتين.</span></div>
    </div></section></div>;
}

function MyDraftsPage() {
  const query = useListMyNaqshDrafts({ query: { queryKey: getListMyNaqshDraftsQueryKey() } });
  return <div className="page-frame appear"><section className="explore-intro"><span className="eyebrow">مساحة شخصية</span><h1 className="page-title">مسوداتي</h1><p className="page-lead">المسودات محفوظة لحسابك فقط. الإرسال لا يعني الاعتماد أو النشر.</p></section>
    {query.isLoading ? <LoadingState label="جارٍ تحميل مسوداتك…" /> : query.isError ? <QueryError message="تعذر تحميل المسودات. قد تحتاج إلى تسجيل الدخول." retry={() => { void query.refetch(); }} /> : query.data?.length ? <div className="draft-list">{query.data.map((draft) => <Link href={`/draft/${draft.id}`} className="draft-row" key={draft.id} data-testid={`card-draft-${draft.id}`}><div><strong>{draft.fields.craftName || 'رواية حرفة'}</strong><p>{draft.originalText.slice(0, 130)}{draft.originalText.length > 130 ? '…' : ''}</p><span>{formatDate(draft.updatedAt)}</span></div><StatusBadge status={draft.status} /><ArrowLeft aria-hidden="true" /></Link>)}</div> : <div className="empty-state document-panel" data-testid="status-no-drafts"><span className="empty-icon"><FileText aria-hidden="true" /></span><h2>لا توجد مسودات بعد</h2><p>ابدأ بكتابة ما تتذكره. سيتم حفظه قبل أي مراجعة أو إرسال.</p><Link href="/document" className="button-primary" data-testid="link-empty-new-draft">ابدأ مسودة <ArrowLeft aria-hidden="true" /></Link></div>}
  </div>;
}

function StatusBadge({ status }: { status: string }) {
  const names: Record<string, string> = { draft: 'مسودة', pending: 'بانتظار المراجعة', needs_changes: 'تحتاج إلى تعديل', rejected: 'لم تعتمد', approved: 'معتمدة' };
  return <span className={`status-badge status-${status}`} data-testid={`status-badge-${status}`}>{names[status] || status}</span>;
}

function DraftPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const guidedInitial = new URLSearchParams(window.location.search).get('guided') === '1';
  const [guided, setGuided] = useState(guidedInitial);
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState<NaqshDraftFields>({ ...EMPTY_FIELDS });
  const [originalText, setOriginalText] = useState('');
  const [editingOriginal, setEditingOriginal] = useState(false);
  const [editingFields, setEditingFields] = useState(false);
  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [consentPublish, setConsentPublish] = useState(false);
  const [consentAttribution, setConsentAttribution] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const initialized = useRef('');
  const draftQuery = useGetNaqshDraft(id, { query: { queryKey: getGetNaqshDraftQueryKey(id) } });
  const update = useUpdateNaqshDraft();
  const submit = useSubmitNaqshDraft();
  const assistantStatus = useGetNaqshAssistantStatus({ query: { queryKey: getGetNaqshAssistantStatusQueryKey() } });
  const askAssistant = useGetNaqshNextQuestion();
  const draft = draftQuery.data as NaqshDraft | undefined;
  const question = QUESTIONS[step];
  const nextMissing = (values: NaqshDraftFields, after = -1) => QUESTIONS.findIndex(({ key }, i) => i > after && !values[key]?.trim());
  useEffect(() => { if (draft && initialized.current !== id) { initialized.current = id; setFields({ ...EMPTY_FIELDS, ...draft.fields }); setOriginalText(draft.originalText); setConsentPublish(draft.consentToPublish); setConsentAttribution(draft.consentToAttribution); } }, [draft, id]);
  const save = (nextFields: NaqshDraftFields, nextOriginal: string, done?: () => void) => {
    setError(''); setMessage('');
    if (draft && draft.originalText === nextOriginal && JSON.stringify(draft.fields) === JSON.stringify(nextFields)) { setMessage('المسودة محفوظة على الخادم.'); done?.(); return; }
    update.mutate({ id, data: { originalText: nextOriginal, fields: nextFields } }, { onSuccess: (saved) => { qc.setQueryData(getGetNaqshDraftQueryKey(id), saved); setFields({ ...EMPTY_FIELDS, ...saved.fields }); setOriginalText(saved.originalText); setMessage('حُفظت التغييرات على الخادم.'); done?.(); }, onError: () => setError('تعذر حفظ التغييرات. بقيت مدخلاتك ظاهرة؛ أعد المحاولة.') });
  };
  const saveAnswer = (value: string, finish = false, unknown = false) => {
    if (!finish && !unknown && !value.trim()) { setError('اكتب إجابتك، أو اختر «لا أعرف».'); return; }
    const updated = { ...fields, [question.key]: value.trim() || UNKNOWN };
    const next = nextMissing(updated, step);
    setAssistantPrompt('');
    const complete = finish || next === -1;
    const normalized = complete ? { ...updated, craftName: emptyValue(updated.craftName), region: emptyValue(updated.region), locality: emptyValue(updated.locality), knowledgeHolderName: emptyValue(updated.knowledgeHolderName), tools: emptyValue(updated.tools), materials: emptyValue(updated.materials), steps: emptyValue(updated.steps), uses: emptyValue(updated.uses), story: emptyValue(updated.story), storytellerName: emptyValue(updated.storytellerName) } : updated;
    setFields(normalized);
    save(normalized, originalText, () => { if (complete) { setGuided(false); setLocation(`/draft/${id}`); } else setStep(next); });
  };
  const requestAssistantQuestion = () => {
    if (!activeQuestion || assistantStatus.data?.status !== 'ready' || !value.trim()) return;
    setError('');
    askAssistant.mutate({ data: { originalText, fields, answer: value.trim(), unknown: false } }, {
      onSuccess: (result) => {
        const returnedFields = { ...EMPTY_FIELDS, ...result.fields };
        const returnedIndex = result.questionKey ? QUESTIONS.findIndex((item) => item.key === result.questionKey) : -1;
        const nextIndex = returnedIndex >= 0 ? returnedIndex : nextMissing(returnedFields);
        setFields(returnedFields);
        save(returnedFields, originalText, () => {
          if (result.finished || (nextIndex < 0 && !result.question)) {
            setGuided(false);
            setLocation(`/draft/${id}`);
          } else if (nextIndex >= 0) {
            setStep(nextIndex);
            setAssistantPrompt(result.question || '');
          } else {
            setGuided(false);
            setLocation(`/draft/${id}`);
          }
        });
      },
      onError: () => setError('تعذر الحصول على سؤال متابعة. بقيت المسودة كما هي؛ يمكنك استخدام الإرشاد اليدوي.'),
    });
  };
  const saveAllFields = () => save(fields, originalText, () => setEditingFields(false));
  const submitDraft = () => {
    if (!consentPublish || !consentAttribution) { setError('يلزم تحديد موافقتي النشر ونسبة الرواية كلٌّ على حدة.'); return; }
    submit.mutate({ id, data: { consentToPublish: consentPublish, consentToAttribution: consentAttribution } }, { onSuccess: (saved) => { qc.setQueryData(getGetNaqshDraftQueryKey(id), saved); void qc.invalidateQueries({ queryKey: getListMyNaqshDraftsQueryKey() }); setMessage('أُرسلت البطاقة. حالتها الآن: بانتظار المراجعة.'); setError(''); }, onError: () => setError('تعذر إرسال البطاقة للمراجعة. أعد المحاولة.') });
  };
  if (draftQuery.isLoading) return <div className="page-frame"><LoadingState label="جارٍ استعادة المسودة من الخادم…" /></div>;
  if (draftQuery.isError || !draft) return <div className="page-frame"><div className="document-wrap document-panel empty-state"><span className="empty-icon"><CircleAlert aria-hidden="true" /></span><h2>لم نتمكن من استعادة المسودة</h2><p>قد يكون الاتصال بالخادم منقطعًا أو أن المسودة غير متاحة.</p><div className="hero-actions" style={{ justifyContent: 'center' }}><button type="button" className="button-primary" onClick={() => { void draftQuery.refetch(); }} data-testid="button-retry-draft"><RefreshCw aria-hidden="true" /> أعد المحاولة</button><Link href="/my-drafts" className="button-secondary" data-testid="link-my-drafts-error">مسوداتي</Link></div></div></div>;
  const activeQuestion = guided ? question : undefined;
  const value = activeQuestion ? (fields[activeQuestion.key] ?? '') : '';
  const canSubmit = draft.status === 'draft' || draft.status === 'needs_changes';
  return <div className="page-frame appear"><section className="document-wrap"><div className="document-heading"><span className="eyebrow">بطاقة توثيق</span><h1 className="page-title">{guided ? 'سؤال واحد في كل مرة.' : 'بطاقة مسودتك'}</h1><p className="page-lead">النص الأصلي مستقل عن المعلومات المرجعية. هذه البطاقة لا تُعتمد إلا عبر المراجعة.</p></div>
    <div className="draft-state-line" data-testid="status-draft-state"><StatusBadge status={draft.status} />{draft.referenceCode && <span>الرقم المرجعي: {draft.referenceCode}</span>}{draft.statusNote && <span>{draft.statusNote}</span>}</div>
    {error && <div className="error-state" role="alert" data-testid="status-draft-error">{error}</div>}{message && <div className="saving-state" role="status" data-testid="status-draft-message"><Check aria-hidden="true" />{message}</div>}
    {guided && activeQuestion ? <div className="document-panel"><div className="guide-progress" aria-label={`السؤال ${step + 1} من ${QUESTIONS.length}`}>{QUESTIONS.map((q, i) => <span className={i <= step ? 'done' : ''} key={q.key} />)}</div><div className="editor-title"><h2>{activeQuestion.title}</h2><span className="step-count">السؤال {step + 1} من {QUESTIONS.length}</span></div><p className="question-prompt" data-testid="text-current-question">{assistantPrompt || activeQuestion.prompt}</p>
      <label className="field-label" htmlFor={`draft-${activeQuestion.key}`}>{activeQuestion.title}</label>{activeQuestion.key === 'craftName' ? <select id={`draft-${activeQuestion.key}`} className="select-input" value={value} onChange={(e) => setFields((f) => ({ ...f, craftName: e.target.value }))} data-testid="select-craft-name"><option value="">اختر الحرفة</option>{CRAFTS.map((c) => <option value={c.name} key={c.slug}>{c.name}</option>)}<option value={UNKNOWN}>{UNKNOWN}</option></select> : activeQuestion.multiline ? <textarea id={`draft-${activeQuestion.key}`} className="text-area" value={value === UNKNOWN ? '' : value} maxLength={8000} onChange={(e) => setFields((f) => ({ ...f, [activeQuestion.key]: e.target.value }))} placeholder="اكتب ما تعرفه..." data-testid={`input-draft-${activeQuestion.key}`} /> : <input id={`draft-${activeQuestion.key}`} className="text-input" value={value === UNKNOWN ? '' : value} maxLength={2000} onChange={(e) => setFields((f) => ({ ...f, [activeQuestion.key]: e.target.value }))} placeholder="اكتب ما تعرفه..." data-testid={`input-draft-${activeQuestion.key}`} />}
      <p className="input-hint">{activeQuestion.hint}</p><div className="form-actions"><button type="button" className="button-quiet" disabled={update.isPending || askAssistant.isPending} onClick={() => saveAnswer(value, true)} data-testid="button-finish-review">إنهاء ومراجعة</button><div className="answer-actions"><button type="button" className="button-secondary" disabled={step === 0} onClick={() => { setAssistantPrompt(''); setStep((s) => Math.max(s - 1, 0)); }} data-testid="button-previous-question"><ArrowRight aria-hidden="true" /> السابق</button><button type="button" className="button-quiet" onClick={() => saveAnswer(UNKNOWN, false, true)} data-testid="button-unknown">لا أعرف</button><button type="button" className="button-primary" disabled={update.isPending || askAssistant.isPending} onClick={() => saveAnswer(value)} data-testid="button-next-question">{update.isPending ? 'جارٍ الحفظ…' : 'حفظ ومتابعة'} <ArrowLeft aria-hidden="true" /></button>{assistantStatus.data?.status === 'ready' && <button type="button" className="button-secondary assistant-action" disabled={askAssistant.isPending || update.isPending || !value.trim()} onClick={requestAssistantQuestion} data-testid="button-ask-assistant">{askAssistant.isPending ? 'جارٍ إعداد سؤال…' : 'اسأل المساعد عن التالي'}</button>}</div></div><div className="notice" style={{ marginTop: 22 }} data-testid="status-draft-assistant"><Hand aria-hidden="true" /><span>{assistantStatus.isLoading ? 'جارٍ التحقق من حالة المساعد…' : assistantStatus.isError ? 'تعذر التحقق من حالة المساعد؛ الإرشاد اليدوي متاح.' : assistantStatus.data?.status === 'ready' ? assistantStatus.data.message : assistantStatus.data?.message || 'الإرشاد يدوي؛ المساعد غير مهيأ.'}</span></div></div> :
      <>
        <div className="small-meta"><span><Clock3 aria-hidden="true" /> أُنشئت: {formatDate(draft.createdAt)}</span><span><Save aria-hidden="true" /> آخر حفظ: {formatDate(draft.updatedAt)}</span></div>
        <div className="review-card"><div className="review-header"><h3>بطاقة الرواية</h3><button type="button" className="button-secondary" onClick={() => setEditingFields((v) => !v)} data-testid="button-edit-fields"><Pencil aria-hidden="true" /> {editingFields ? 'إغلاق التعديل' : 'تعديل الحقول'}</button></div><div className="review-body">
          <div className="editor-title"><h2>النص الأصلي</h2><button type="button" className="button-quiet" onClick={() => { setEditingOriginal((v) => !v); setOriginalText(draft.originalText); }} data-testid="button-toggle-original-edit"><Pencil aria-hidden="true" /> {editingOriginal ? 'إغلاق التعديل' : 'تعديل النص'}</button></div>
          {editingOriginal ? <div className="original-edit"><label className="field-label" htmlFor="edit-original-text">النص كما تود حفظه</label><textarea id="edit-original-text" className="text-area" maxLength={12000} value={originalText} onChange={(e) => setOriginalText(e.target.value)} data-testid="input-edit-original" /><button type="button" className="button-primary" onClick={() => save(fields, originalText, () => setEditingOriginal(false))} data-testid="button-save-original-edit"><Save aria-hidden="true" /> احفظ النص الأصلي</button></div> : <div className="review-original" data-testid="text-original-review">{draft.originalText || 'لا يوجد نص محفوظ.'}</div>}
          <h2 className="subsection-title">حقول الرواية</h2>{editingFields ? <><div className="review-grid">{QUESTIONS.map(({ key, title, multiline }) => <label className="review-item review-edit-item" key={key} data-testid={`field-review-${key}`}><span>{title}</span>{key === 'craftName' ? <select className="select-input" value={fields[key] ?? ''} onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))} data-testid={`input-edit-${key}`}><option value="">اختر الحرفة</option>{CRAFTS.map((c) => <option value={c.name} key={c.slug}>{c.name}</option>)}<option value={UNKNOWN}>{UNKNOWN}</option></select> : multiline ? <textarea className="text-area" value={(fields[key] ?? '') === UNKNOWN ? '' : fields[key] ?? ''} onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))} data-testid={`input-edit-${key}`} /> : <input className="text-input" value={(fields[key] ?? '') === UNKNOWN ? '' : fields[key] ?? ''} onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))} data-testid={`input-edit-${key}`} />}</label>)}</div><div className="form-actions"><span className="step-count">النص والحقول منفصلان</span><button type="button" className="button-primary" onClick={saveAllFields} disabled={update.isPending} data-testid="button-save-fields"><Save aria-hidden="true" /> احفظ الحقول</button></div></> : <div className="review-grid">{QUESTIONS.map(({ key, title }) => <div className="review-item" key={key} data-testid={`field-review-${key}`}><span>{title}</span><strong>{draft.fields[key] || UNKNOWN}</strong></div>)}</div>}
        </div></div>
        <div className="form-actions"><span className="step-count">المسودة محفوظة</span><button type="button" className="button-secondary" onClick={() => { const next = nextMissing(fields); if (next < 0) { setEditingFields(true); return; } setStep(next); setGuided(true); setLocation(`/draft/${id}?guided=1`); }} data-testid="button-continue-documentation"><Pencil aria-hidden="true" /> استكمل الحقول</button></div>
        {canSubmit ? <section className="consent-panel"><span className="eyebrow">قبل الإرسال للمراجعة</span><h2>موافقتان منفصلتان</h2><label className="consent-row"><input type="checkbox" checked={consentPublish} onChange={(e) => setConsentPublish(e.target.checked)} data-testid="check-consent-publish" /><span><strong>أوافق على النشر بعد الاعتماد</strong><small>لن تصبح الرواية عامة قبل اعتماد فريق المراجعة.</small></span></label><label className="consent-row"><input type="checkbox" checked={consentAttribution} onChange={(e) => setConsentAttribution(e.target.checked)} data-testid="check-consent-attribution" /><span><strong>أوافق على نسبة الرواية</strong><small>اسم الراوي اختياري للعرض العام، ويمكن إبقاؤه غير موثق.</small></span></label><button type="button" className="button-primary" onClick={submitDraft} disabled={submit.isPending} data-testid="button-submit-review">{submit.isPending ? 'جارٍ الإرسال…' : 'أرسل للمراجعة'} <ArrowLeft aria-hidden="true" /></button><p className="input-hint">الإرسال يغيّر الحالة إلى «بانتظار المراجعة» فقط؛ لا يمكنك اعتماد روايتك بنفسك.</p></section> : <div className="notice" data-testid="status-submission-locked"><LockKeyhole aria-hidden="true" /><span>لا يمكن تعديل أو إعادة إرسال هذه البطاقة من حالتها الحالية.</span></div>}
      </>}
    </section></div>;
}

function ReviewPage() {
  const me = useGetNaqshMe({ query: { queryKey: getGetNaqshMeQueryKey() } });
  const regions = useListNaqshRegions({ query: { queryKey: getListNaqshRegionsQueryKey() } });
  const catalog = useListNaqshCrafts(undefined, { query: { queryKey: getListNaqshCraftsQueryKey() } });
  const params = { status: 'pending' as const };
  const query = useListNaqshSubmissions(params, { query: { queryKey: getListNaqshSubmissionsQueryKey(params), enabled: me.data?.role === 'admin' } });
  const review = useReviewNaqshSubmission();
  const [selected, setSelected] = useState<NaqshDraft | null>(null);
  const [note, setNote] = useState('');
  const [reviewCraftSlug, setReviewCraftSlug] = useState('');
  const [reviewRegionSlug, setReviewRegionSlug] = useState('');
  const [reviewLocality, setReviewLocality] = useState('');
  const [error, setError] = useState('');
  const reviewItem = (action: 'approve' | 'request_changes' | 'reject') => {
    if (!selected) return;
    if (action !== 'approve' && !note.trim()) { setError('اكتب ملاحظة للمشارك قبل إعادة البطاقة.'); return; }
    if (action === 'approve' && (!reviewCraftSlug || !reviewRegionSlug)) { setError('اختر الحرفة والمنطقة المرجعيتين قبل الاعتماد.'); return; }
    const fields = { ...EMPTY_FIELDS, ...selected.fields };
    const canonicalCraftName = catalog.data?.find((craft) => craft.slug === reviewCraftSlug)?.name || fields.craftName;
    const canonicalRegionName = regions.data?.find((region) => region.slug === reviewRegionSlug)?.name || fields.region;
    const reviewedFields = { ...fields, craftName: canonicalCraftName, adminRegionSlug: reviewRegionSlug, region: canonicalRegionName, locality: reviewLocality };
    const body: NaqshReviewInput = { action, note, craftSlug: reviewCraftSlug || selected.craftSlug || '', adminRegionSlug: reviewRegionSlug, locality: reviewLocality, fields: reviewedFields, originalText: selected.originalText };
    review.mutate({ id: selected.id, data: body }, { onSuccess: () => { void query.refetch(); setSelected(null); setNote(''); setError(''); }, onError: () => setError('تعذر حفظ قرار المراجعة. تحقق من صلاحيات الحساب ثم أعد المحاولة.') });
  };
  if (me.isLoading) return <div className="page-frame"><LoadingState label="جارٍ التحقق من صلاحية الحساب…" /></div>;
  if (me.isError || me.data?.role !== 'admin') return <div className="page-frame"><div className="document-wrap document-panel empty-state" data-testid="status-review-access"><span className="empty-icon"><LockKeyhole aria-hidden="true" /></span><h2>لوحة المراجعة للمشرفين</h2><p>لا يمكن اعتماد مشاركة من حساب المشارك. سجّل الدخول بحساب مخوّل للوصول إلى المراجعة.</p><Link href="/sign-in" className="button-primary" data-testid="link-review-sign-in">تسجيل الدخول</Link></div></div>;
  return <div className="page-frame appear"><section className="explore-intro"><span className="eyebrow">مساحة المشرف</span><h1 className="page-title">مراجعة الروايات</h1><p className="page-lead">راجع النص الأصلي وحقول الرواية قبل اتخاذ قرار. الاعتماد إجراء للمشرف فقط.</p></section>
    {query.isLoading ? <LoadingState label="جارٍ تحميل البطاقات المرسلة…" /> : query.isError ? <QueryError message="تعذر تحميل قائمة المراجعة." retry={() => { void query.refetch(); }} /> : !query.data?.length ? <div className="empty-state document-panel" data-testid="status-review-empty"><span className="empty-icon"><Check aria-hidden="true" /></span><h2>لا توجد بطاقات بانتظار المراجعة</h2><p>ستظهر هنا البطاقات التي أرسلها أصحابها.</p></div> : <div className="review-queue">{query.data.map((item) => <article className="review-queue-card" key={item.id} data-testid={`review-submission-${item.id}`}><header><div><strong>{item.fields.craftName || 'رواية حرفة'}</strong><p>{formatDate(item.submittedAt || item.updatedAt)}</p></div><StatusBadge status={item.status} /></header><p className="review-original">{item.originalText}</p><button type="button" className="button-secondary" onClick={() => { setSelected(item); setNote(''); setReviewCraftSlug(item.craftSlug || catalog.data?.find((craft) => craft.name === item.fields.craftName)?.slug || ''); setReviewRegionSlug(item.fields.adminRegionSlug || regions.data?.find((region) => region.name === item.fields.region)?.slug || ''); setReviewLocality(item.fields.locality || ''); setError(''); }} data-testid={`button-open-review-${item.id}`}>فتح للمراجعة <ArrowLeft aria-hidden="true" /></button></article>)}</div>}
    {selected && <div className="review-modal-backdrop" role="presentation"><section className="review-modal document-panel" role="dialog" aria-modal="true" aria-labelledby="review-modal-title" data-testid="dialog-review"><button type="button" className="button-quiet modal-close" onClick={() => setSelected(null)} aria-label="إغلاق" data-testid="button-close-review"><X aria-hidden="true" /></button><span className="eyebrow">بطاقة {selected.referenceCode || selected.id}</span><h2 id="review-modal-title">مراجعة المشاركة</h2><div className="review-original">{selected.originalText}</div><div className="review-grid">{QUESTIONS.map(({ key, title }) => <div className="review-item" key={key}><span>{title}</span><strong>{selected.fields[key] || UNKNOWN}</strong></div>)}</div><div className="review-canonical-fields"><label className="field-label" htmlFor="review-craft">ربط بالحرفة المرجعية</label><select id="review-craft" className="select-input" value={reviewCraftSlug} onChange={(e) => setReviewCraftSlug(e.target.value)} data-testid="select-review-craft"><option value="">اختر الحرفة</option>{(catalog.data || []).map((craft) => <option value={craft.slug} key={craft.slug}>{craft.name}</option>)}</select><label className="field-label" htmlFor="review-region">المنطقة المرجعية</label><select id="review-region" className="select-input" value={reviewRegionSlug} onChange={(e) => setReviewRegionSlug(e.target.value)} data-testid="select-review-region"><option value="">اختر المنطقة</option>{(regions.data || []).map((region) => <option value={region.slug} key={region.slug}>{region.name}</option>)}</select><label className="field-label" htmlFor="review-locality">المدينة أو القرية</label><input id="review-locality" className="text-input" value={reviewLocality} onChange={(e) => setReviewLocality(e.target.value)} data-testid="input-review-locality" /></div><label className="field-label" htmlFor="review-note">ملاحظة للمشارك عند طلب تعديل أو رفض</label><textarea id="review-note" className="text-area" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} data-testid="input-review-note" />{regions.isError && <p className="input-hint">تعذر تحميل قائمة المناطق المرجعية.</p>}{catalog.isError && <p className="input-hint">تعذر تحميل دليل الحرف المرجعي.</p>}{error && <div className="error-state" role="alert" data-testid="status-review-error">{error}</div>}<div className="review-actions"><button type="button" className="button-secondary" disabled={review.isPending} onClick={() => reviewItem('request_changes')} data-testid="button-request-changes">إعادة للتعديل</button><button type="button" className="button-danger" disabled={review.isPending} onClick={() => reviewItem('reject')} data-testid="button-reject-submission">رفض</button><button type="button" className="button-primary" disabled={review.isPending} onClick={() => reviewItem('approve')} data-testid="button-approve-submission">{review.isPending ? 'جارٍ الحفظ…' : 'اعتماد المشاركة'} <Check aria-hidden="true" /></button></div><p className="input-hint">تظهر الرواية للعامة بعد الاعتماد فقط.</p></section></div>}
  </div>;
}

function AuthInfoPage() {
  const me = useGetNaqshMe({ query: { queryKey: getGetNaqshMeQueryKey() } });
  return <div className="page-frame"><section className="document-wrap auth-panel document-panel"><span className="eyebrow">حساب نَقش</span><h1 className="page-title">مسودتك تستحق مساحة آمنة.</h1>{me.isLoading ? <LoadingState label="جارٍ التحقق من حالة الحساب…" /> : me.data ? <><p className="page-lead">أنت مسجل الدخول. يمكنك العودة إلى مسوداتك ومتابعة التوثيق.</p><Link href="/my-drafts" className="button-primary" data-testid="link-auth-my-drafts">الذهاب إلى مسوداتي <ArrowLeft aria-hidden="true" /></Link></> : <><p className="page-lead">تسجيل الدخول وإنشاء الحساب يُداران عبر موفر الهوية المهيأ للمشروع. لا تعرض نَقش بيانات حسابك هنا.</p><div className="notice" data-testid="status-auth-provider"><Info aria-hidden="true" /><span>إذا لم تظهر لك شاشة الدخول، تحقق من تهيئة موفر المصادقة في التطبيق.</span></div><Link href="/document" className="button-secondary" data-testid="link-auth-back-document">العودة إلى التوثيق</Link></>}</section></div>;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'غير متاح' : new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
function NotFoundPage() {
  return <div className="page-frame"><div className="document-wrap document-panel empty-state"><span className="empty-icon"><CircleAlert aria-hidden="true" /></span><h2>هذه الصفحة غير موجودة</h2><p>يمكنك العودة إلى الدليل أو بدء توثيق كتابي.</p><div className="hero-actions" style={{ justifyContent: 'center' }}><Link href="/explore" className="button-secondary" data-testid="link-not-found-explore">استكشاف الحرف</Link><Link href="/document" className="button-primary" data-testid="link-not-found-document">ابدأ التوثيق <ArrowLeft aria-hidden="true" /></Link></div></div></div>;
}

export default App;
