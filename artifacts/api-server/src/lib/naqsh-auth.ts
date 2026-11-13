import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import {
  db,
  naqshAdminLoginAttemptsTable,
  naqshAdminSessionsTable,
  naqshGuestSessionsTable,
} from "@workspace/db";

const GUEST_COOKIE = "naqsh_guest";
const ADMIN_COOKIE = "naqsh_admin";
const COOKIE_PATH = "/api/naqsh";
const GUEST_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;
const ADMIN_CODE_MIN_LENGTH = 24;
const ADMIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_MAX_ATTEMPTS = 5;
const DRAFT_CREATE_WINDOW_MS = 60 * 60 * 1000;
const DRAFT_CREATE_MAX = 10;
const NAQSH_ASSISTANT_WINDOW_MS = 60 * 60 * 1000;
const NAQSH_ASSISTANT_MAX = 3;
const NAQSH_ASSISTANT_GLOBAL_MAX = 3;
const NAQSH_TRANSCRIPTION_WINDOW_MS = 60 * 60 * 1000;
const NAQSH_TRANSCRIPTION_MAX = 1;
const NAQSH_TRANSCRIPTION_GLOBAL_MAX = 1;
const SUBMIT_WINDOW_MS = 15 * 60 * 1000;
const SUBMIT_MAX = 3;

type GuestSession = { id: string };
type AdminSession = { id: string };

declare global {
  namespace Express {
    interface Request {
      naqshGuestSession?: GuestSession;
      naqshAdminSession?: AdminSession;
    }
  }
}

type AttemptWindow = { count: number; expiresAt: number };
const actionAttempts = new Map<string, AttemptWindow>();
let lastExpiredSessionCleanup = 0;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function requestAddressHash(req: Request) {
  const address = req.ip || req.socket.remoteAddress || "unknown";
  return createHash("sha256").update(address).digest("hex");
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: COOKIE_PATH,
    maxAge,
  };
}

function clearCookie(res: Response, name: string) {
  res.clearCookie(name, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: COOKIE_PATH,
  });
}

function isGuestRoute(path: string) {
  return (
    path === "/naqsh/me" ||
    path === "/naqsh/drafts" ||
    path.startsWith("/naqsh/drafts/") ||
    path === "/naqsh/assistant/next-question" ||
    path === "/naqsh/transcription"
  );
}

async function cleanExpiredSessionsIfDue() {
  const nowMs = Date.now();
  if (nowMs - lastExpiredSessionCleanup < 60 * 60 * 1000) return;
  lastExpiredSessionCleanup = nowMs;
  const now = new Date(nowMs);
  await Promise.all([
    db.delete(naqshGuestSessionsTable).where(lt(naqshGuestSessionsTable.expiresAt, now)),
    db.delete(naqshAdminSessionsTable).where(lt(naqshAdminSessionsTable.expiresAt, now)),
    db.delete(naqshAdminLoginAttemptsTable).where(
      lt(naqshAdminLoginAttemptsTable.updatedAt, new Date(nowMs - 24 * 60 * 60 * 1000)),
    ),
  ]);
}

async function loadOrCreateGuestSession(req: Request, res: Response) {
  const token = req.cookies?.[GUEST_COOKIE];
  const now = new Date();
  if (typeof token === "string" && token.length >= 32) {
    const tokenHash = hashToken(token);
    const [session] = await db
      .select({ id: naqshGuestSessionsTable.id })
      .from(naqshGuestSessionsTable)
      .where(
        and(
          eq(naqshGuestSessionsTable.tokenHash, tokenHash),
          gt(naqshGuestSessionsTable.expiresAt, now),
        ),
      )
      .limit(1);
    if (session) {
      const expiresAt = new Date(Date.now() + GUEST_SESSION_MS);
      await db
        .update(naqshGuestSessionsTable)
        .set({ expiresAt, lastSeenAt: now })
        .where(eq(naqshGuestSessionsTable.id, session.id));
      res.cookie(GUEST_COOKIE, token, cookieOptions(GUEST_SESSION_MS));
      return { id: session.id };
    }
  }

  if (token) clearCookie(res, GUEST_COOKIE);
  await cleanExpiredSessionsIfDue();
  const newToken = randomBytes(32).toString("base64url");
  const [session] = await db
    .insert(naqshGuestSessionsTable)
    .values({
      tokenHash: hashToken(newToken),
      expiresAt: new Date(Date.now() + GUEST_SESSION_MS),
    })
    .returning({ id: naqshGuestSessionsTable.id });
  res.cookie(GUEST_COOKIE, newToken, cookieOptions(GUEST_SESSION_MS));
  return { id: session.id };
}

