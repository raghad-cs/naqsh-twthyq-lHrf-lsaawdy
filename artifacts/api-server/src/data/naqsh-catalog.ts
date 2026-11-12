export const naqshRegions = [
  { slug: "riyadh", name: "الرياض", sortOrder: 1, geometryName: "Riyadh Region" },
  { slug: "makkah", name: "مكة المكرمة", sortOrder: 2, geometryName: "Makkah Region" },
  { slug: "madinah", name: "المدينة المنورة", sortOrder: 3, geometryName: "Al Madinah Region" },
  { slug: "qassim", name: "القصيم", sortOrder: 4, geometryName: "Al-Qassim Region" },
  { slug: "eastern", name: "المنطقة الشرقية", sortOrder: 5, geometryName: "Eastern Region" },
  { slug: "asir", name: "عسير", sortOrder: 6, geometryName: "Asir Region" },
  { slug: "tabuk", name: "تبوك", sortOrder: 7, geometryName: "Tabuk Region" },
  { slug: "hail", name: "حائل", sortOrder: 8, geometryName: "Hayel Region" },
  { slug: "northern-borders", name: "الحدود الشمالية", sortOrder: 9, geometryName: "Northern Borders Region" },
  { slug: "jazan", name: "جازان", sortOrder: 10, geometryName: "Jazan Region" },
  { slug: "najran", name: "نجران", sortOrder: 11, geometryName: "Najran Region" },
  { slug: "al-bahah", name: "الباحة", sortOrder: 12, geometryName: "Al Bahah Region" },
  { slug: "al-jawf", name: "الجوف", sortOrder: 13, geometryName: "Al Jawf Region" },
] as const;

export const naqshCraftSeeds = [
  {
    slug: "sadu",
    name: "السدو",
    cardDescription:
      "خيوط من الصوف والوبر تتحوّل بمهارة الأيدي إلى منسوجات تحمل نقوش البادية وقصصها",
    summary:
      "السدو حرفة نسيج تقليدية ارتبطت بحياة البادية في السعودية، تعتمد على تجهيز الألياف وغزلها ونسجها على النول. تتميّز منسوجاته بزخارف هندسية وألوان تعبّر عن البيئة والذوق المحلي، وقد استُخدمت في احتياجات المنزل وبيت الشعر وزينة الإبل والخيل.",
    image: "/images/sadu-weaving.jpg",
    imageAlt: "حرفية تنسج السدو على نول تقليدي",
    materials: ["صوف الأغنام", "شعر الماعز", "وبر الإبل", "أصباغ لتلوين الخيوط"],
    tools: ["النول", "المغزل", "الأوتاد الخشبية", "أدوات تمشيط الألياف وتجهيزها"],
    uses: ["المفروشات", "أغطية الوسائد", "منسوجات بيت الشعر", "زينة الإبل والخيل", "منتجات معاصرة مثل الحقائب"],
    steps: [
      "جمع الألياف وفرزها.",
      "تنظيف الألياف وغسلها وتجفيفها.",
      "غزلها وتحويلها إلى خيوط.",
      "صباغة الخيوط حسب التصميم.",
      "مد الخيوط على النول ونسجها لتكوين القطعة وزخارفها.",
    ],
    methodNote: "قد تختلف الطرق والتسميات بين المناطق والحرفيين.",
    isUnderDocumentation: false,
    references: [
      { title: "سعوديبيديا — ما السدو؟", url: "https://saudipedia.com/ما-السدو؟" },
      { title: "وكالة الأنباء السعودية — نساء منطقة الجوف يتوارثن حرفة السدو", url: "https://www.spa.gov.sa/w1902862" },
      { title: "وكالة الأنباء السعودية — السدو.. مهنة تراثية يدوية تمارسها نساء كبيرات في السن بالباحة", url: "https://www.spa.gov.sa/N2006278" },
      { title: "وكالة الأنباء السعودية — حياكة السدو تجذب زوار فعالية مكة تجمعنا", url: "https://www.spa.gov.sa/w1865911" },
      { title: "وكالة الأنباء السعودية — السدو.. تراث ينسج في شمال المملكة خيوط الأصالة والإبداع", url: "https://www.spa.gov.sa/en/N2349492" },
    ],
    regions: [
      { slug: "al-jawf", displayName: "الجوف" },
      { slug: "northern-borders", displayName: "الحدود الشمالية" },
      { slug: "al-bahah", displayName: "الباحة" },
    ],
  },
  {
    slug: "khous",
    name: "صناعة الخوص",
    cardDescription: "من أوراق النخيل تُجدل أدوات رافقت تفاصيل الحياة، من السلال إلى سُفر الطعام",
    summary:
      "صناعة الخوص حرفة يدوية تستفيد من أوراق النخيل في إنتاج أدوات رافقت الحياة المنزلية والزراعية. يقوم الحرفي بتجهيز الخوص وتليينه وتجديله وتشكيله، ليحوّله إلى منتجات تجمع المنفعة والجمال وتعكس ارتباط الإنسان ببيئته.",
    image: "/images/khous-weaving.jpg",
    imageAlt: "حرفية تجدّل الخوص وبجوارها سلال منسوجة",
    materials: ["خوص النخيل", "أصباغ لتلوين بعض المنتجات"],
    tools: ["المسلّة أو المخيط", "المخراز", "المقص", "وعاء لنقع الخوص"],
    uses: ["القفف والزنابيل", "سُفر الطعام", "الحصر", "المراوح اليدوية «المهفّة»", "أوعية جمع التمر وتقديمه"],
    steps: [
      "جمع الخوص وفرزه وتجهيزه.",
      "تجفيفه تحت الشمس.",
      "نقعه بالماء لتليينه وتسهيل تشكيله.",
      "تلوينه عند الحاجة بحسب التصميم.",
      "تجديله إلى شرائط تُسمّى «سفايف».",
      "تشكيل المنتج وضم أجزائه وخياطتها وتشطيب الحواف.",
    ],
    methodNote: "تختلف أساليب التشكيل بحسب المنتج والمنطقة.",
    isUnderDocumentation: false,
    references: [
      { title: "سعوديبيديا — ما صناعة الخوص؟", url: "https://saudipedia.com/ما-صناعة-الخوص؟" },
      {
        title: "موسوعة المملكة العربية السعودية — الحرف والمهن بالمنطقة الشرقية، قسم صناعة الخوص",
        url: "https://saudiency.kapl.org.sa/Loader.aspx?BookID=60&PID=30&TOCID=22&pageid=22",
      },
      {
        title: "المعهد الملكي للفنون التقليدية — كتيّب الخوص",
        url: "https://wrth.edu.sa/volumes/uploads/كتيب-الخوص-Palm-Weaving.pdf",
      },
    ],
    regions: [
      { slug: "eastern", displayName: "المنطقة الشرقية، ومنها الأحساء" },
      { slug: "madinah", displayName: "المدينة المنورة" },
      { slug: "qassim", displayName: "القصيم" },
      { slug: "najran", displayName: "نجران" },
      { slug: "asir", displayName: "عسير" },
    ],
  },
] as const;
