import { randomBytes } from "node:crypto";
import { Buffer } from "node:buffer";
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
  requireNaqshAdmin,
  requireNaqshUser,
} from "../lib/naqsh-auth";
import {
  normalizedNaqshFields,
  toNaqshDraftResponse,
} from "../lib/naqsh-response";
import {
  AssistantResponseError,
  assistantFieldIsAnswered,
  questionKeys,
} from "../lib/naqsh-assistant";
import {
  AssistantDraftConflictError,
  runAssistantTurn,
} from "../lib/naqsh-assistant-turn";
import { AudioPreparationError, prepareNaqshAudio } from "../lib/naqsh-audio";
import { AssistantTurnCache, assistantFingerprint } from "../lib/naqsh-assistant-guard";
import {
  naqshProviderFailure,
  naqshProviderFailureMessage,
} from "../lib/naqsh-provider-error";

const router: IRouter = Router();
const UNKNOWN = "غير موثّق";
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MAX_AUDIO_SECONDS = 120;
const audioRequestsInFlight = new Set<string>();
const assistantRequestsInFlight = new Set<string>();
const assistantTurns = new AssistantTurnCache<Awaited<ReturnType<typeof runAssistantTurn>>>();

const assistantInputSchema = z
  .object({
    draftId: z.string().uuid(),
    currentQuestionKey: z.enum(questionKeys).nullable(),
    answer: z.string().max(4000),
    unknown: z.boolean(),
    consentToProcess: z.boolean(),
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

function safeAudioErrorMetadata(error: unknown) {
  if (!error || typeof error !== "object") return { errorType: "UnknownError" };
  const detail = error as { name?: unknown; status?: unknown; code?: unknown };
  const providerCode =
    typeof detail.code === "string" &&
    /^[A-Z0-9_-]{1,48}$/i.test(detail.code)
      ? detail.code
      : undefined;
  return {
    errorType: typeof detail.name === "string" ? detail.name : "UnknownError",
    providerStatus:
      typeof detail.status === "number" && detail.status >= 400 && detail.status <= 599
        ? detail.status
        : undefined,
    providerCode,
  };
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
  if (!req.naqshGuestSession?.id) {
    res.status(401).json({ error: "تعذّر استعادة جلسة هذا المتصفح. أعد تحميل الصفحة." });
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
  if (!req.naqshGuestSession?.id) {
    res.status(401).json({ error: "تعذّر استعادة جلسة هذا المتصفح. أعد تحميل الصفحة." });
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
    const requestFingerprint = assistantFingerprint({ ...parsed.data, originalText: draft.originalText });
    const cached = assistantTurns.get(lockKey, requestFingerprint, current);
    if (cached) {
      res.json(cached);
      return;
    }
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
    const regions = await db
      .select({ slug: naqshRegionsTable.slug, name: naqshRegionsTable.name })
      .from(naqshRegionsTable)
      .orderBy(asc(naqshRegionsTable.sortOrder));
    const { openai } = await import("@workspace/integrations-openai-ai-server");
    const result = await runAssistantTurn({
        originalText: draft.originalText,
        answer: parsed.data.answer,
        firstQuestion,
        currentFields: current,
        regions,
    }, {
      complete: (request) => openai.chat.completions.create({
        model: "gpt-5-nano",
        reasoning_effort: "minimal",
        max_completion_tokens: 1600,
        ...request,
      }),
      saveFields: async (fields) => {
        const [saved] = await db
          .update(naqshDraftsTable)
          .set({ fields: naqshDraftFieldsSchema.parse(fields), updatedAt: new Date() })
          .where(
            and(
              eq(naqshDraftsTable.id, draft.id),
              eq(naqshDraftsTable.ownerUserId, userId),
              inArray(naqshDraftsTable.status, ["draft", "needs_changes"]),
            ),
          )
          .returning();
        return saved ? normalizedNaqshFields(saved.fields) : null;
      },
      onDiagnostic: (event) => req.log.info(event, "Naqsh assistant turn"),
    });
    assistantTurns.set(lockKey, requestFingerprint, result.fields, result);
    res.json(result);
  } catch (error) {
    if (error instanceof AssistantDraftConflictError) {
      res.status(409).json({ error: "تغيّرت حالة بطاقة التوثيق. أعيدي فتحها قبل المتابعة." });
      return;
    }
    if (error instanceof AssistantResponseError) {
      req.log.warn({ reason: error.reason, issuePaths: error.issuePaths }, "Naqsh assistant response rejected");
      res.status(502).json({ error: error.reason === "no_extracted_fields"
        ? "لم يستخلص المساعد معلومات جديدة قابلة للإضافة من النص. بقيت القصة والحقول محفوظة؛ يمكنك استكمال البطاقة يدويًا."
        : "لم يصل رد صالح. بقيت معلومات البطاقة كما هي." });
      return;
    }
    const providerFailure = naqshProviderFailure(error);
    req.log.warn({
      stage: "provider_request",
      providerStatus: providerFailure.status,
      providerCode: providerFailure.code,
      providerType: providerFailure.type,
      retryAfterSeconds: providerFailure.retryAfterSeconds,
    }, "Naqsh assistant request failed");
    if (providerFailure.status === 429) {
      if (providerFailure.retryAfterSeconds) {
        res.setHeader("Retry-After", String(providerFailure.retryAfterSeconds));
      }
      res.status(429).json({ error: naqshProviderFailureMessage(providerFailure, "المساعد") });
      return;
    }
    if (providerFailure.status) {
      res.status(502).json({ error: naqshProviderFailureMessage(providerFailure, "المساعد") });
      return;
    }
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

  let stage = "file_validation";
  let uploadMetadata:
    | { fileSizeBytes: number; mimeType: string; detectedFormat?: string; durationSeconds?: number }
    | undefined;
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
        req.log.warn({
          stage,
          fileSizeBytes: file.size,
          mimeType: file.mimetype.toLowerCase(),
          result: "unsupported_magic_bytes",
        }, "Naqsh transcription upload rejected");
        res.status(400).json({ error: "تعذّر التعرّف على صيغة الصوت." });
        return;
      }
      uploadMetadata = {
        fileSizeBytes: file.size,
        mimeType: file.mimetype.toLowerCase(),
        detectedFormat: format,
      };
      stage = "local_audio_preparation";
      let prepared: Awaited<ReturnType<typeof prepareNaqshAudio>>;
      try {
        prepared = await prepareNaqshAudio(file.buffer, format, MAX_AUDIO_SECONDS);
      } catch (error) {
        req.log.warn({
          stage,
          ...uploadMetadata,
          ...safeAudioErrorMetadata(error),
          ...(error instanceof AudioPreparationError ? error.diagnostics : {}),
        }, "Naqsh transcription stopped before provider");
        const unavailable = error instanceof AudioPreparationError
          && ["not_found", "permission_denied"].includes(error.diagnostics?.processorFailure ?? "");
        res.status(unavailable ? 503 : 422).json({ error: unavailable
          ? "أداة معالجة الصوت غير متاحة على الخادم حاليًا. بقي تسجيلك محفوظًا؛ لا حاجة لإعادة تسجيله."
          : "تعذّر تجهيز التسجيل والتحقق من مدته على الخادم. بقي تسجيلك محفوظًا ولم يُرسل إلى خدمة التحويل." });
        return;
      }
      const durationSeconds = prepared.durationSeconds;
      uploadMetadata.durationSeconds = Math.round(durationSeconds * 10) / 10;
      if (durationSeconds > MAX_AUDIO_SECONDS) {
        req.log.warn({
          stage,
          ...uploadMetadata,
          result: "duration_limit_exceeded",
        }, "Naqsh transcription upload rejected");
        res.status(422).json({ error: "مدة التسجيل تتجاوز دقيقتين. قصّري الملف قبل المحاولة." });
        return;
      }

      if (req.body.consentToTranscribe !== "true") {
        res.status(400).json({ error: "يلزم موافقتك قبل إرسال التسجيل للتحويل." });
        return;
      }

      const { speechToText } = await import(
        "@workspace/integrations-openai-ai-server/audio"
      );
      const providerAudio = prepared.buffer;
      const providerFormat = prepared.format;

      stage = "provider_request";
      req.log.info({
        stage,
        ...uploadMetadata,
        providerFormat,
        providerAudioSizeBytes: providerAudio.length,
        model: "gpt-4o-mini-transcribe",
      }, "Naqsh transcription request prepared");
      const text = (await speechToText(providerAudio, providerFormat)).trim();
      stage = "provider_response";
      req.log.info({
        stage,
        ...uploadMetadata,
        providerFormat,
        transcriptCharacters: text.length,
      }, "Naqsh transcription response received");
      if (!text) {
        req.log.warn({
          stage,
          ...uploadMetadata,
          providerFormat,
          result: "empty_transcript",
        }, "Naqsh transcription returned no text");
        res.status(422).json({ error: "لم يظهر نص واضح في الملف. يمكنك إعادة التسجيل أو الكتابة." });
        return;
      }
      res.json({ text: text.slice(0, 12000) });
    } catch (error) {
      const providerFailure = stage === "provider_request"
        ? naqshProviderFailure(error)
        : { status: undefined, code: undefined, type: undefined, retryAfterSeconds: undefined };
      req.log.warn({
        stage,
        ...uploadMetadata,
        ...safeAudioErrorMetadata(error),
        providerStatus: providerFailure.status,
        providerCode: providerFailure.code,
        providerType: providerFailure.type,
        retryAfterSeconds: providerFailure.retryAfterSeconds,
      }, "Naqsh transcription failed");
      if (providerFailure.status === 429) {
        if (providerFailure.retryAfterSeconds) {
          res.setHeader("Retry-After", String(providerFailure.retryAfterSeconds));
        }
        res.status(429).json({
          error: naqshProviderFailureMessage(providerFailure, "تحويل الصوت"),
        });
        return;
      }
      if (providerFailure.status) {
        res.status(502).json({
          error: naqshProviderFailureMessage(providerFailure, "تحويل الصوت"),
        });
        return;
      }
      res.status(502).json({ error: "تعذّر تحويل الصوت الآن. بقي التسجيل في جهازك." });
    } finally {
      audioRequestsInFlight.delete(lockKey);
    }
  });
});

export default router;
