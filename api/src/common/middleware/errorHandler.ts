import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { loadEnv } from "../../config/env.ts";
import { logger } from "../../config/logger.ts";
import { ApiError } from "../errors/ApiError.ts";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof z.ZodError) {
    res.status(400).json({ message: "Validation failed", issues: err.issues });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({ message: err.message, ...(err.details ? { details: err.details } : {}) });
    return;
  }
  logger.error({ err, path: req.path }, "Unhandled error");
  const isProd = loadEnv().NODE_ENV === "production";
  const message = isProd ? "Internal Server Error" : (err as Error)?.message ?? "Internal Server Error";
  res.status(500).json({ message });
}
