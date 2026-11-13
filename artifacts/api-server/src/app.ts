import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import {
  naqshSessionMiddleware,
  sameOriginWriteGuard,
} from "./lib/naqsh-auth";
import { logger } from "./lib/logger";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: true, limit: "64kb" }));
app.use(cookieParser());
app.use("/api", sameOriginWriteGuard);
app.use("/api", naqshSessionMiddleware);
app.use("/api", router);

app.use(
  (
    error: unknown,
    _req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    logger.error({ err: error }, "Naqsh API request failed");
    res.status(500).json({ error: "حدث خطأ غير متوقع. بقيت معلومات البطاقة محفوظة؛ أعيدي المحاولة." });
  },
);

export default app;
