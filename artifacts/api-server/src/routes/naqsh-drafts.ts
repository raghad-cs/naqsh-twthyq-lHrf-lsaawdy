import { randomBytes } from "node:crypto";
import { Buffer } from "node:buffer";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter } from "express";
import multer from "multer";
import { z } from "zod/v4";
import {
  db,
  naqshCraftRegionsTable,
  naqshCraftsTable,
  naqshDraftFieldsSchema,
  naqshDraftInputSchema,
  naqshDraftsTable,
  naqshRegionsTable,
  naqshSubmitInputSchema,
} from "@workspace/db";
import {
  allowDraftCreate,
  allowDraftSubmit,
  allowNaqshAssistant,
  allowNaqshTranscription,
  requireNaqshAdmin,
  requireNaqshUser,
} from "../lib/naqsh-auth";
import {
  normalizedNaqshFields,
  toNaqshDraftResponse,
} from "../lib/naqsh-response";

const router: IRouter = Router();
const UNKNOWN = "غير موثّق";
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MAX_AUDIO_SECONDS = 120;
const execFileAsync = promisify(execFile);
const audioRequestsInFlight = new Set<string>();
const assistantRequestsInFlight = new Set<string>();

const questionKeys = [
  "craftName",
  "adminRegionSlug",
  "locality",
  "knowledgeHolderName",
  "tools",
  "materials",
  "steps",
  "uses",
  "story",
  "storytellerName",
] as const;

const questionLabels: Record<(typeof questionKeys)[number], string> = {
  craftName: "اسم الحرفة",
  adminRegionSlug: "المنطقة",
  locality: "المدينة أو القرية",
  knowledgeHolderName: "صاحب المعرفة",
  tools: "الأدوات",
  materials: "الخامات",
  steps: "خطوات العمل",
  uses: "الاستخدامات",
  story: "القصة",
  storytellerName: "اسم الراوي",
};

const questionPrompts: Record<(typeof questionKeys)[number], string> = {
  craftName: "ما اسم الحرفة التي تعرفها؟",
  adminRegionSlug: "في أي منطقة إدارية عرفت هذه الحرفة؟",
  locality: "هل تتذكر اسم مدينة أو قرية ارتبطت بهذه الحرفة؟",
  knowledgeHolderName: "ممن تعلمت هذه الحرفة، إن كنت تتذكر؟",
  tools: "ما الأدوات التي تتذكر استخدامها؟",
  materials: "ما الخامات التي كانت تدخل في العمل؟",
  steps: "كيف كانت تتم الحرفة خطوةً خطوة؟",
  uses: "فيما كانت تُستخدم المنتجات؟",
  story: "هل ترتبط الحرفة بذكرى أو حكاية تود حفظها؟",
  storytellerName: "ما الاسم الذي توافق على ظهوره بوصفك الراوي؟",
};

const assistantInputSchema = z
  .object({
    draftId: z.string().uuid(),
    currentQuestionKey: z.enum(questionKeys).nullable(),
    answer: z.string().max(4000),
    unknown: z.boolean(),
    consentToProcess: z.boolean(),
  })
  .strict();

const assistantOutputSchema = z
  .object({
    fields: naqshDraftFieldsSchema.partial(),
    questionKey: z.enum(questionKeys).nullable(),
    question: z.string().max(300).nullable(),
    finished: z.boolean(),
  })
  .strict();

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1, fields: 1 },
  fileFilter: (_req, file, callback) => {
    const supportedMime = [
      "audio/webm",
      "audio/mp4",
      "audio/m4a",
      "audio/x-m4a",
      "audio/mpeg",
      "audio/mp3",
      "audio/wav",
      "audio/x-wav",
      "audio/ogg",
      "application/ogg",
    ].includes(file.mimetype.toLowerCase());
    if (!supportedMime) {
      callback(new Error("UNSUPPORTED_AUDIO_TYPE"));
      return;
    }
    callback(null, true);
  },
});

