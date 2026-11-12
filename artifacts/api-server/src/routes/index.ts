import { Router, type IRouter } from "express";
import healthRouter from "./health";
import naqshAccountRouter from "./naqsh-account";
import naqshAdminRouter from "./naqsh-admin";
import naqshCatalogRouter from "./naqsh-catalog";
import naqshDraftsRouter from "./naqsh-drafts";

const router: IRouter = Router();

router.use(healthRouter);
router.use(naqshAccountRouter);
router.use(naqshCatalogRouter);
router.use(naqshDraftsRouter);
router.use(naqshAdminRouter);

export default router;
