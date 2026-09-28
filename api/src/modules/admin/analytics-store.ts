import { eq } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { civicPlanRuntime } from "../../db/schema.ts";
import type { RecordState } from "../civic/store.ts";

export interface AnalyticsStore {
  listActivePlans(): Promise<RecordState[]>;
}

/** Unit/API tests only. Never selected by runtime configuration. */
export class MemoryAnalyticsStore implements AnalyticsStore {
  constructor(private records: RecordState[]) {}
  async listActivePlans() {
    return structuredClone(this.records.filter((r) => !r.deleted));
  }
}

/** Reads the same aggregate JSON the civic module writes to `civic_plan_runtime`.
 * Fetch-all-and-aggregate-in-memory matches the note in civic/store.ts: this
 * storage is intentionally bounded to a hackathon workload. */
export class PostgresAnalyticsStore implements AnalyticsStore {
  constructor(private db: NeonHttpDatabase) {}
  async listActivePlans() {
    const rows = await this.db
      .select({ payload: civicPlanRuntime.payload })
      .from(civicPlanRuntime)
      .where(eq(civicPlanRuntime.deleted, false));
    return rows.map((r) => r.payload);
  }
}
