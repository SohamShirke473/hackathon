import { clerkMiddleware } from "@clerk/express";
import compression from "compression";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { corsOrigins, loadEnv } from "./config/env.ts";
import { logger } from "./config/logger.ts";
import { errorHandler } from "./common/middleware/errorHandler.ts";
import { notFound } from "./common/middleware/notFound.ts";
import { requestId } from "./common/middleware/requestId.ts";
import { healthRouter } from "./modules/health/health.routes.ts";
import { todoRouter } from "./modules/todos/todo.routes.ts";

export function createApp() {
  loadEnv();
  const app = express();
  app.set("trust proxy", 1);

  app.use(requestId);
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins(),
      credentials: true,
    })
  );
  app.use(compression());
  app.use(express.json({ limit: "100kb" }));
  app.use(pinoHttp({ logger }));

  // Clerk only for API routes — /health and /ready stay public (no auth, no 500s on boot)
  app.use("/api", clerkMiddleware());

  app.use(
    "/api",
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: "draft-8" })
  );

  app.use(healthRouter);
  app.use("/api/todos", todoRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