function serviceStatus(
  enabledFlag: string | undefined,
): { enabled: boolean; status: "approval_required" | "configuration_missing" | "ready"; message: string } {
  if (enabledFlag !== "true") {
    return {
      enabled: false,
      status: "approval_required",
      message: "الخدمة غير مفعّلة. لا يُرسل أي نص أو صوت إلى مزوّد خارجي.",
    };
  }

  if (
    !process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ||
    !process.env.AI_INTEGRATIONS_OPENAI_API_KEY
  ) {
    return {
      enabled: false,
      status: "configuration_missing",
      message: "لم تُكتمل إعدادات الخدمة على الخادم.",
    };
  }

  return {
    enabled: true,
    status: "ready",
    message: "الخدمة جاهزة. سيظهر النص للمراجعة قبل اعتماده.",
  };
}

function isStoredField(value: string) {
  return value.trim().length > 0 && value.trim() !== UNKNOWN;
}

function hasUserValue(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function assistantFieldIsAnswered(
  fields: ReturnType<typeof normalizedNaqshFields>,
  key: (typeof questionKeys)[number],
) {
  if (key === "adminRegionSlug") {
    return Boolean(fields.adminRegionSlug) || fields.region.trim() === UNKNOWN;
  }
  return hasUserValue(fields[key]);
}

function referenceCode() {
  const day = new Date().toISOString().slice(2, 10).replaceAll("-", "");
  return `NQ-${day}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function detectAudioFormat(buffer: Buffer): "wav" | "mp3" | "webm" | "mp4" | "m4a" | "ogg" | null {
  if (buffer.length < 12) return null;
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "wav";
  }
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") return "ogg";
  if (buffer.subarray(0, 4).toString("ascii") === "ID3") return "mp3";
  if (
    buffer[0] === 0xff &&
    (buffer[1] === 0xfb || buffer[1] === 0xfa || buffer[1] === 0xf3)
  ) {
    return "mp3";
  }
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "webm";
  }
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") return "mp4";
  return null;
}

async function readAudioDurationSeconds(
  buffer: Buffer,
  format: "wav" | "mp3" | "webm" | "mp4" | "m4a" | "ogg",
) {
  const directory = await mkdtemp(join(tmpdir(), "naqsh-audio-"));
  const extension = format === "mp4" ? "m4a" : format;
  const filePath = join(directory, `upload.${extension}`);
  try {
    await writeFile(filePath, buffer, { mode: 0o600 });
    const { stdout } = await execFileAsync(
      process.env.FFPROBE_PATH || "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { timeout: 10_000, maxBuffer: 1024 },
    );
    const duration = Number(stdout.trim());
    if (!Number.isFinite(duration) || duration < 0) {
      throw new Error("AUDIO_DURATION_UNAVAILABLE");
    }
    return duration;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function ownedDraft(userId: string, id: string) {
  const [draft] = await db
    .select()
    .from(naqshDraftsTable)
    .where(
      and(
        eq(naqshDraftsTable.id, id),
        eq(naqshDraftsTable.ownerUserId, userId),
      ),
    )
    .limit(1);
  return draft;
}

router.post("/naqsh/drafts", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;
  const guestSessionId = req.naqshGuestSession?.id;
  if (!guestSessionId) {
    res.status(401).json({ error: "تعذّر استعادة جلسة هذا المتصفح. أعد تحميل الصفحة." });
    return;
  }
  if (!allowDraftCreate(guestSessionId)) {
    res.status(429).json({ error: "وصلت إلى حد بدء التوثيق لهذا المتصفح. انتظر قليلًا ثم أعد المحاولة." });
    return;
  }

  const parsed = naqshDraftInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "تعذّر حفظ بطاقة التوثيق. راجعي النص والحقول." });
    return;
  }

  const [draft] = await db
    .insert(naqshDraftsTable)
    .values({
      ownerUserId: userId,
      originalText: parsed.data.originalText,
      fields: parsed.data.fields,
      status: "draft",
    })
    .returning();

  res.status(201).json(toNaqshDraftResponse(draft));
});

router.get("/naqsh/drafts", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;

  const drafts = await db
    .select()
    .from(naqshDraftsTable)
    .where(eq(naqshDraftsTable.ownerUserId, userId))
    .orderBy(desc(naqshDraftsTable.updatedAt));
  res.json(drafts.map(toNaqshDraftResponse));
});

router.get("/naqsh/drafts/:id", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;

  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "معرّف بطاقة التوثيق غير صالح." });
    return;
  }

  const draft = await ownedDraft(userId, id.data);
  if (!draft) {
    res.status(404).json({ error: "لم نعثر على بطاقة التوثيق." });
    return;
  }
  res.json(toNaqshDraftResponse(draft));
});

router.patch("/naqsh/drafts/:id", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;

  const id = z.string().uuid().safeParse(req.params.id);
  const body = naqshDraftInputSchema.safeParse(req.body);
  if (!id.success || !body.success) {
    res.status(400).json({ error: "تعذّر حفظ بطاقة التوثيق. راجعي النص والحقول." });
    return;
  }

  const [draft] = await db
    .update(naqshDraftsTable)
    .set({
      originalText: body.data.originalText,
      fields: body.data.fields,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(naqshDraftsTable.id, id.data),
        eq(naqshDraftsTable.ownerUserId, userId),
        inArray(naqshDraftsTable.status, ["draft", "needs_changes"]),
      ),
    )
    .returning();

  if (!draft) {
    res.status(404).json({ error: "بطاقة التوثيق غير متاحة للتعديل." });
    return;
  }

  res.json(toNaqshDraftResponse(draft));
});

router.post("/naqsh/drafts/:id/submit", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;
  const guestSessionId = req.naqshGuestSession?.id;
  if (!guestSessionId) {
    res.status(401).json({ error: "تعذّر استعادة جلسة هذا المتصفح. أعد تحميل الصفحة." });
    return;
  }
  if (!allowDraftSubmit(guestSessionId)) {
    res.status(429).json({ error: "وصلت إلى حد الإرسال لهذا المتصفح. انتظر قليلًا ثم أعد المحاولة." });
    return;
  }

  const id = z.string().uuid().safeParse(req.params.id);
  const consent = naqshSubmitInputSchema.safeParse(req.body);
  if (!id.success || !consent.success) {
    res.status(400).json({ error: "تعذّر إرسال المشاركة. راجعي البيانات والموافقات." });
    return;
  }
  if (!consent.data.consentToPublish) {
    res.status(400).json({ error: "يلزم الموافقة على النشر بعد الاعتماد لإرسال المشاركة." });
    return;
  }

  const draft = await ownedDraft(userId, id.data);
  if (!draft || !["draft", "needs_changes"].includes(draft.status)) {
    res.status(404).json({ error: "بطاقة التوثيق غير متاحة للإرسال." });
    return;
  }

  const fields = normalizedNaqshFields(draft.fields);
  const missing: string[] = [];
  if (!isStoredField(fields.story)) missing.push("القصة");
  if (missing.length > 0) {
    res.status(400).json({
      error: `أكملي هذه المعلومات قبل الإرسال: ${missing.join("، ")}.`,
    });
    return;
  }

  if (fields.adminRegionSlug) {
    const [region] = await db
      .select({ slug: naqshRegionsTable.slug })
      .from(naqshRegionsTable)
      .where(eq(naqshRegionsTable.slug, fields.adminRegionSlug))
      .limit(1);
    if (!region) {
      res.status(400).json({ error: "اختاري منطقة إدارية صحيحة قبل الإرسال." });
      return;
    }
  }

  const code = draft.referenceCode ?? referenceCode();
  const [submitted] = await db
    .update(naqshDraftsTable)
    .set({
      fields,
      status: "pending",
      statusNote: null,
      referenceCode: code,
      consentToPublish: true,
      consentToAttribution: consent.data.consentToAttribution,
      submittedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(naqshDraftsTable.id, id.data),
        eq(naqshDraftsTable.ownerUserId, userId),
        inArray(naqshDraftsTable.status, ["draft", "needs_changes"]),
      ),
    )
    .returning();

  if (!submitted) {
    res.status(409).json({ error: "تغيّرت حالة المشاركة. حدّثي الصفحة ثم أعيدي المحاولة." });
    return;
  }
  res.json(toNaqshDraftResponse(submitted));
});

router.get("/naqsh/assistant/status", (_req, res) => {
  res.json(serviceStatus(process.env.NAQSH_ASSISTANT_ENABLED));
});

router.get("/naqsh/transcription/status", (_req, res) => {
  res.json(serviceStatus(process.env.NAQSH_TRANSCRIPTION_ENABLED));
});

router.post("/naqsh/assistant/next-question", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;

  if (!serviceStatus(process.env.NAQSH_ASSISTANT_ENABLED).enabled) {
    res.status(503).json({ error: "المساعد الذكي غير مفعّل. يمكنك متابعة الأسئلة اليدوية." });
    return;
  }

  const parsed = assistantInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "تعذّر فهم الإجابة. راجعيها ثم أعيدي المحاولة." });
    return;
  }
  if (!parsed.data.consentToProcess) {
    res.status(400).json({ error: "يلزم موافقتك قبل إرسال النص إلى المساعد." });
    return;
  }

  const lockKey = `${userId}:${parsed.data.draftId}`;
  if (assistantRequestsInFlight.has(lockKey)) {
    res.status(409).json({ error: "ما زال السؤال السابق قيد المعالجة." });
    return;
  }
  assistantRequestsInFlight.add(lockKey);

  try {
    const draft = await ownedDraft(userId, parsed.data.draftId);
    if (!draft || !["draft", "needs_changes"].includes(draft.status)) {
      res.status(404).json({ error: "بطاقة التوثيق غير متاحة للإرشاد." });
      return;
    }

    const current = normalizedNaqshFields(draft.fields);
    if (parsed.data.currentQuestionKey) {
      const key = parsed.data.currentQuestionKey;
      if (!parsed.data.unknown && !parsed.data.answer.trim()) {
        res.status(400).json({ error: "اكتبي إجابتك أو اختاري «لا أعرف»." });
        return;
      }
      if (key === "adminRegionSlug") {
        if (parsed.data.unknown) {
          current.adminRegionSlug = null;
          current.region = UNKNOWN;
        } else {
          const answer = parsed.data.answer.trim().slice(0, 120);
          const regionRows = await db
            .select({
              slug: naqshRegionsTable.slug,
              name: naqshRegionsTable.name,
            })
            .from(naqshRegionsTable);
          const exactRegion = regionRows.find(
            (region) =>
              region.name.toLocaleLowerCase("ar-SA") ===
              answer.toLocaleLowerCase("ar-SA"),
          );
          current.adminRegionSlug = exactRegion?.slug ?? null;
          current.region = exactRegion?.name ?? answer;
        }
      } else {
        current[key] = parsed.data.unknown
          ? UNKNOWN
          : parsed.data.answer.trim().slice(0, 4000);
      }
    }

    const [savedCurrent] = await db
      .update(naqshDraftsTable)
      .set({ fields: current, updatedAt: new Date() })
      .where(
        and(
          eq(naqshDraftsTable.id, draft.id),
          eq(naqshDraftsTable.ownerUserId, userId),
          inArray(naqshDraftsTable.status, ["draft", "needs_changes"]),
        ),
      )
      .returning();
    if (!savedCurrent) {
      res.status(409).json({ error: "تغيّرت حالة بطاقة التوثيق. أعيدي فتحها قبل المتابعة." });
      return;
    }

    const missing = questionKeys.filter(
      (key) => !assistantFieldIsAnswered(current, key),
    );
    if (missing.length === 0) {
      res.json({
        fields: normalizedNaqshFields(savedCurrent.fields),
        questionKey: null,
        question: null,
        finished: true,
      });
      return;
    }

    const firstQuestion = parsed.data.currentQuestionKey === null;
    const sourceForModel = firstQuestion
      ? draft.originalText.slice(0, 12000)
      : parsed.data.answer.trim().slice(0, 4000);
    const allowedKeys = questionKeys.filter(
      (key) => !assistantFieldIsAnswered(current, key),
    );

    if (!allowNaqshAssistant(userId)) {
      res.status(429).json({
        error: "وصلت إلى الحد المؤقت لطلبات المساعد. يمكنك متابعة التوثيق يدويًا والمحاولة لاحقًا.",
      });
      return;
    }

    const { openai } = await import("@workspace/integrations-openai-ai-server");
    const completion = await openai.chat.completions.create({
      model: "gpt-5-nano",
      reasoning_effort: "minimal",
      max_completion_tokens: 1600,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "أنت مساعد توثيق للحرف السعودية. استخدم العربية البسيطة. استخرج فقط ما قاله المشارك صراحةً في النص أو الإجابة الجديدة. لا تستخدم معرفتك العامة ولا معلومات المكتبة. لا تختلق أسماء أو مناطق أو أدوات أو خطوات أو ذكريات. لا تصحح المصطلحات المحلية؛ إذا غمض مصطلح فاسأل عنه. لا تغيّر أي قيمة موجودة. أعد تحت fields الحقول الفارغة التي استخرجتها من كلام المشارك فقط، واحذف بقية الحقول من هذا الكائن. لا تُعد النص الأصلي ولا تُلخّصه. اختر سؤال متابعة واحدًا فقط عن حقل ما زال ناقصًا بعد الاستخلاص من الحقول المسموح بها، أو أعد null إن انتهت. السؤال قصير وغير مكرر. أخرج JSON فقط بالمفاتيح fields وquestionKey وquestion وfinished.",
        },
        {
          role: "user",
          content: JSON.stringify({
            originalStory: firstQuestion ? sourceForModel : "",
            answer: firstQuestion ? "" : sourceForModel,
            currentFields: current,
            allowedQuestionKeys: allowedKeys.map((key) => ({
              key,
              label: questionLabels[key],
              samplePrompt: questionPrompts[key],
            })),
            regionSlugs: (await db
              .select({ slug: naqshRegionsTable.slug, name: naqshRegionsTable.name })
              .from(naqshRegionsTable)
              .orderBy(asc(naqshRegionsTable.sortOrder))),
          }),
        },
      ],
    });

    const content = completion.choices[0]?.message.content;
    if (!content) {
      console.warn("Naqsh assistant response rejected", {
        reason: "empty_content",
        finishReason: completion.choices[0]?.finish_reason,
        completionTokens: completion.usage?.completion_tokens,
      });
      res.status(502).json({ error: "لم يصل رد صالح. بقيت معلومات البطاقة كما هي." });
      return;
    }

    const output = assistantOutputSchema.safeParse(JSON.parse(content));
    if (!output.success) {
      console.warn("Naqsh assistant response rejected", {
        reason: "invalid_fields",
        finishReason: completion.choices[0]?.finish_reason,
        issuePaths: output.error.issues.map((issue) => issue.path.join(".")),
      });
      res.status(502).json({ error: "لم يصل رد صالح. بقيت معلومات البطاقة كما هي." });
      return;
    }

    const merged = { ...current };
    for (const key of questionKeys) {
      const existingValue = current[key];
      const suggestedValue = output.data.fields[key];
      if (!hasUserValue(existingValue) && hasUserValue(suggestedValue)) {
        merged[key] = suggestedValue as never;
      }
    }
    if (merged.adminRegionSlug) {
      const [validRegion] = await db
        .select({ slug: naqshRegionsTable.slug })
        .from(naqshRegionsTable)
        .where(eq(naqshRegionsTable.slug, merged.adminRegionSlug))
        .limit(1);
      if (!validRegion) merged.adminRegionSlug = null;
    }

    const [saved] = await db
      .update(naqshDraftsTable)
      .set({ fields: merged, updatedAt: new Date() })
      .where(
        and(
          eq(naqshDraftsTable.id, draft.id),
          eq(naqshDraftsTable.ownerUserId, userId),
          inArray(naqshDraftsTable.status, ["draft", "needs_changes"]),
        ),
      )
      .returning();

    if (!saved) {
      res.status(409).json({ error: "تغيّرت حالة بطاقة التوثيق. أعيدي فتحها قبل المتابعة." });
      return;
    }

    const remainingMissing = questionKeys.filter(
      (key) => !assistantFieldIsAnswered(merged, key),
    );
    const modelQuestionKey = output.data.questionKey;
    const useModelQuestion =
      modelQuestionKey !== null && remainingMissing.includes(modelQuestionKey);
    const nextQuestionKey = useModelQuestion
      ? modelQuestionKey
      : remainingMissing[0] ?? null;
    res.json({
      fields: normalizedNaqshFields(saved.fields),
      questionKey: nextQuestionKey,
      question: nextQuestionKey
        ? (useModelQuestion && output.data.question) || questionPrompts[nextQuestionKey]
        : null,
      finished: nextQuestionKey === null,
    });
  } catch {
    res.status(502).json({ error: "تعذّر الاتصال بخدمة المساعد. لم تتغير القصة الأصلية." });
  } finally {
    assistantRequestsInFlight.delete(lockKey);
  }
});

router.post("/naqsh/transcription", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;

  if (!serviceStatus(process.env.NAQSH_TRANSCRIPTION_ENABLED).enabled) {
    res.status(503).json({ error: "تحويل الصوت إلى نص غير مفعّل. لم يُرسل التسجيل لأي خدمة." });
    return;
  }

  const lockKey = userId;
  if (audioRequestsInFlight.has(lockKey)) {
    res.status(409).json({ error: "ما زال الملف السابق قيد المعالجة." });
    return;
  }
  audioRequestsInFlight.add(lockKey);

  multerUpload.single("audio")(req, res, async (error: unknown) => {
    if (error) {
      audioRequestsInFlight.delete(lockKey);
      const isTooLarge =
        error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
      res.status(isTooLarge ? 413 : 400).json({
        error: isTooLarge
          ? "حجم الملف أكبر من ٢٥ ميغابايت."
          : "الملف غير مدعوم. استخدمي WAV أو MP3 أو WebM أو MP4 أو OGG.",
      });
      return;
    }

    try {
      const file = req.file;
      if (!file || file.size === 0) {
        res.status(400).json({ error: "الملف الصوتي فارغ. اختاري تسجيلًا آخر." });
        return;
      }
      if (file.size > MAX_AUDIO_BYTES) {
        res.status(413).json({ error: "حجم الملف أكبر من ٢٥ ميغابايت." });
        return;
      }

      const format = detectAudioFormat(file.buffer);
      if (!format) {
        res.status(400).json({ error: "تعذّر التعرّف على صيغة الصوت." });
        return;
      }
      let durationSeconds: number;
      try {
        durationSeconds = await readAudioDurationSeconds(file.buffer, format);
      } catch {
        res.status(422).json({ error: "تعذّر التحقق من مدة الملف. استخدمي تسجيلًا آخر أو تابعي بالكتابة." });
        return;
      }
      if (durationSeconds > MAX_AUDIO_SECONDS) {
        res.status(422).json({ error: "مدة التسجيل تتجاوز دقيقتين. قصّري الملف قبل المحاولة." });
        return;
      }

      if (req.body.consentToTranscribe !== "true") {
        res.status(400).json({ error: "يلزم موافقتك قبل إرسال التسجيل للتحويل." });
        return;
      }

      if (!allowNaqshTranscription(userId)) {
        res.status(429).json({
          error: "وصلت إلى الحد المؤقت لطلبات تحويل الصوت. بقي التسجيل محفوظًا؛ يمكنك المحاولة لاحقًا أو متابعة الكتابة.",
        });
        return;
      }

      const { speechToText } = await import(
        "@workspace/integrations-openai-ai-server/audio"
      );
      const text = (await speechToText(file.buffer, format)).trim();
      if (!text) {
        res.status(422).json({ error: "لم يظهر نص واضح في الملف. يمكنك إعادة التسجيل أو الكتابة." });
        return;
      }
      res.json({ text: text.slice(0, 12000) });
    } catch {
      res.status(502).json({ error: "تعذّر تحويل الصوت الآن. بقي التسجيل في جهازك." });
    } finally {
      audioRequestsInFlight.delete(lockKey);
    }
  });
});

export default router;
