import { Router } from "express";
import { sql } from "drizzle-orm";
import { getDb } from "../../db/client.ts";
import { asyncHandler } from "../../common/utils/asyncHandler.ts";

export const healthRouter = Router();

healthRouter.get("/health", (_req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

healthRouter.get(
  "/ready",
  asyncHandler(async (_req, res) => {
    await getDb().execute(sql`select 1`);
    res.json({ status: "ready" });
  })
);
