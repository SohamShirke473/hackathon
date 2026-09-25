import { getAuth } from "@clerk/express";
import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../errors/ApiError.ts";

/** Minimal Clerk guard for APIs: 401 JSON (no redirects). */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const auth = getAuth(req);
  if (!auth.isAuthenticated) {
    next(ApiError.unauthorized());
    return;
  }
  next();
}
