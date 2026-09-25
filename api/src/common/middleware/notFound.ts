import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../errors/ApiError.ts";

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.path}`));
}
