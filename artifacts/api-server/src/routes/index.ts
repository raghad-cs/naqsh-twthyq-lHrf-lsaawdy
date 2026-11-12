import { Router, type IRouter } from "express";
import healthRouter from "./health";
import naqshDraftsRouter from "./naqsh-drafts";

const router: IRouter = Router();

router.use(healthRouter);
router.use(naqshDraftsRouter);

export default router;
