import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import {
  checkAdminLoginLimit,
  clearAdminLoginFailures,
  createNaqshAdminSession,
  isAdminCodeConfigured,
  recordAdminLoginFailure,
  requireNaqshUser,
  revokeNaqshAdminSession,
  verifyAdminCode,
} from "../lib/naqsh-auth";

const router: IRouter = Router();

router.get("/naqsh/me", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;

  res.json({
    sessionId: userId,
    role: req.naqshAdminSession ? "admin" : "guest",
    adminSetupRequired: !isAdminCodeConfigured(),
  });
});

router.get("/naqsh/admin/status", (req, res): void => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    configured: isAdminCodeConfigured(),
    authenticated: Boolean(req.naqshAdminSession),
  });
});

router.post("/naqsh/admin/login", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (!isAdminCodeConfigured()) {
    res.status(503).json({ error: "رمز إدارة الفريق غير مهيأ؛ بقيت لوحة المراجعة مقفلة." });
    return;
  }

  const limit = await checkAdminLoginLimit(req);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    res.status(429).json({ error: "تجاوزت محاولات الدخول المسموحة. انتظر ثم أعد المحاولة." });
    return;
  }

  const parsed = z.object({ code: z.string().min(1).max(512) }).strict().safeParse(req.body);
  if (!parsed.success || !verifyAdminCode(parsed.data.code)) {
    await recordAdminLoginFailure(req);
    res.status(401).json({ error: "رمز الإدارة غير صحيح." });
    return;
  }

  await clearAdminLoginFailures(req);
  await createNaqshAdminSession(res);
  res.json({ authenticated: true });
});

router.post("/naqsh/admin/logout", async (req, res): Promise<void> => {
  await revokeNaqshAdminSession(req, res);
  res.setHeader("Cache-Control", "no-store");
  res.json({ authenticated: false });
});

export default router;
