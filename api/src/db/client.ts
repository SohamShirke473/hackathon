import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { loadEnv } from "../config/env.ts";

let client: NeonHttpDatabase | undefined;

/**
 * Shared Drizzle client (Neon Postgres over HTTP via
 * @neondatabase/serverless). HTTP is stateless, so there is no pool to
 * manage — getDb() lazily builds a singleton, closeDb() is a no-op kept
 * for API symmetry with the server shutdown hook.
 */
export function getDb(): NeonHttpDatabase {
  if (!client) {
    const env = loadEnv();
    if (!env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
    const sql = neon(env.DATABASE_URL);
    client = drizzle({ client: sql });
  }
  return client;
}

export async function closeDb(): Promise<void> {
  client = undefined;
}