async function loadAdminSession(req: Request, res: Response) {
  const token = req.cookies?.[ADMIN_COOKIE];
  if (typeof token !== "string" || token.length < 32) return;
  const [session] = await db
    .select({ id: naqshAdminSessionsTable.id })
    .from(naqshAdminSessionsTable)
    .where(
      and(
        eq(naqshAdminSessionsTable.tokenHash, hashToken(token)),
        gt(naqshAdminSessionsTable.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (session) {
    req.naqshAdminSession = { id: session.id };
    return;
  }
  clearCookie(res, ADMIN_COOKIE);
}

export async function naqshSessionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const guestRoute = isGuestRoute(req.path);
  const adminRoute = req.path.startsWith("/naqsh/admin") || req.path === "/naqsh/me";
  if (guestRoute || adminRoute) {
    res.setHeader("Cache-Control", "private, no-store");
  }

  try {
    if (guestRoute) req.naqshGuestSession = await loadOrCreateGuestSession(req, res);
    if (adminRoute) await loadAdminSession(req, res);
    next();
  } catch (error) {
    next(error);
  }
}

export function sameOriginWriteGuard(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method.toUpperCase())) {
    next();
    return;
  }

  const origin = req.get("origin");
  const host =
    req.get("x-forwarded-host")?.split(",")[0].trim() || req.get("host");
  const forwardedProtocol = req.get("x-forwarded-proto")?.split(",")[0].trim();
  const protocol = forwardedProtocol || req.protocol;
  try {
    const parsedOrigin = origin ? new URL(origin) : null;
    if (
      !parsedOrigin ||
      !host ||
      parsedOrigin.host.toLowerCase() !== host.toLowerCase() ||
      parsedOrigin.protocol !== `${protocol}:`
    ) {
      res.status(403).json({ error: "رُفض الطلب لأنه لا يأتي من موقع نَقش." });
      return;
    }
  } catch {
    res.status(403).json({ error: "تعذّر التحقق من مصدر الطلب." });
    return;
  }
  next();
}

export function isAdminCodeConfigured() {
  return (process.env.NAQSH_ADMIN_CODE?.length ?? 0) >= ADMIN_CODE_MIN_LENGTH;
}

export function verifyAdminCode(candidate: string) {
  const configured = process.env.NAQSH_ADMIN_CODE;
  if (!configured || configured.length < ADMIN_CODE_MIN_LENGTH) return false;
  const expectedHash = createHash("sha256").update(configured).digest();
  const candidateHash = createHash("sha256").update(candidate).digest();
  return timingSafeEqual(expectedHash, candidateHash);
}

export async function createNaqshAdminSession(res: Response) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_MS);
  const [session] = await db
    .insert(naqshAdminSessionsTable)
    .values({ tokenHash: hashToken(token), expiresAt })
    .returning({ id: naqshAdminSessionsTable.id });
  res.cookie(ADMIN_COOKIE, token, cookieOptions(ADMIN_SESSION_MS));
  return session.id;
}

export async function revokeNaqshAdminSession(req: Request, res: Response) {
  if (req.naqshAdminSession) {
    await db
      .delete(naqshAdminSessionsTable)
      .where(eq(naqshAdminSessionsTable.id, req.naqshAdminSession.id));
  }
  clearCookie(res, ADMIN_COOKIE);
}

