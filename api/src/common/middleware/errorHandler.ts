import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { loadEnv } from "../../config/env.ts";
import { logger } from "../../config/logger.ts";
import { ApiError } from "../errors/ApiError.ts";
import { CivicError } from "../../modules/civic/domain.ts";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof z.ZodError) {
    res
      .status(400)
      .json({
        message: "Validation failed",
        code: "VALIDATION_ERROR",
        details: { fields: err.issues.map((x) => ({ path: x.path.join("."), message: x.message })) },
      });
    return;
  }
  if (err instanceof CivicError) {
    res
      .status(err.status)
      .json({ message: err.message, code: err.code, ...(err.details ? { details: err.details } : {}) });
    return;
  }
  if ((err as { type?: string })?.type === "entity.too.large") {
    res.status(413).json({ message: "Request body exceeds the limit", code: "PAYLOAD_TOO_LARGE" });
    return;
  }
  if ((err as { type?: string })?.type === "entity.parse.failed") {
    res.status(400).json({ message: "Invalid JSON", code: "VALIDATION_ERROR" });
    return;
  }
  if (err instanceof ApiError) {
    res
      .status(err.statusCode)
      .json({ message: err.message, ...(err.details ? { details: err.details } : {}) });
    return;
  }
  logger.error(
    { errorName: err instanceof Error ? err.name : "UnknownError", path: req.path },
    "Unhandled error",
  );
  const isProd = loadEnv().NODE_ENV === "production";
  const message = isProd ? "Internal Server Error" : "An unexpected error occurred";
  res.status(500).json({ message });
}
