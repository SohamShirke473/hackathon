import { clerkMiddleware } from "@clerk/express";
import compression from "compression";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { serve } from "inngest/express";
import { corsOrigins, loadEnv } from "./config/env.ts";
import { logger } from "./config/logger.ts";
import { errorHandler } from "./common/middleware/errorHandler.ts";
import { notFound } from "./common/middleware/notFound.ts";
import { requestId } from "./common/middleware/requestId.ts";
import { functions, inngest } from "./inngest/index.ts";
import { healthRouter } from "./modules/health/health.routes.ts";
import { todoRouter } from "./modules/todos/todo.routes.ts";
import { roadmapRouter } from "./modules/roadmaps/roadmap.routes.ts";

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

  app.use("/api/inngest", serve({ client: inngest, functions }));

  app.get("/api/hello", async (_req, res, next) => {
    try {
      await inngest.send({
        name: "test/hello.world",
        data: {
          email: "testUser@example.com",
        },
      });
      res.json({ message: "Event sent!" });
    } catch (err) {
      next(err);
    }
  });

  // Clerk only for API routes — /health and /ready stay public (no auth, no 500s on boot)
  app.use("/api", clerkMiddleware());

  app.use(
    "/api",
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: "draft-8" })
  );

  app.use(healthRouter);
  app.use("/api/todos", todoRouter);
  app.use("/api/roadmaps", roadmapRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
