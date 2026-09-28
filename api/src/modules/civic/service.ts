import type {
  ChatAccepted,
  ChatInput,
  CreatePlanInput,
  Explanation,
  ExplanationInput,
  Graph,
  IntakeInput,
  IntakeQuestion,
  Plan,
  Run,
  RunEvent,
  StateInput,
  UIMessage,
  UpdatePlanInput,
} from "./contracts.ts";
import { CivicError, conflict, emptyGraph, fingerprint, id, now, parse } from "./domain.ts";
import { evaluate, validateGraph, type ExtractedSource } from "./graph.ts";
import { completionChecks } from "./completion.ts";
import { savedCitations } from "./chat.ts";
import type { RecordState, RunRecord, Store } from "./store.ts";
import {
  answerMatches,
  buildResearchBrief,
  compatibleIntakeQuestion,
  intakeComplete,
  validateIntakeAnswer,
} from "./research-brief.ts";

export const terminal = (run: Run) => ["completed", "failed", "cancelled"].includes(run.status);
function addEvent(record: RunRecord, type: RunEvent["type"], data: unknown) {
  const sequence = (record.events.at(-1)?.sequence ?? 0) + 1;
  record.events.push(parse<RunEvent>("RunEvent", { sequence, type, data: structuredClone(data) }));
  // Retain a bounded replay window; snapshots and messages remain recoverable.
  if (record.events.length > 100) record.events.splice(0, record.events.length - 100);
}
const receipt = (run: Run): ChatAccepted => ({
  planId: run.planId,
  runId: run.id,
  requestId: run.requestId,
  status: run.status,
  statusUrl: `/api/plans/${run.planId}/runs/${run.id}`,
  eventsUrl: `/api/plans/${run.planId}/runs/${run.id}/events`,
  cancelUrl: `/api/plans/${run.planId}/runs/${run.id}/cancel`,
});
export class CivicService {
  constructor(
    public store: Store,
    /** Horizon stamped on run deadlines for observability only; the worker never enforces it. */
    public timeoutMs = 120000,
  ) {}
  async get(owner: string, planId: string) {
    const record = await this.store.read(planId);
    if (!record || record.owner !== owner || record.deleted)
      throw new CivicError(404, "NOT_FOUND", "Plan not found");
    record.plan.intake ??= null;
    // Re-evaluate old saved declarations without erasing them or a migration.
    record.plan.graphJson = evaluate(record.plan.graphJson);
    // Repair citation presentation in existing conversations without another model call.
    record.messages = record.messages.map(message => {
      if (message.role !== "assistant") return message;
      const evidenceIds = new Set(message.metadata.evidenceIds);
      const parts = message.parts.map(part => {
        if (part.type !== "text") return part;
        const resolved = savedCitations(part.text, record.plan.graphJson.evidence);
        resolved.evidenceIds.forEach(id => evidenceIds.add(id));
        return { ...part, text: resolved.text };
      });
      return { ...message, parts, metadata: { ...message.metadata, evidenceIds: [...evidenceIds] } };
    });
    return record;
  }
  async change<T>(owner: string, planId: string, fn: (record: RecordState) => T): Promise<T> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const record = await this.get(owner, planId),
        version = record.version;
      const result = fn(record);
      if (await this.store.compareSwap(record, version)) return result;
    }
    return conflict();
  }
  async create(owner: string, key: string, input: CreatePlanInput): Promise<Plan> {
    const hash = fingerprint(input),
      existing = await this.store.byCreate(owner, key);
    if (existing) {
      if (existing.createHash !== hash) conflict("IDEMPOTENCY_CONFLICT");
      if (existing.deleted) conflict("PLAN_DELETED");
      return existing.createResult;
    }
    const timestamp = now(),
      title = input.title ?? input.query?.slice(0, 255) ?? "Civic research",
      graph = emptyGraph(title);
    graph.state.applicantRole = input.applicantRole ?? null;
    const plan: Plan = {
      id: id(),
      title,
      originalQuery: input.query ?? null,
      state: "draft",
      revision: 1,
      graphJson: graph,
      activeRunId: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      procedureVersionId: null,
      jurisdictionId: input.jurisdictionId ?? null,
      intake: null,
    };
    const record: RecordState = {
      owner,
      version: 0,
      deleted: false,
      createKey: key,
      createHash: hash,
      createResult: structuredClone(plan),
      plan,
      runs: {},
      messages: [],
      operations: {},
      explanations: {},
      snapshots: { "1": graph },
      sourcesByRevision: {},
    };
    if (!(await this.store.create(record))) return this.create(owner, key, input);
    return plan;
  }
  private revision(record: RecordState, expected: number, allowRun = false) {
    if (record.plan.revision !== expected)
      conflict("REVISION_CONFLICT", { currentRevision: record.plan.revision, expectedRevision: expected });
    if (!allowRun && record.plan.activeRunId) conflict("RUN_IN_PROGRESS", { runId: record.plan.activeRunId });
  }
  private changed(record: RecordState) {
    const previous = record.plan.revision;
    record.plan.revision++;
    record.plan.updatedAt = now();
    record.snapshots[String(record.plan.revision)] = structuredClone(record.plan.graphJson);
    record.sourcesByRevision[String(record.plan.revision)] = record.sourcesByRevision[String(previous)] ?? [];
  }
  async rename(owner: string, planId: string, input: UpdatePlanInput) {
    return this.change(owner, planId, (r) => {
      this.revision(r, input.expectedRevision);
      r.plan.title = input.title;
      r.plan.graphJson.title = input.title;
      this.changed(r);
      return {
        id: planId,
        title: r.plan.title,
        state: r.plan.state,
        revision: r.plan.revision,
        updatedAt: r.plan.updatedAt,
      };
    });
  }
  async saveDocumentChecklist(owner: string, planId: string, expectedRevision: number, graph: Graph) {
    return this.change(owner, planId, record => {
      this.revision(record, expectedRevision);
      record.plan.graphJson = evaluate(validateGraph(graph, record.sourcesByRevision[String(expectedRevision)]));
      this.changed(record);
      return record.plan;
    });
  }
  async remove(owner: string, planId: string) {
    return this.change(owner, planId, (r) => {
      r.deleted = true;
      r.plan.activeRunId = null;
      r.plan.originalQuery = null;
      r.plan.intake = null;
      r.plan.title = "Deleted plan";
      r.plan.graphJson = emptyGraph("Deleted plan");
      r.runs = {};
      r.messages = [];
      r.operations = {};
      r.explanations = {};
      r.snapshots = {};
      r.sourcesByRevision = {};
      r.createResult = structuredClone(r.plan);
      return { id: planId };
    });
  }
  async intake(owner: string, planId: string, input: IntakeInput) {
    parse<IntakeInput>("IntakeInput", input);
    return this.change(owner, planId, (r) => {
      const hash = fingerprint({ kind: "intake-state", input });
      const previous = r.operations[input.requestId];
      if (previous) {
        if (previous.hash !== hash) conflict("IDEMPOTENCY_CONFLICT");
        return previous.result as Plan;
      }
      this.revision(r, input.expectedRevision);
      const intake = r.plan.intake;
      if (r.plan.state !== "draft" || !intake || ["preparing", "failed"].includes(intake.status))
        conflict("INTAKE_NOT_READY");
      const operation = input.operation;
      if (operation.type === "set_answer") {
        const q = intake.questions.find((q) => q.id === operation.questionId);
        if (!q) throw new CivicError(400, "VALIDATION_ERROR", "Unknown intake question");
        validateIntakeAnswer(q, operation.answer);
        intake.answers[q.id] = structuredClone(operation.answer);
      } else if (operation.type === "set_additional_context") intake.additionalContext = operation.value;
      const complete = intakeComplete(intake);
      if (operation.type === "confirm" && !complete) conflict("INTAKE_INCOMPLETE");
      intake.brief = complete ? buildResearchBrief(r.plan.originalQuery ?? r.plan.title, intake) : null;
      intake.status = operation.type === "confirm" ? "confirmed" : complete ? "ready" : "questions_ready";
      intake.confirmedAt = operation.type === "confirm" ? now() : null;
      this.changed(r);
      r.operations[input.requestId] = { hash, result: structuredClone(r.plan) };
      return r.plan;
    });
  }
  async state(owner: string, planId: string, input: StateInput) {
    return this.change(owner, planId, (r) => {
      const hash = fingerprint({ kind: "state", input }),
        previous = r.operations[input.requestId];
      if (previous) {
        if (previous.hash !== hash) conflict("IDEMPOTENCY_CONFLICT");
        return previous.result as Plan;
      }
      this.revision(r, input.expectedRevision);
      const graph = r.plan.graphJson,
        operation = input.operation;
      const resolution = Object.values(r.runs)
        .filter((x) => x.run.resolution)
        .sort((a, b) => b.run.createdAt.localeCompare(a.run.createdAt))[0]?.run.resolution;
      const toggle = (xs: string[], key: string, enabled: boolean) =>
        enabled ? [...new Set([...xs, key])] : xs.filter((x) => x !== key);
      if (operation.type === "set_answer") {
        if (["jurisdictionId", "applicantRole"].includes(operation.questionId))
          throw new CivicError(400, "VALIDATION_ERROR", "Use the typed context operation");
        const q = [...graph.questions, ...(resolution?.questions ?? [])].find(
          (q) => q.id === operation.questionId,
        );
        if (!q) throw new CivicError(400, "VALIDATION_ERROR", "Unknown question");
        const value = operation.value;
        if (
          value !== null &&
          ((q.type === "boolean" && typeof value !== "boolean") ||
            (q.type === "number" && typeof value !== "number") ||
            (["text", "choice"].includes(q.type) && typeof value !== "string") ||
            (q.type === "choice" && !q.options.some((o) => o.value === value)))
        )
          throw new CivicError(400, "VALIDATION_ERROR", "Answer does not match question type/options");
        graph.state.answers[q.id] = value;
      } else if (operation.type === "set_requirement_available") {
        if (
          ![...graph.nodes, ...(resolution?.requirementOptions ?? [])].some(
            (n) => n.kind === "requirement" && n.id === operation.requirementId,
          )
        )
          throw new CivicError(400, "VALIDATION_ERROR", "Unknown requirement");
        graph.state.declaredRequirementIds = toggle(
          graph.state.declaredRequirementIds,
          operation.requirementId,
          operation.available,
        );
      } else if (operation.type === "set_step_completed") {
        if (!graph.nodes.some((n) => n.kind === "step" && n.id === operation.stepId))
          throw new CivicError(400, "VALIDATION_ERROR", "Unknown step");
        if (operation.completed && graph.evaluation.warnings.some(w => w.code === "SOURCE_REVIEW_ONLY"))
          throw new CivicError(400, "SOURCE_REVIEW_ONLY", "Source extracts are not application steps and cannot be marked complete");
        if (operation.completed && !completionChecks(graph).get(operation.stepId)?.canComplete)
          throw new CivicError(409, "PREREQUISITES_INCOMPLETE", "Complete the required earlier steps, supply required documents, and resolve applicability questions before marking this step complete.");
        graph.state.completedStepIds = toggle(
          graph.state.completedStepIds,
          operation.stepId,
          operation.completed,
        );
      } else if (operation.type === "set_applicant_role") graph.state.applicantRole = operation.role;
      else {
        if (r.plan.state !== "draft") conflict("JURISDICTION_LOCKED");
        r.plan.jurisdictionId = operation.jurisdictionId;
      }
      const oldRevision = r.plan.revision;
      if (r.plan.intake && ["set_jurisdiction", "set_applicant_role"].includes(operation.type)) {
        r.plan.intake.confirmedAt = null;
        r.plan.intake.status = intakeComplete(r.plan.intake) ? "ready" : "questions_ready";
      }
      r.plan.graphJson = evaluate(graph);
      this.changed(r);
      r.sourcesByRevision[String(r.plan.revision)] = r.sourcesByRevision[String(oldRevision)] ?? [];
      r.operations[input.requestId] = { hash, result: structuredClone(r.plan) };
      return r.plan;
    });
  }
  async start(
    owner: string,
    planId: string,
    input: ChatInput | ExplanationInput,
    kind: "chat" | "explanation" = "chat",
  ) {
    return this.change(owner, planId, (r) => {
      const hash = fingerprint({ kind, input }),
        previous = r.operations[input.requestId];
      if (previous) {
        if (previous.hash !== hash) conflict("IDEMPOTENCY_CONFLICT");
        const runId = (previous.result as ChatAccepted).runId;
        return receipt(r.runs[runId].run);
      }
      this.revision(r, input.expectedRevision);
      if (Object.keys(r.runs).length >= 40)
        throw new CivicError(413, "PLAN_HISTORY_LIMIT", "Create a new plan to continue researching");
      const chat = kind === "chat" ? (input as ChatInput) : null;
      const evidenceId = kind === "explanation" ? (input as ExplanationInput).evidenceId : null;
      if (chat?.intent === "generate" && r.plan.state !== "draft") conflict("PLAN_ALREADY_GENERATED");
      if (chat?.intent === "generate" && (r.plan.intake?.status !== "confirmed" || !r.plan.intake.brief))
        conflict("INTAKE_NOT_CONFIRMED");
      if (chat?.intent === "revise" && r.plan.state !== "ready") conflict("PLAN_NOT_READY");
      if (chat?.intent === "intake") {
        if (r.plan.state !== "draft") conflict("PLAN_ALREADY_GENERATED");
        // A cancelled/failed intake keeps its reservation; resuming uses the fallback form.
        if (r.plan.intake && !["preparing", "failed"].includes(r.plan.intake.status))
          conflict("INTAKE_ALREADY_PREPARED");
        r.plan.intake = {
          id: r.plan.intake?.id ?? id(),
          status: "preparing",
          questions: [],
          answers: {},
          additionalContext: "",
          brief: null,
          confirmedAt: null,
          intakeTurnsUsed: r.plan.intake?.intakeTurnsUsed ?? 0,
        };
      }
      if (chat && r.messages.some((m) => m.id === chat.message.id)) conflict("IDEMPOTENCY_CONFLICT");
      if (evidenceId) {
        const e = r.plan.graphJson.evidence.find((e) => e.id === evidenceId);
        if (!e) throw new CivicError(404, "NOT_FOUND", "Evidence not found");
        if (!e.excerpt || e.reviewStatus === "rejected") conflict("EVIDENCE_UNUSABLE");
      }
      const timestamp = now(),
        run: Run = {
          id: id(),
          planId,
          requestId: input.requestId,
          intent: chat?.intent ?? "simplify",
          status: "queued",
          stage: "queued",
          baseRevision: r.plan.revision,
          committedRevision: null,
          progress: { sourcesDiscovered: 0, sourcesExtracted: 0, sourcesFailed: 0 },
          outcome: null,
          assistantMessageId: null,
          error: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          finishedAt: null,
          explanationId: null,
          resolution: null,
        };
      const record: RunRecord = {
        run,
        input: chat,
        evidenceId,
        events: [],
        dispatched: false,
        // Retry synthesis for an unchanged brief using recent saved extracts, not another search cycle.
        sources:
          chat?.intent === "revise" &&
          r.plan.graphJson.evaluation.warnings.some((w) => w.code === "SOURCE_REVIEW_ONLY")
            ? structuredClone(
                (r.sourcesByRevision[String(r.plan.revision)] ?? []).filter(
                  (source) =>
                    source.extractionStatus !== "failed" &&
                    source.retrievedAt &&
                    Date.parse(source.retrievedAt) > Date.now() - 86400000,
                ),
              )
            : chat?.intent === "generate" && r.plan.intake?.brief
              ? structuredClone(
                  Object.values(r.runs)
                    .filter(
                      (previous) =>
                        previous.run.intent === "generate" &&
                        previous.run.status === "completed" &&
                        previous.run.outcome === "insufficient_evidence" &&
                        previous.researchBrief &&
                        fingerprint(previous.researchBrief) === fingerprint(r.plan.intake!.brief),
                    )
                    .sort((a, b) => b.run.createdAt.localeCompare(a.run.createdAt))[0]
                    ?.sources.filter(
                      (source) =>
                        source.extractionStatus !== "failed" &&
                        source.retrievedAt &&
                        Date.parse(source.retrievedAt) > Date.now() - 86400000,
                    ) ?? [],
                )
              : [],
        budget: { searches: 0, extractions: 0 },
        deadline: new Date(Date.now() + this.timeoutMs).toISOString(),
        ...(chat?.intent === "generate" && r.plan.intake?.brief
          ? {
              researchBrief: structuredClone(r.plan.intake.brief),
              intakeSnapshot: structuredClone(r.plan.intake),
            }
          : {}),
      };
      addEvent(record, "snapshot", run);
      r.runs[run.id] = record;
      r.plan.activeRunId = run.id;
      if (chat)
        r.messages.push({
          id: chat.message.id,
          role: "user",
          parts: chat.message.parts,
          metadata: {
            runId: run.id,
            createdAt: timestamp,
            completionState: "complete",
            sourceIds: [],
            evidenceIds: [],
          },
        });
      r.operations[input.requestId] = { hash, result: receipt(run) };
      return receipt(run);
    });
  }
  async run(owner: string, planId: string, runId: string) {
    const r = await this.get(owner, planId);
    const run = r.runs[runId];
    if (!run) throw new CivicError(404, "NOT_FOUND", "Run not found");
    return run;
  }
  async cancel(owner: string, planId: string, runId: string) {
    return this.change(owner, planId, (r) => {
      const record = r.runs[runId];
      if (!record) throw new CivicError(404, "NOT_FOUND", "Run not found");
      if (record.run.status !== "cancelled") {
        if (terminal(record.run)) conflict("RUN_ALREADY_FINISHED");
        record.run.status = "cancelled";
        record.run.finishedAt = now();
        record.run.updatedAt = now();
        r.plan.activeRunId = null;
        if (record.run.intent === "intake" && r.plan.intake) r.plan.intake.status = "failed";
        addEvent(record, "cancelled", record.run);
      }
      return { runId, status: "cancelled" as const, finishedAt: record.run.finishedAt! };
    });
  }
  async workerRecord(planId: string, runId: string) {
    const r = await this.store.read(planId);
    if (!r || r.deleted || !r.runs[runId] || terminal(r.runs[runId].run))
      throw new CivicError(409, "RUN_INACTIVE", "Run is no longer active");
    return r;
  }
  async activate(planId: string, runId: string) {
    const record = await this.workerRecord(planId, runId);
    return this.change(record.owner, planId, (r) => {
      const x = r.runs[runId];
      if (terminal(x.run)) throw new CivicError(409, "RUN_INACTIVE", "Run is inactive");
      if (x.run.status === "queued") {
        x.deadline = new Date(Date.now() + this.timeoutMs).toISOString();
        x.run.status = "running";
        x.run.stage = "planning";
        x.run.updatedAt = now();
        addEvent(x, "progress", { runId, stage: x.run.stage, progress: x.run.progress });
      }
      return r;
    });
  }
  async progress(planId: string, runId: string, stage: Run["stage"], delta: Partial<Run["progress"]> = {}) {
    const current = await this.workerRecord(planId, runId);
    return this.change(current.owner, planId, (r) => {
      const x = r.runs[runId];
      if (terminal(x.run)) throw new CivicError(409, "RUN_INACTIVE", "Run is inactive");
      x.run.status = "running";
      x.run.stage = stage;
      x.run.updatedAt = now();
      Object.assign(x.run.progress, delta);
      addEvent(x, "progress", { runId, stage, progress: x.run.progress });
    });
  }
  async saveSource(planId: string, runId: string, source: ExtractedSource) {
    return this.saveSources(planId, runId, [source]);
  }
  /** Save one retrieval batch with one CAS instead of serial DB round trips per page. */
  async saveSources(planId: string, runId: string, sources: ExtractedSource[]) {
    if (!sources.length) return;
    const current = await this.workerRecord(planId, runId);
    return this.change(current.owner, planId, (r) => {
      const x = r.runs[runId];
      if (terminal(x.run)) throw new CivicError(409, "RUN_INACTIVE", "Run is inactive");
      for (const source of sources) {
        const existing = x.sources.find(s => s.id === source.id);
        if (!existing) x.sources.push(source);
        else if (existing.versionId === source.versionId) {
        // A later RAG lookup may find different passages in the same saved version.
        existing.excerpts = [...new Map([...source.excerpts, ...existing.excerpts]
          .filter(excerpt => existing.markdown.includes(excerpt.text))
          .map(excerpt => [excerpt.id, excerpt])).values()].slice(0, 24);
        }
      }
      x.run.progress.sourcesExtracted = x.sources.filter((s) => s.extractionStatus !== "failed").length;
      x.run.progress.sourcesFailed = x.sources.filter((s) => s.extractionStatus === "failed").length;
    });
  }
  async reserveIntakeCall(planId: string, runId: string): Promise<boolean> {
    const current = await this.workerRecord(planId, runId);
    return this.change(current.owner, planId, (r) => {
      const x = r.runs[runId];
      if (terminal(x.run) || r.plan.activeRunId !== runId || x.run.intent !== "intake")
        conflict("RUN_INACTIVE");
      const intake = r.plan.intake;
      if (!intake) conflict("INTAKE_NOT_READY");
      if (intake.intakeTurnsUsed || x.intakeCallReserved) return false;
      intake.intakeTurnsUsed = 1;
      x.intakeCallReserved = true;
      return true;
    });
  }
  /** Drafts are replayable events, never completed conversation history. */
  async publishAnswer(planId: string, runId: string, text: string) {
    const current = await this.workerRecord(planId, runId);
    return this.change(current.owner, planId, (r) => {
      const x = r.runs[runId];
      if (terminal(x.run) || x.run.intent !== "ask" || r.plan.activeRunId !== runId)
        conflict("RUN_INACTIVE");
      const message: UIMessage = {
        id: runId, role: "assistant", parts: [{ type: "text", text }],
        metadata: { runId, createdAt: now(), completionState: "streaming", sourceIds: [], evidenceIds: [] },
      };
      addEvent(x, "message", message);
    });
  }
  async finish(
    planId: string,
    runId: string,
    result: {
      outcome: NonNullable<Run["outcome"]>;
      text: string;
      graph?: Graph;
      resolution?: Run["resolution"];
      explanation?: Explanation;
      intakeQuestions?: IntakeQuestion[];
      evidenceIds?: string[];
    },
  ) {
    const current = await this.workerRecord(planId, runId);
    return this.change(current.owner, planId, (r) => {
      const x = r.runs[runId];
      if (terminal(x.run) || r.plan.activeRunId !== runId)
        throw new CivicError(409, "RUN_INACTIVE", "Run is inactive");
      this.revision(r, x.run.baseRevision, true);
      if (result.intakeQuestions) {
        if (x.run.intent !== "intake" || !r.plan.intake) conflict("INTAKE_NOT_READY");
        r.plan.intake.questions = structuredClone(result.intakeQuestions);
        r.plan.intake.status = result.intakeQuestions.length ? "questions_ready" : "ready";
        r.plan.intake.brief = result.intakeQuestions.length
          ? null
          : buildResearchBrief(r.plan.originalQuery ?? r.plan.title, r.plan.intake);
        this.changed(r);
      }
      if (result.graph) {
        if (!["generate", "revise"].includes(x.run.intent))
          throw new CivicError(400, "INVALID_GRAPH", "Read-only runs cannot commit graphs");
        const graph = validateGraph(structuredClone(result.graph), x.sources);
        graph.state = structuredClone(r.plan.graphJson.state);
        graph.state.completedStepIds = graph.state.completedStepIds.filter((key) => {
          const before = r.plan.graphJson.nodes.find((n) => n.id === key);
          const after = graph.nodes.find((n) => n.id === key);
          return before && after && fingerprint(before) === fingerprint(after);
        });
        graph.state.declaredRequirementIds = graph.state.declaredRequirementIds.filter((key) => {
          const before = r.plan.graphJson.nodes.find((n) => n.id === key && n.kind === "requirement");
          const after = graph.nodes.find((n) => n.id === key && n.kind === "requirement");
          return before && after && fingerprint(before) === fingerprint(after);
        });
        const previousQuestions = [
          ...r.plan.graphJson.questions,
          ...Object.values(r.runs).flatMap((x) => x.run.resolution?.questions ?? []),
        ];
        graph.state.answers = Object.fromEntries(
          Object.entries(graph.state.answers).filter(([key]) => {
            const before = previousQuestions.find((q) => q.id === key),
              after = graph.questions.find((q) => q.id === key);
            return before && after && fingerprint(before) === fingerprint(after);
          }),
        );
        // Intake answers are user declarations, not evidence. Copy only unchanged question meanings.
        for (const before of x.intakeSnapshot?.questions ?? []) {
          const answer = x.intakeSnapshot?.answers[before.id];
          const after = graph.questions.find((q) => compatibleIntakeQuestion(before, q));
          if (after && answer?.status === "answered" && answerMatches(after, answer.value))
            graph.state.answers[after.id] = answer.value;
        }
        graph.title = r.plan.title;
        graph.procedure!.versionId = id();
        r.plan.graphJson = evaluate(graph);
        r.plan.state = "ready";
        r.plan.procedureVersionId = graph.procedure!.versionId;
        r.plan.jurisdictionId = graph.procedure!.jurisdictionId;
        this.changed(r);
        r.sourcesByRevision[String(r.plan.revision)] = x.sources;
        x.run.committedRevision = r.plan.revision;
        addEvent(x, "graph", {
          planId,
          runId,
          revision: r.plan.revision,
          graphJson: r.plan.graphJson,
          warnings: r.plan.graphJson.evaluation.warnings,
        });
      }
      if (result.explanation) {
        r.explanations[result.explanation.id] = result.explanation;
        x.run.explanationId = result.explanation.id;
      }
      const message: UIMessage = {
        id: x.run.intent === "ask" ? runId : id(),
        role: "assistant",
        parts: [
          { type: "text", text: result.text },
          ...(result.explanation
            ? [{ type: "data-explanation" as const, data: { explanationId: result.explanation.id } }]
            : []),
        ],
        metadata: {
          runId,
          createdAt: now(),
          completionState: "complete",
          sourceIds: x.sources.filter((s) => s.extractionStatus !== "failed").map((s) => s.id),
          evidenceIds: result.graph?.evidence.map((e) => e.id) ??
            (result.evidenceIds ?? []).filter(eid => r.plan.graphJson.evidence.some(e => e.id === eid)),
        },
      };
      r.messages.push(message);
      x.run.assistantMessageId = message.id;
      x.run.outcome = result.outcome;
      x.run.resolution = result.resolution ?? null;
      x.run.status = "completed";
      x.run.stage = "done";
      x.run.updatedAt = now();
      x.run.finishedAt = now();
      r.plan.activeRunId = null;
      addEvent(x, "message", message);
      addEvent(x, "completed", x.run);
      return x.run;
    });
  }
  async fail(planId: string, runId: string, code: string, message: string) {
    const r = await this.store.read(planId);
    if (!r || r.deleted || !r.runs[runId] || terminal(r.runs[runId].run)) return;
    await this.change(r.owner, planId, (current) => {
      const x = current.runs[runId];
      if (terminal(x.run)) return;
      x.run.status = "failed";
      x.run.error = { code, message, retryable: true };
      x.run.finishedAt = now();
      x.run.updatedAt = now();
      current.plan.activeRunId = null;
      if (x.run.intent === "intake" && current.plan.intake) current.plan.intake.status = "failed";
      addEvent(x, "failed", x.run);
    });
  }
}
