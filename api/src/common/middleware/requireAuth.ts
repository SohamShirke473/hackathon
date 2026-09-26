import { getAuth } from "@clerk/express";
import type { NextFunction, Request, Response } from "express";
import { CivicError } from "../../modules/civic/domain.ts";

/** Resolve ownership only from a verified, active Clerk user session. */
export function sessionUserId(req: Request): string {
  const auth = getAuth(req, { acceptsToken: "session_token", treatPendingAsSignedOut: true });
  if (!auth.isAuthenticated || !auth.userId)
    throw new CivicError(401, "UNAUTHORIZED", "A signed-in Clerk session is required");
  return auth.userId;
}

/** Minimal Clerk guard for APIs: 401 JSON (no redirects). */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    sessionUserId(req);
    next();
  } catch (error) {
    next(error);
  }
}
