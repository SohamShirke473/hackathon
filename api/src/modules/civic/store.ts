import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { setTimeout as delay } from "node:timers/promises";
import type {
  Plan,
  Run,
  RunEvent,
  UIMessage,
  Explanation,
  ChatInput,
  PlanIntake,
  ResearchBrief,
} from "./contracts.ts";
import type { ExtractedSource } from "./graph.ts";
import { CivicError } from "./domain.ts";
import type { ResearchState } from "./research-types.ts";

/** Retry only transient transport failures on reads, never ambiguous database writes. */
export async function retryRead<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      const transient = error instanceof TypeError && /fetch failed|network|terminated/i.test(error.message);
      if (!transient || attempt >= 2) throw error;
      await delay(150 * (attempt + 1));
    }
  }
}

export type Operation = { hash: string; result: unknown };
export type RunRecord = {
  run: Run;
  input: ChatInput | null;
  evidenceId: string | null;
  events: RunEvent[];
  dispatched: boolean;
  sources: ExtractedSource[];
  budget: { searches: number; extractions: number };
  deadline: string;
  // Optional so jobs accepted before intake existed can still finish.
  researchBrief?: ResearchBrief;
  intakeSnapshot?: PlanIntake;
  intakeCallReserved?: boolean;
  research?: ResearchState;
};
export type RecordState = {
  owner: string;
  version: number;
  deleted: boolean;
  createKey: string;
  createHash: string;
  createResult: Plan;
  plan: Plan;
  runs: Record<string, RunRecord>;
  messages: UIMessage[];
  operations: Record<string, Operation>;
  explanations: Record<string, Explanation>;
  snapshots: Record<string, Plan["graphJson"]>;
  sourcesByRevision: Record<string, ExtractedSource[]>;
};
export interface Store {
  read(id: string): Promise<RecordState | null>;
  create(state: RecordState): Promise<boolean>;
  byCreate(owner: string, key: string): Promise<RecordState | null>;
  compareSwap(state: RecordState, version: number): Promise<boolean>;
  list(owner: string): Promise<Plan[]>;
  pending(): Promise<Array<{ planId: string; runId: string }>>;
  ready(): Promise<void>;
}

/** Unit/API tests only. Never selected by runtime configuration. */
export class MemoryStore implements Store {
  private records = new Map<string, RecordState>();
  async read(id: string) {
    return structuredClone(this.records.get(id) ?? null);
  }
  async byCreate(owner: string, key: string) {
    return structuredClone(
      [...this.records.values()].find((r) => r.owner === owner && r.createKey === key) ?? null,
    );
  }
  async create(state: RecordState) {
    if (await this.byCreate(state.owner, state.createKey)) return false;
    this.records.set(state.plan.id, structuredClone(state));
    return true;
  }
  async compareSwap(state: RecordState, version: number) {
    if (this.records.get(state.plan.id)?.version !== version) return false;
    state.version = version + 1;
    this.records.set(state.plan.id, structuredClone(state));
    return true;
  }
  async list(owner: string) {
    return structuredClone([...this.records.values()].filter((r) => r.owner === owner && !r.deleted).map(r => r.plan));
  }
  async pending() {
    return [...this.records.values()]
      .filter((r) => !r.deleted)
      .flatMap((r) =>
        Object.values(r.runs)
          .filter((x) => !x.dispatched && x.run.status === "queued")
          .map((x) => ({ planId: r.plan.id, runId: x.run.id })),
      );
  }
  async ready() {}
}

/** One compare-and-swap SQL statement commits graph, progress, messages and event log together.
 * Aggregate storage is intentionally bounded to a hackathon workload. Normalize runs/events
 * before supporting high-volume histories; never replace this CAS with read-then-write SQL. */
export class PostgresStore implements Store {
  private sql: NeonQueryFunction<false, false>;
  constructor(url: string) {
    this.sql = neon(url);
  }
  async ready() {
    await this.sql`select 1 from civic_plan_runtime limit 1`;
  }
  async read(id: string) {
    const rows = await this.sql`select payload from civic_plan_runtime where id=${id}`;
    return (rows[0]?.payload as RecordState | undefined) ?? null;
  }
  async byCreate(owner: string, key: string) {
    const rows = await this
      .sql`select payload from civic_plan_runtime where owner_id=${owner} and create_key=${key}`;
    return (rows[0]?.payload as RecordState | undefined) ?? null;
  }
  async create(state: RecordState) {
    try {
      await this.sql.transaction([
        this
          .sql`insert into plans(id,clerk_user_id,title,graph_json,revision,created_at,updated_at) values(${state.plan.id},${state.owner},${state.plan.title},${JSON.stringify(state.plan.graphJson)}::jsonb,1,${state.plan.createdAt},${state.plan.updatedAt})`,
        this
          .sql`insert into civic_plan_runtime(id,owner_id,create_key,version,deleted,payload) values(${state.plan.id},${state.owner},${state.createKey},0,false,${JSON.stringify(state)}::jsonb)`,
      ]);
      return true;
    } catch (error) {
      if ((error as { code?: string }).code === "23505") return false;
      throw error;
    }
  }
  async compareSwap(state: RecordState, version: number) {
    state.version = version + 1;
    if (JSON.stringify(state).length > 8_000_000)
      throw new CivicError(413, "PLAN_HISTORY_LIMIT", "Plan history is full. Create a new plan.");
    const rows = await this.sql`with changed as (
      update civic_plan_runtime set payload=${JSON.stringify(state)}::jsonb,version=${state.version},deleted=${state.deleted}
      where id=${state.plan.id} and version=${version} returning id
    ), synced as (
      update plans set title=${state.plan.title},graph_json=${JSON.stringify(state.plan.graphJson)}::jsonb,revision=${state.plan.revision},updated_at=${state.plan.updatedAt}
      where id in (select id from changed) returning id
    ) select id from synced`;
    return rows.length === 1;
  }
  async list(owner: string) {
    const rows = await retryRead(() => this
      .sql`select payload->'plan' as plan from civic_plan_runtime where owner_id=${owner} and deleted=false order by (payload->'plan'->>'updatedAt') desc,id desc`);
    return rows.map((r) => r.plan as Plan);
  }
  async pending() {
    const rows = await this
      .sql`select id, entry.key as run_id from civic_plan_runtime cross join lateral jsonb_each(payload->'runs') entry where deleted=false and entry.value->>'dispatched'='false' and entry.value->'run'->>'status'='queued' limit 50`;
    return rows.map((r) => ({ planId: String(r.id), runId: String(r.run_id) }));
  }
}