export async function checkAdminLoginLimit(req: Request) {
  const key = requestAddressHash(req);
  const now = new Date();
  const [state] = await db
    .select({
      failedAttempts: naqshAdminLoginAttemptsTable.failedAttempts,
      windowStartedAt: naqshAdminLoginAttemptsTable.windowStartedAt,
      blockedUntil: naqshAdminLoginAttemptsTable.blockedUntil,
    })
    .from(naqshAdminLoginAttemptsTable)
    .where(eq(naqshAdminLoginAttemptsTable.ipHash, key))
    .limit(1);
  if (!state) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (state.blockedUntil && state.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((state.blockedUntil.getTime() - now.getTime()) / 1000),
    };
  }
  if (state.windowStartedAt.getTime() + ADMIN_ATTEMPT_WINDOW_MS <= now.getTime()) {
    await db
      .delete(naqshAdminLoginAttemptsTable)
      .where(
        and(
          eq(naqshAdminLoginAttemptsTable.ipHash, key),
          lt(
            naqshAdminLoginAttemptsTable.windowStartedAt,
            new Date(now.getTime() - ADMIN_ATTEMPT_WINDOW_MS),
          ),
        ),
      );
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function recordAdminLoginFailure(req: Request) {
  const key = requestAddressHash(req);
  const now = new Date();
  const cutoff = new Date(now.getTime() - ADMIN_ATTEMPT_WINDOW_MS);
  const blockedUntil = new Date(now.getTime() + ADMIN_ATTEMPT_WINDOW_MS);
  await db
    .insert(naqshAdminLoginAttemptsTable)
    .values({ ipHash: key, windowStartedAt: now, failedAttempts: 1 })
    .onConflictDoUpdate({
      target: naqshAdminLoginAttemptsTable.ipHash,
      set: {
        failedAttempts: sql`CASE WHEN ${naqshAdminLoginAttemptsTable.windowStartedAt} <= ${cutoff} THEN 1 ELSE ${naqshAdminLoginAttemptsTable.failedAttempts} + 1 END`,
        windowStartedAt: sql`CASE WHEN ${naqshAdminLoginAttemptsTable.windowStartedAt} <= ${cutoff} THEN ${now} ELSE ${naqshAdminLoginAttemptsTable.windowStartedAt} END`,
        blockedUntil: sql`CASE WHEN ${naqshAdminLoginAttemptsTable.windowStartedAt} <= ${cutoff} THEN NULL WHEN ${naqshAdminLoginAttemptsTable.failedAttempts} + 1 >= ${ADMIN_MAX_ATTEMPTS} THEN ${blockedUntil} ELSE ${naqshAdminLoginAttemptsTable.blockedUntil} END`,
        updatedAt: now,
      },
    });
}

export async function clearAdminLoginFailures(req: Request) {
  await db
    .delete(naqshAdminLoginAttemptsTable)
    .where(eq(naqshAdminLoginAttemptsTable.ipHash, requestAddressHash(req)));
}

function consumeActionLimit(
  key: string,
  max: number,
  windowMs: number,
) {
  const now = Date.now();
  if (actionAttempts.size > 1000) {
    for (const [storedKey, state] of actionAttempts) {
      if (state.expiresAt <= now) actionAttempts.delete(storedKey);
    }
  }
  const existing = actionAttempts.get(key);
  if (!existing || existing.expiresAt <= now) {
    actionAttempts.set(key, { count: 1, expiresAt: now + windowMs });
    return true;
  }
  if (existing.count >= max) return false;
  existing.count += 1;
  return true;
}

export function allowDraftCreate(sessionId: string) {
  return consumeActionLimit(`draft-create:${sessionId}`, DRAFT_CREATE_MAX, DRAFT_CREATE_WINDOW_MS);
}

export function allowDraftSubmit(sessionId: string) {
  return consumeActionLimit(`draft-submit:${sessionId}`, SUBMIT_MAX, SUBMIT_WINDOW_MS);
}

export function allowNaqshAssistant(sessionId: string) {
  const sessionAllowed = consumeActionLimit(
    `naqsh-assistant:${sessionId}`,
    NAQSH_ASSISTANT_MAX,
    NAQSH_ASSISTANT_WINDOW_MS,
  );
  return sessionAllowed && consumeActionLimit(
    "naqsh-assistant:global",
    NAQSH_ASSISTANT_GLOBAL_MAX,
    NAQSH_ASSISTANT_WINDOW_MS,
  );
}

export function allowNaqshTranscription(sessionId: string) {
  const sessionAllowed = consumeActionLimit(
    `naqsh-transcription:${sessionId}`,
    NAQSH_TRANSCRIPTION_MAX,
    NAQSH_TRANSCRIPTION_WINDOW_MS,
  );
  return sessionAllowed && consumeActionLimit(
    "naqsh-transcription:global",
    NAQSH_TRANSCRIPTION_GLOBAL_MAX,
    NAQSH_TRANSCRIPTION_WINDOW_MS,
  );
}

export function requireNaqshUser(req: Request, res: Response): string | null {
  const session = req.naqshGuestSession;
  if (session) return `guest:${session.id}`;
  res.status(401).json({ error: "تعذّر استعادة جلسة هذا المتصفح. أعد تحميل الصفحة." });
  return null;
}

export function requireNaqshAdmin(
  req: Request,
  res: Response,
): string | null {
  if (!isAdminCodeConfigured()) {
    res.status(503).json({ error: "رمز إدارة الفريق غير مهيأ؛ بقيت لوحة المراجعة مقفلة." });
    return null;
  }
  if (req.naqshAdminSession) return `admin:${req.naqshAdminSession.id}`;
  res.status(401).json({ error: "يلزم دخول فريق المراجعة." });
  return null;
}
