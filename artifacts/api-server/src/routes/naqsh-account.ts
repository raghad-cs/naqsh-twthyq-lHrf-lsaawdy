import { Router, type IRouter } from "express";
import { isFirstAdminSetupRequired, getNaqshRole, requireNaqshUser } from "../lib/naqsh-auth";

const router: IRouter = Router();

router.get("/naqsh/me", async (req, res): Promise<void> => {
  const userId = requireNaqshUser(req, res);
  if (!userId) return;

  const role = await getNaqshRole(userId);
  res.json({
    userId,
    role,
    adminSetupRequired: await isFirstAdminSetupRequired(),
  });
});

export default router;
