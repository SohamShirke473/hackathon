import { Router } from "express";
import { asyncHandler } from "../../common/utils/asyncHandler.ts";

export function createHealthRouter(ready: () => Promise<void>) {
  const healthRouter = Router();

  healthRouter.get("/health", (_req, res) => {
    res.json({ status: "ok", uptime: process.uptime() });
  });

  healthRouter.get(
    "/ready",
    asyncHandler(async (_req, res) => {
      await ready();
      res.json({ status: "ready" });
    }),
  );
  return healthRouter;
}
