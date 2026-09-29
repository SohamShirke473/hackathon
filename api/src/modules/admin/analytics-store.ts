import { eq, sql } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { civicPlanRuntime } from "../../db/schema.ts";
import type { RecordState } from "../civic/store.ts";
import type { AnalyticsRecord } from "./analytics.ts";

export interface AnalyticsStore {
  listActivePlans(): Promise<AnalyticsRecord[]>;
}

/** Unit/API tests only. Never selected by runtime configuration. */
export class MemoryAnalyticsStore implements AnalyticsStore {
  constructor(private records: RecordState[]) {}
  async listActivePlans() {
    return structuredClone(this.records.filter((r) => !r.deleted));
  }
}

/** Project analytics fields in PostgreSQL: never transfer prompts, message text,
 * scraped pages, embeddings, or tool-event histories to the analytics process.
 * Counts are computed over this small projection for the hackathon workload. */
export class PostgresAnalyticsStore implements AnalyticsStore {
  constructor(private db: NeonHttpDatabase) {}
  async listActivePlans() {
    const rows = await this.db
      .select({ payload: sql<AnalyticsRecord>`jsonb_build_object(
        'deleted', false,
        'plan', jsonb_build_object(
          'createdAt', payload->'plan'->'createdAt', 'originalQuery', payload->'plan'->'originalQuery',
          'title', payload->'plan'->'title', 'state', payload->'plan'->'state',
          'intake', case when payload->'plan'->'intake'->>'status' is null then null else jsonb_build_object('status', payload->'plan'->'intake'->'status') end,
          'graphJson', jsonb_build_object('evaluation', jsonb_build_object('progress', payload->'plan'->'graphJson'->'evaluation'->'progress'),
            'evidence', coalesce((select jsonb_agg(jsonb_build_object('id', e->'id', 'sourceUrl', e->'sourceUrl')) from jsonb_array_elements(coalesce(payload->'plan'->'graphJson'->'evidence', '[]'::jsonb)) e), '[]'::jsonb))
        ),
        'runs', coalesce((select jsonb_object_agg(r.key, jsonb_build_object('run', jsonb_build_object(
          'id', r.value->'run'->'id', 'intent', r.value->'run'->'intent', 'status', r.value->'run'->'status',
          'outcome', r.value->'run'->'outcome', 'createdAt', r.value->'run'->'createdAt', 'finishedAt', r.value->'run'->'finishedAt',
          'baseRevision', r.value->'run'->'baseRevision', 'committedRevision', r.value->'run'->'committedRevision'
        ))) from jsonb_each(payload->'runs') r), '{}'::jsonb),
        'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m->'id', 'role', m->'role', 'metadata', m->'metadata')) from jsonb_array_elements(coalesce(payload->'messages', '[]'::jsonb)) m where m->>'role'='assistant'), '[]'::jsonb),
        'snapshots', coalesce((select jsonb_object_agg(s.key, jsonb_build_object('evidence',
          coalesce((select jsonb_agg(jsonb_build_object('id', e->'id', 'sourceUrl', e->'sourceUrl')) from jsonb_array_elements(coalesce(s.value->'evidence', '[]'::jsonb)) e), '[]'::jsonb)
        )) from jsonb_each(coalesce(payload->'snapshots', '{}'::jsonb)) s), '{}'::jsonb)
      )` })
      .from(civicPlanRuntime)
      .where(eq(civicPlanRuntime.deleted, false));
    return rows.map((r) => r.payload);
  }
}
