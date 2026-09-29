import { clerkMiddleware } from "@clerk/express";
import compression from "compression";
import cors from "cors";
import express, { type Request } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { serve } from "inngest/express";
import { clerkAuthorizedParties, corsOrigins, loadEnv } from "./config/env.ts";
import { requireAuth, sessionUserId } from "./common/middleware/requireAuth.ts";
import { logger } from "./config/logger.ts";
import { errorHandler } from "./common/middleware/errorHandler.ts";
import { notFound } from "./common/middleware/notFound.ts";
import { requestId } from "./common/middleware/requestId.ts";
import { functions, inngest } from "./inngest/index.ts";
import { createHealthRouter } from "./modules/health/health.routes.ts";
import { civicRouter } from "./modules/civic/routes.ts";
import { civicService } from "./modules/civic/runtime.ts";
import { CivicError } from "./modules/civic/domain.ts";
import type { CivicService } from "./modules/civic/service.ts";
import { adminRouter } from "./modules/admin/routes.ts";
import { adminAnalytics, adminService, adminUserId } from "./modules/admin/runtime.ts";
import type { AdminService } from "./modules/admin/service.ts";
import type { AdminAnalytics } from "./modules/admin/analytics.ts";

export function createApp(
  options: {
    service?: CivicService;
    owner?: (req: Request) => string;
    adminService?: AdminService;
    adminOwner?: (req: Request) => string;
    adminAnalytics?: (days: number) => Promise<AdminAnalytics>;
  } = {},
) {
  const env = loadEnv();
  if (
    (options.service || options.owner || options.adminService || options.adminOwner || options.adminAnalytics) &&
    env.NODE_ENV !== "test"
  )
    throw new Error("Injected service/identity is test-only");
  const app = express();
  app.set("trust proxy", env.AUTH_MODE === "local-test" ? false : 1);

  app.use(requestId);
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins(),
      credentials: true,
      exposedHeaders: ["X-Request-Id", "Location", "Retry-After", "RateLimit", "RateLimit-Policy"],
    }),
  );
  app.use(
    compression({
      filter: (req, res) => (req.path.endsWith("/events") ? false : compression.filter(req, res)),
    }),
  );
  app.use(pinoHttp({ logger }));

  // Inngest replays the full step-memoization state on every callback (extracted source
  // markdown, message history, the large Graph tool schema, ...), which easily exceeds a
  // normal API request size. It needs its own, much larger body limit, mounted before the
  // general-purpose parser below so Inngest requests never hit the smaller one.
  app.use("/api/inngest", express.json({ limit: "20mb" }), serve({ client: inngest, functions }));

  app.use(express.json({ limit: "100kb" }));

  // Inngest uses its own signature verification; health/readiness stay public.
  if (env.AUTH_MODE === "clerk") {
    app.use(
      "/api",
      clerkMiddleware({
        publishableKey: env.CLERK_PUBLISHABLE_KEY,
        secretKey: env.CLERK_SECRET_KEY,
        jwtKey: env.CLERK_JWT_KEY,
        authorizedParties: clerkAuthorizedParties(),
      }),
    );
    app.use("/api/hello", requireAuth);
  }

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

  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 100,
      standardHeaders: "draft-8",
      handler: (_req, res) =>
        res
          .status(429)
          .json({ code: "RATE_LIMITED", message: "Too many requests. Retry after the indicated interval." }),
    }),
  );

  app.use(createHealthRouter(() => (options.service ?? civicService()).store.ready()));

  const resolveOwner =
    options.owner ??
    ((req: Request) => {
      if (env.AUTH_MODE === "clerk") return sessionUserId(req);
      if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? ""))
        throw new CivicError(403, "LOCAL_ONLY", "API test mode accepts loopback requests only");
      return "local-api-test";
    });
  app.use(
    "/api/plans",
    civicRouter(() => options.service ?? civicService(), resolveOwner),
  );
  app.use(
    "/api/admin",
    adminRouter(
      () => options.adminService ?? adminService(),
      options.adminOwner ?? adminUserId,
      options.adminAnalytics ?? adminAnalytics,
    ),
  );

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
