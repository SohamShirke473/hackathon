import { setTimeout as delay } from "node:timers/promises";
import type { Env } from "../../config/env.ts";
import { CivicError, fingerprint } from "./domain.ts";
import type { CivicService } from "./service.ts";
import type { RunRecord } from "./store.ts";
import { researchProgress, type ResearchOperation, type ResearchState } from "./research-types.ts";

/** A persisted reservation is never silently retried after an ambiguous provider failure. */
export class ResearchLedger {
  private pending = new Map<string, Promise<unknown>>();
  constructor(
    readonly service: CivicService, readonly planId: string, readonly runId: string, readonly env: Env,
  ) {}
  async update<T>(fn: (state: ResearchState, job: RunRecord) => T): Promise<T> {
    const record = await this.service.workerRecord(this.planId, this.runId);
    return this.service.change(record.owner, this.planId, current => {
      const job = current.runs[this.runId];
      if (current.plan.activeRunId !== this.runId || !["running", "queued"].includes(job.run.status))
        throw new CivicError(409, "RUN_INACTIVE", "Research was stopped");
      if (!job.research) throw new Error("Research ledger is not initialized");
      const result = fn(job.research, job);
      job.run.progress.research = researchProgress(job.research);
      return result;
    });
  }
  async init() {
    const record = await this.service.workerRecord(this.planId, this.runId);
    await this.service.change(record.owner, this.planId, current => {
      const job = current.runs[this.runId];
      if (current.plan.activeRunId !== this.runId || !["running", "queued"].includes(job.run.status))
        throw new CivicError(409, "RUN_INACTIVE", "Research was stopped");
      // Chat follow-ups get a much shorter deadline: they only reach live research
      // when saved evidence was insufficient, and should fail fast rather than run
      // as long as a full roadmap generation.
      const deadlineMs = job.run.intent === "ask" ? this.env.RESEARCH_ASK_DEADLINE_MS : this.env.RESEARCH_DEADLINE_MS;
      job.research ??= {
        startedAt: Date.now(), deadline: Date.now() + deadlineMs,
        limits: { searches: this.env.RESEARCH_MAX_SEARCHES, previews: this.env.RESEARCH_MAX_SEARCHES,
          extractions: this.env.RESEARCH_MAX_EXTRACT_URLS, modelCalls: this.env.RESEARCH_MAX_MODEL_CALLS,
          firecrawlCredits: this.env.FIRECRAWL_MAX_CREDITS_PER_RUN },
        tasks: [], reports: [], operations: {}, firecrawlPaused: false,
        firecrawlCreditsReported: 0, notice: null,
      };
      job.run.progress.research = researchProgress(job.research);
    });
  }
  async state() {
    return (await this.service.workerRecord(this.planId, this.runId)).runs[this.runId].research!;
  }
  async finalise() {
    return this.update((state, job) => {
      const finaliseMs = job.run.intent === "ask" ? this.env.RESEARCH_ASK_FINALISE_MS : this.env.RESEARCH_FINALISE_MS;
      state.finalDeadline ??= Date.now() + finaliseMs;
      if (Date.now() >= state.deadline) state.notice = "Research time limit reached; using the evidence collected so far.";
      return state.finalDeadline;
    });
  }
  async pauseFirecrawl(message: string) {
    await this.update(state => { state.firecrawlPaused = true; state.notice = message; });
  }
  async reserveFirecrawl(url: string) {
    return this.update(state => {
      const key = `firecrawl:${fingerprint(url)}`;
      const used = Object.values(state.operations).filter(op => op.kind === "firecrawl")
        .reduce((sum, op) => sum + op.reserved, 0);
      if (Date.now() >= state.deadline || state.firecrawlPaused || state.operations[key] || used >= state.limits.firecrawlCredits) {
        if (used >= state.limits.firecrawlCredits) {
          state.firecrawlPaused = true;
          state.notice = "Firecrawl credit limit reached; continuing with saved and Exa evidence.";
        }
        return false;
      }
      state.operations[key] = { kind: "firecrawl", status: "running", reserved: 1 };
      return true;
    });
  }
  async settleFirecrawl(url: string, credits: number | null) {
    await this.update(state => {
      const op = state.operations[`firecrawl:${fingerprint(url)}`];
      if (!op || op.status === "done") return;
      op.status = "done";
      if (credits !== null) {
        state.firecrawlCreditsReported += credits;
        op.reserved = Math.max(op.reserved, credits);
      }
      if (credits === null || credits > 1) {
        state.firecrawlPaused = true;
        state.notice = "Firecrawl paused because credit usage is missing or higher than reserved. Existing evidence is still usable.";
      }
    });
  }
  async operation<T>(key: string, kind: ResearchOperation["kind"], run: (signal: AbortSignal) => Promise<T>, final = false): Promise<T> {
    const shared = this.pending.get(key);
    if (shared) return shared as Promise<T>;
    const work = this.perform(key, kind, run, final);
    this.pending.set(key, work);
    try { return await work; } finally { this.pending.delete(key); }
  }
  private async perform<T>(key: string, kind: ResearchOperation["kind"], run: (signal: AbortSignal) => Promise<T>, final: boolean): Promise<T> {
    const reservation = await this.update(state => {
      const prior = state.operations[key];
      if (prior) return { owner: false, op: prior, deadline: final ? state.finalDeadline! : state.deadline };
      const deadline = final ? state.finalDeadline! : state.deadline;
      const limit = kind === "model" ? state.limits.modelCalls - (final ? 0 : 4)
        : kind === "search" ? state.limits.searches : kind === "preview" ? state.limits.previews : state.limits.extractions;
      const used = Object.values(state.operations).filter(op => op.kind === kind).length;
      if (Date.now() >= deadline || used >= limit) return null;
      const op: ResearchOperation = { kind, status: "running", reserved: 0 };
      state.operations[key] = op;
      return { owner: true, op, deadline };
    });
    if (!reservation) throw new CivicError(429, "RESEARCH_LIMIT", "Research time or call allowance reached");
    if (!reservation.owner) {
      let op = reservation.op;
      while (op.status === "running" && Date.now() < reservation.deadline) {
        await delay(300);
        op = (await this.state()).operations[key];
      }
      if (op.status === "done") return op.result as T;
      throw new CivicError(502, "RESEARCH_OPERATION_UNAVAILABLE", "An earlier request failed or its result is uncertain; it will not be charged again");
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error("Research request timed out")),
      Math.max(1, Math.min(this.env.RESEARCH_CALL_TIMEOUT_MS, reservation.deadline - Date.now())));
    const cancelPoll = setInterval(() => {
      void this.service.workerRecord(this.planId, this.runId).catch(() => controller.abort(new Error("Research stopped")));
    }, 1500);
    try {
      const aborted = new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true }));
      const result = await Promise.race([run(controller.signal), aborted]);
      await this.update(state => { state.operations[key].status = "done"; state.operations[key].result = result; });
      return result;
    } catch (error) {
      await this.update(state => {
        state.operations[key].status = "failed";
        if (kind === "extract" && Object.values(state.operations).some(op => op.kind === "firecrawl" && op.status === "running")) {
          state.firecrawlPaused = true;
          state.notice = "Firecrawl paused after an uncertain request; reserved credits remain counted.";
        }
      }).catch(() => { /* A cancelled/deleted run must not be revived. */ });
      throw error;
    } finally { clearTimeout(timeout); clearInterval(cancelPoll); }
  }
}
