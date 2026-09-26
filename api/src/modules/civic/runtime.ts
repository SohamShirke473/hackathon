import { loadEnv } from "../../config/env.ts";
import { CivicError } from "./domain.ts";
import { CivicService } from "./service.ts";
import { PostgresStore } from "./store.ts";
let instance: CivicService | undefined;
export function civicService() {
  if (!instance) {
    const env = loadEnv();
    if (!env.DATABASE_URL) throw new CivicError(503, "DATABASE_NOT_CONFIGURED", "DATABASE_URL is required");
    instance = new CivicService(new PostgresStore(env.DATABASE_URL), env.RESEARCH_TIMEOUT_MS);
  }
  return instance;
}
