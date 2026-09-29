import type { Request } from "express";
import { loadEnv } from "../../config/env.ts";
import { sessionUserId } from "../../common/middleware/requireAuth.ts";
import { getDb } from "../../db/client.ts";
import { CivicError } from "../civic/domain.ts";
import { AdminService } from "./service.ts";
import { PostgresAdminStore } from "./store.ts";
import { computeAdminAnalytics, type AdminAnalytics } from "./analytics.ts";
import { PostgresAnalyticsStore, type AnalyticsStore } from "./analytics-store.ts";

// Hardcoded on purpose: no admin flag/env var. Adding an admin requires an
// engineer to edit this file and redeploy. Exported so tests can exercise
// the real allow-list instead of guessing at it.
export const ADMIN_USER_IDS = new Set([
  "user_3JnsvJTkYgx5lEKjNr1B970s6UW",
  "user_3Jrozs5MWWwqWWoqe3vZKJm8cvf",
  "user_3Jo4RdrlmAAanmNXOORzQxjLxsV",
  "user_3Ju9dhLo9EbQ5EhyHYIcYfIIX97",
]);

/** 401 for no/invalid Clerk session, 403 for a signed-in (or local-test) identity that isn't an admin. */
export function adminUserId(req: Request): string {
  const env = loadEnv();
  const userId =
    env.AUTH_MODE === "clerk"
      ? sessionUserId(req)
      : (() => {
          if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? ""))
            throw new CivicError(403, "LOCAL_ONLY", "API test mode accepts loopback requests only");
          return "local-api-test";
        })();
  if (!ADMIN_USER_IDS.has(userId))
    throw new CivicError(403, "FORBIDDEN", "This account does not have admin access");
  return userId;
}

let instance: AdminService | undefined;
export function adminService(): AdminService {
  if (!instance) instance = new AdminService(new PostgresAdminStore(getDb()));
  return instance;
}

let analyticsStoreInstance: AnalyticsStore | undefined;
function analyticsStore(): AnalyticsStore {
  if (!analyticsStoreInstance) analyticsStoreInstance = new PostgresAnalyticsStore(getDb());
  return analyticsStoreInstance;
}
export async function adminAnalytics(days = 30): Promise<AdminAnalytics> {
  return computeAdminAnalytics(await analyticsStore().listActivePlans(), days);
}
