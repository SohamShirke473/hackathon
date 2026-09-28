import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { ModelMessage } from "ai";
process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "local-test";
process.env.LOG_LEVEL = "fatal";
const { createApp } = await import("../src/app.ts");
const { MemoryStore } = await import("../src/modules/civic/store.ts");
const { CivicService } = await import("../src/modules/civic/service.ts");
const { parse, id, emptyGraph } = await import("../src/modules/civic/domain.ts");
const { validateGraph, evaluate, navigator } = await import("../src/modules/civic/graph.ts");
const { researchWorkflow } = await import("../src/modules/civic/worker.ts");
const { publicAddress, publicUrl, modelFacingSource } = await import("../src/modules/civic/providers.ts");
import type { Graph, Plan, ChatAccepted, Run, StateInput } from "../src/modules/civic/contracts.ts";
import type { ModelDriver, Decision } from "../src/modules/civic/agent.ts";
import type { ExtractedSource } from "../src/modules/civic/graph.ts";
const spec = JSON.parse(await readFile(new URL("../../openapi.json", import.meta.url), "utf8"));
const fixture: Graph = spec.components.examples.Graph.value;
const question = "How can I get my passport police verified?";
const source: ExtractedSource = {
  id: "source_demo",
  versionId: "source_demo_v1",
  url: "https://example.invalid/synthetic-rule-sheet",
  finalUrl: "https://example.invalid/synthetic-rule-sheet",
  title: "SYNTHETIC test excerpt, not passport instructions",
  markdown: fixture.evidence[0].excerpt,
  siteId: null,
  origin: "discovered",
  authority: "official",
  provider: "firecrawl",
  extractionStatus: "success",
  retrievedAt: "2026-09-26T09:00:00Z",
  publishedAt: null,
  crawlTime: null,
  partial: false,
  pagesParsed: null,
  totalPages: null,
  ocrUsed: null,
  excerpts: [],
  warnings: ["Test double, no network or legal facts."],
  error: null,
};
function researched() {
  const g = structuredClone(fixture);
  g.dataMode = "research";
  g.procedure!.status = "research";
  g.evidence[0].sourceType = "official";
  g.evaluation.warnings = [
    { code: "RESEARCH_NOT_REVIEWED", message: "Test research fixture", nodeIds: [], evidenceIds: [] },
  ];
  return g;
}
class ScriptedModel implements ModelDriver {
  private turn = 0;
  constructor(private clarify = false) {}
  async decide(_messages: ModelMessage[], _signal: AbortSignal, mode = "research"): Promise<Decision> {
    let name: string, input: unknown;
    if (mode === "verify") {
      name = "verify";
      input = { supported: true, reasons: [] };
    } else if (mode === "simplify") {
      name = "deliverExplanation";
      input = { status: "available", plainLanguage: source.markdown };
    } else if (this.clarify) {
      name = "requestClarification";
      input = {
        message:
          "Which city/state and application stage? Is this passport police verification or a Police Clearance Certificate?",
        questions: [
          {
            id: "applicationStage",
            text: "What stage is your passport application at?",
            type: "choice",
            options: [
              { value: "submitted", label: "Application submitted" },
              { value: "not_started", label: "Not applied yet" },
            ],
            evidenceIds: [],
            why: {
              status: "unknown",
              text: "The next action depends on your application stage.",
              conditionIds: [],
              requirementGroupIds: [],
              evidenceIds: [],
              reviewedAt: null,
            },
          },
        ],
      };
    } else if (this.turn++ === 0) {
      name = "searchSites";
      input = { query: question, scope: "discover", siteIds: [] };
    } else if (this.turn === 2) {
      name = "extractContent";
      input = { urls: [source.url] };
    } else {
      name = "submitRoadmap";
      input = researched();
    }
    const callId = id();
    return {
      calls: [{ id: callId, name, input }],
      messages: [
        { role: "assistant", content: [{ type: "tool-call", toolCallId: callId, toolName: name, input }] },
      ],
      text: "",
    };
  }
}
const retrieval = {
  registry: async () => [],
  search: async () => [{ url: source.url, title: source.title }],
  extract: async () => structuredClone(source),
};
const checkpoint = async <T>(_name: string, fn: () => Promise<T>) => fn();

// Research-only fixtures begin with confirmed intake; the real intake lifecycle is tested separately.
async function seedConfirmedIntake(service: InstanceType<typeof CivicService>, planId: string) {
  await service.change("alice", planId, (r) => {
    r.plan.intake = {
      id: id(),
      status: "confirmed",
      questions: [],
      answers: {},
      additionalContext: "",
      confirmedAt: new Date().toISOString(),
      intakeTurnsUsed: 1,
      brief: {
        version: 1,
        originalQuery: question,
        confirmedContext: [],
        unknowns: [],
        additionalContext: "",
        searchQuery: question,
        renderedText: question,
      },
    };
  });
}
async function preparedPlan(service: InstanceType<typeof CivicService>) {
  const plan = await service.create("alice", id(), { query: question });
  await seedConfirmedIntake(service, plan.id);
  return plan;
}

test("passport example: all civic HTTP operations work before Clerk (deterministic test doubles)", async (t) => {
  const store = new MemoryStore(),
    service = new CivicService(store, 120000);
  const app = createApp({ service, owner: (req) => req.header("X-Test-Owner") ?? "alice" });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function request(
    path: string,
    method = "GET",
    body?: unknown,
    headers: Record<string, string> = {},
    status = 200,
    schema?: string,
  ) {
    const response = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    if (schema) parse(schema, data);
    return data as Record<string, unknown>;
  }
  await request("/health", "GET", undefined, {}, 200, "Health");
  await request("/ready", "GET", undefined, {}, 200, "Ready");
  const key = id();
  const plan = (await request(
    "/api/plans",
    "POST",
    { query: question },
    { "Idempotency-Key": key },
    201,
    "Plan",
  )) as Plan;
  assert.equal(
    (await request("/api/plans", "POST", { query: question }, { "Idempotency-Key": key }, 201)).id,
    plan.id,
  );
  await request("/api/plans", "POST", { query: "different" }, { "Idempotency-Key": key }, 409, "Error");
  const path = `/api/plans/${plan.id}`;
  await request("/api/plans", "GET", undefined, {}, 200, "PlanList");
  await request(path, "GET", undefined, {}, 200, "Plan");
  await request(path, "GET", undefined, { "X-Test-Owner": "bob" }, 404, "Error");
  await request(
    path,
    "PATCH",
    { title: "Passport police verification", expectedRevision: 1 },
    {},
    200,
    "PlanMutationReceipt",
  );
  await request(path, "PATCH", { title: "bad", expectedRevision: 1 }, {}, 409, "Error");
  await request(path, "PATCH", { title: "bad", expectedRevision: 2, graphJson: {} }, {}, 400, "Error");
  await seedConfirmedIntake(service, plan.id);
  const firstInput = {
    requestId: id(),
    expectedRevision: 2,
    intent: "generate",
    message: { id: id(), role: "user", parts: [{ type: "text", text: question }] },
  };
  const accepted = (await request(
    path + "/chat",
    "POST",
    firstInput,
    {},
    202,
    "ChatAccepted",
  )) as ChatAccepted;
  assert.equal((await request(path + "/chat", "POST", firstInput, {}, 202)).runId, accepted.runId);
  await request(
    path + "/state",
    "PATCH",
    { requestId: id(), expectedRevision: 2, operation: { type: "set_applicant_role", role: "self" } },
    {},
    409,
    "Error",
  );
  await request(accepted.statusUrl, "GET", undefined, {}, 200, "Run");
  await researchWorkflow(
    service,
    new ScriptedModel(true),
    { ...retrieval, search: async () => [] },
    checkpoint,
    plan.id,
    accepted.runId,
  );
  const clarification = (await request(accepted.statusUrl, "GET", undefined, {}, 200, "Run")) as Run;
  assert.equal(clarification.outcome, "needs_clarification");
  assert.match(clarification.resolution!.message, /Police Clearance Certificate/);
  await request(path + "/navigator", "GET", undefined, {}, 200, "Navigator");
  await request(
    path + "/state",
    "PATCH",
    {
      requestId: id(),
      expectedRevision: 2,
      operation: { type: "set_answer", questionId: "applicationStage", value: 123 },
    },
    {},
    400,
    "Error",
  );
  await request(
    path + "/state",
    "PATCH",
    {
      requestId: id(),
      expectedRevision: 2,
      operation: { type: "set_answer", questionId: "applicationStage", value: "submitted" },
    },
    {},
    200,
    "Plan",
  );
  const next = (await request(
    path + "/chat",
    "POST",
    { ...firstInput, requestId: id(), expectedRevision: 3, message: { ...firstInput.message, id: id() } },
    {},
    202,
    "ChatAccepted",
  )) as ChatAccepted;
  await researchWorkflow(service, new ScriptedModel(), retrieval, checkpoint, plan.id, next.runId);
  const done = (await request(next.statusUrl, "GET", undefined, {}, 200, "Run")) as Run;
  assert.equal(done.outcome, "graph_updated");
  assert.equal(done.committedRevision, 4);
  const saved = (await request(path, "GET", undefined, {}, 200, "Plan")) as Plan;
  assert.equal(saved.graphJson.dataMode, "research");
  await request(path + "/navigator?stepId=step_submit", "GET", undefined, {}, 200, "Navigator");
  await request(path + "/messages", "GET", undefined, {}, 200, "MessageList");
  await request(path + "/sources", "GET", undefined, {}, 200, "SourceList");
  await request(path + "/sources?revision=4&runId=" + next.runId, "GET", undefined, {}, 400, "Error");
  await request(path + "/evidence/ev_demo", "GET", undefined, {}, 200, "Evidence");
  await request(path + "/evidence/not-owned", "GET", undefined, {}, 404, "Error");
  for (const issue of [
    "missing_document",
    "unclear_step",
    "unknown_destination",
    "website_problem",
    "unknown_next_action",
    "other",
  ]) {
    const recovery = await request(
      path + "/recovery",
      "POST",
      { expectedRevision: 4, stepId: "step_submit", issue },
      {},
      200,
      "Recovery",
    );
    if (issue === "website_problem") assert.equal(recovery.siteAvailability, "user_reported_problem");
  }
  const edit: StateInput = {
    requestId: id(),
    expectedRevision: 4,
    operation: { type: "set_requirement_available", requirementId: "req_a", available: true },
  };
  await request(path + "/state", "PATCH", edit, {}, 200, "Plan");
  await request(path + "/state", "PATCH", edit, {}, 200, "Plan");
  await request(
    path + "/state",
    "PATCH",
    { ...edit, operation: { ...edit.operation, available: false } },
    {},
    409,
    "Error",
  );
  const explanation = (await request(
    path + "/explanations",
    "POST",
    { requestId: id(), expectedRevision: 5, evidenceId: "ev_demo" },
    {},
    202,
    "ChatAccepted",
  )) as ChatAccepted;
  await researchWorkflow(service, new ScriptedModel(), retrieval, checkpoint, plan.id, explanation.runId);
  const explanationRun = await request(explanation.statusUrl, "GET", undefined, {}, 200, "Run");
  await request(
    path + "/explanations/" + explanationRun.explanationId,
    "GET",
    undefined,
    {},
    200,
    "Explanation",
  );
  const events = await fetch(base + next.eventsUrl + "?after=1");
  assert.equal(events.status, 200);
  const stream = await events.text();
  assert.match(stream, /event: graph/);
  assert.match(stream, /event: completed/);
  for (const line of stream.split("\n").filter((x) => x.startsWith("data: ")))
    parse("RunEvent", JSON.parse(line.slice(6)));
  await request(next.eventsUrl + "?after=999999", "GET", undefined, {}, 400, "Error");
  const pending = (await request(
    path + "/chat",
    "POST",
    {
      requestId: id(),
      expectedRevision: 5,
      intent: "ask",
      message: { id: id(), role: "user", parts: [{ type: "text", text: "Explain the source" }] },
    },
    {},
    202,
    "ChatAccepted",
  )) as ChatAccepted;
  await request(pending.cancelUrl, "POST", undefined, {}, 200, "CancelResult");
  await request(pending.cancelUrl, "POST", undefined, {}, 200, "CancelResult");
  await assert.rejects(() =>
    service.finish(plan.id, pending.runId, { outcome: "answer_only", text: "late result" }),
  );
  await request(path, "DELETE", undefined, {}, 200, "Deleted");
  await request(path, "GET", undefined, {}, 404, "Error");
  await request("/api/plans", "POST", { query: question }, { "Idempotency-Key": key }, 409, "Error");
});

test("AND/OR, unanswered conditions, completion reversal, and cycle/reference rejection", () => {
  const g = validateGraph(structuredClone(fixture));
  let result = evaluate(g);
  assert.deepEqual(result.evaluation.nextActionIds, ["step_prepare", "step_attachment"]);
  g.state.answers.needsExtra = false;
  g.state.declaredRequirementIds = ["req_b"];
  g.state.completedStepIds = ["step_prepare"];
  result = evaluate(g);
  assert.ok(result.evaluation.nextActionIds.includes("step_submit"));
  g.state.completedStepIds = ["step_submit"];
  result = evaluate(g);
  assert.ok(result.evaluation.warnings.some((w) => w.code === "COMPLETION_INCONSISTENT"));
  assert.ok(!result.evaluation.nextActionIds.includes("step_submit"));
  const cycle = structuredClone(g);
  cycle.requirementGroups.push({
    id: "cycle",
    mode: "all",
    targetStepId: "step_prepare",
    memberNodeIds: ["step_submit"],
    conditionId: null,
    evidenceIds: ["ev_demo"],
  });
  cycle.edges.push({
    id: "cycle",
    sourceNodeId: "step_submit",
    targetStepId: "step_prepare",
    requirementGroupId: "cycle",
    evidenceIds: ["ev_demo"],
  });
  assert.throws(() => validateGraph(cycle), /Cyclic/);
  const invented = researched();
  invented.evidence[0].excerpt = "Invented passport documents";
  assert.throws(() => validateGraph(invented, [source]), /excerpt/);
  assert.throws(() => parse("Graph", { ...researched(), dataMode: "reviewed" }));
});

test("public URL guard blocks local/private addresses without fetching them", async () => {
  for (const value of [
    "127.0.0.1",
    "10.2.3.4",
    "169.254.169.254",
    "192.168.1.1",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
  ])
    assert.equal(publicAddress(value), false);
  assert.equal(publicAddress("8.8.8.8"), true);
  for (const value of [
    "http://127.0.0.1/",
    "file:///secret",
    "http://localhost/",
    "https://user:pass@example.com/",
  ])
    await assert.rejects(() => publicUrl(value));
});

test("concurrent revisions and ownership remain isolated", async () => {
  const service = new CivicService(new MemoryStore());
  const p = await preparedPlan(service);
  const attempts = await Promise.allSettled([
    service.rename("alice", p.id, { expectedRevision: 1, title: "A" }),
    service.rename("alice", p.id, { expectedRevision: 1, title: "B" }),
  ]);
  assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
  await assert.rejects(() => service.get("bob", p.id));
  const g = emptyGraph("empty");
  assert.equal(g.dataMode, "unavailable");
});

test("checkpoint replay after a process interruption does not repeat extraction or commit", async () => {
  const store = new MemoryStore();
  let service = new CivicService(store);
  const plan = await preparedPlan(service);
  const accepted = await service.start("alice", plan.id, {
    requestId: id(),
    expectedRevision: 1,
    intent: "generate",
    message: { id: id(), role: "user", parts: [{ type: "text", text: question }] },
  });
  assert.deepEqual(await store.pending(), [{ planId: plan.id, runId: accepted.runId }]);
  const memo = new Map<string, unknown>();
  let interrupted = false,
    extractCalls = 0;
  const durable = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
    if (memo.has(name)) return structuredClone(memo.get(name)) as T;
    const result = await fn();
    memo.set(name, structuredClone(result));
    if (name === "initial-extract-save" && !interrupted) {
      interrupted = true;
      throw new Error("Simulated process interruption after durable extraction checkpoint");
    }
    return result;
  };
  const provider = {
    ...retrieval,
    extract: async () => {
      extractCalls++;
      return structuredClone(source);
    },
  };
  const model = new ScriptedModel();
  await assert.rejects(
    () => researchWorkflow(service, model, provider, durable, plan.id, accepted.runId),
    /Simulated process interruption/,
  );
  service = new CivicService(store);
  await researchWorkflow(service, model, provider, durable, plan.id, accepted.runId);
  await researchWorkflow(service, model, provider, durable, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(extractCalls, 1);
  assert.equal(saved.plan.revision, 2);
  assert.equal(saved.messages.length, 2);
  assert.equal(saved.runs[accepted.runId].events.filter((e) => e.type === "completed").length, 1);
});

test("satisfied OR alternatives and recommended groups do not become false blockers", () => {
  const g = researched();
  g.state.answers.needsExtra = false;
  g.state.declaredRequirementIds = ["req_b"];
  g.state.completedStepIds = ["step_prepare"];
  const unavailable = g.nodes.find((n) => n.id === "req_a")!;
  unavailable.evidenceIds = [];
  let result = evaluate(g);
  assert.ok(result.evaluation.nextActionIds.includes("step_submit"));
  g.state.declaredRequirementIds = [];
  result = evaluate(g);
  assert.equal(result.evaluation.steps.find((s) => s.stepId === "step_submit")?.trafficLight, "UNKNOWN");
  g.requirementGroups
    .filter((group) => group.memberNodeIds.includes("req_a"))
    .forEach((group) => {
      group.classification = "recommended";
    });
  result = evaluate(g);
  assert.ok(result.evaluation.nextActionIds.includes("step_submit"));
});

test("provider failure leaves a recoverable failed run without fabricated graph", async () => {
  const service = new CivicService(new MemoryStore());
  const plan = await preparedPlan(service);
  const run = await service.start("alice", plan.id, {
    requestId: id(),
    expectedRevision: 1,
    intent: "generate",
    message: { id: id(), role: "user", parts: [{ type: "text", text: question }] },
  });
  await assert.rejects(() =>
    researchWorkflow(
      service,
      new ScriptedModel(),
      {
        ...retrieval,
        search: async () => {
          throw new Error("provider unavailable");
        },
      },
      checkpoint,
      plan.id,
      run.runId,
    ),
  );
  await service.fail(plan.id, run.runId, "RESEARCH_FAILED", "Provider unavailable");
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.plan.graphJson.dataMode, "unavailable");
  assert.equal(saved.plan.activeRunId, null);
  assert.equal(saved.runs[run.runId].run.status, "failed");
});

test("fee subtotals require explicit identity to deduplicate and exclude variable amounts", () => {
  const g = structuredClone(fixture);
  const steps = g.nodes.filter((n) => n.kind === "step");
  for (const step of steps.slice(0, 2))
    step.fee = {
      status: "published",
      amount: 10,
      currency: "INR",
      note: null,
      evidenceIds: ["ev_demo"],
      amountKind: "fixed",
    };
  let view = navigator(id(), 1, evaluate(g));
  assert.equal(view.costs.knownSubtotals[0].amountMinor, 2000);
  steps[0].fee.id = "one-charge";
  steps[1].fee.id = "one-charge";
  view = navigator(id(), 1, evaluate(g));
  assert.equal(view.costs.knownSubtotals[0].amountMinor, 1000);
  steps[1].fee.amount = 12;
  assert.throws(() => validateGraph(g), /Conflicting amounts/);
  steps[1].fee.id = "separate";
  steps[1].fee.amountKind = "variable";
  view = navigator(id(), 1, evaluate(g));
  assert.equal(view.costs.knownSubtotals[0].amountMinor, 1000);
  assert.equal(view.costs.complete, false);
});

test("model-facing sources are bounded while the saved source stays whole", () => {
  const full = { ...source, markdown: "x".repeat(20000) };
  const view = modelFacingSource(full, 12000);
  assert.equal(view.markdown.length, 12000);
  assert.equal(full.markdown.length, 20000);
  assert.equal(view.id, full.id);
  assert.equal(modelFacingSource(source, 12000), source);
});

test("malformed tool input becomes feedback instead of a crashed run", async () => {
  const service = new CivicService(new MemoryStore());
  const plan = await preparedPlan(service);
  const accepted = await service.start("alice", plan.id, {
    requestId: id(),
    expectedRevision: 1,
    intent: "generate",
    message: { id: id(), role: "user", parts: [{ type: "text", text: question }] },
  });
  let calls = 0;
  const sloppy: ModelDriver = {
    async decide(): Promise<Decision> {
      calls++;
      const callId = id();
      const input = { urls: [] as string[] };
      return {
        calls: [{ id: callId, name: "extractContent", input }],
        messages: [
          {
            role: "assistant",
            content: [{ type: "tool-call", toolCallId: callId, toolName: "extractContent", input }],
          },
        ],
        text: "",
      };
    },
  };
  // Must not throw: the empty-urls call becomes tool feedback, turns exhaust, run ends without a graph.
  await researchWorkflow(service, sloppy, retrieval, checkpoint, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.runs[accepted.runId].run.status, "completed");
  assert.equal(saved.runs[accepted.runId].run.outcome, "graph_updated");
  assert.ok(saved.plan.graphJson.evaluation.warnings.some((w) => w.code === "SOURCE_REVIEW_ONLY"));
  assert.ok(calls > 1);
});

test("text-only replies become a nudge instead of a crashed run", async () => {
  const service = new CivicService(new MemoryStore());
  const plan = await preparedPlan(service);
  const accepted = await service.start("alice", plan.id, {
    requestId: id(),
    expectedRevision: 1,
    intent: "generate",
    message: { id: id(), role: "user", parts: [{ type: "text", text: question }] },
  });
  let calls = 0;
  const quiet: ModelDriver = {
    async decide(): Promise<Decision> {
      calls++;
      return { calls: [], messages: [], text: "plain text, no tool call" };
    },
  };
  // Must not throw: each empty reply costs a turn, then the budget ends the run cleanly.
  await researchWorkflow(service, quiet, retrieval, checkpoint, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.runs[accepted.runId].run.status, "completed");
  assert.equal(saved.runs[accepted.runId].run.outcome, "graph_updated");
  assert.ok(saved.plan.graphJson.evaluation.warnings.some((w) => w.code === "SOURCE_REVIEW_ONLY"));
  assert.ok(calls > 1);
});

test("unverified procedure tasks persist personal completion without granting verified readiness", async () => {
  const { findingsGraph } = await import("../src/modules/civic/findings.ts");
  const service = new CivicService(new MemoryStore());
  const plan = await preparedPlan(service);
  const citation = { sourceId: source.id, excerpt: source.markdown };
  const graph = findingsGraph(plan, { summary: "Synthetic completion test",
    steps: [{ title: "Collect the sample record", description: "Synthetic task.", citation },
      { title: "Submit the sample record", description: "Synthetic dependent task.", citation }],
    dependencies: [{ before: 0, after: 1, citation }], unknowns: [] }, [source]);
  await service.change("alice", plan.id, r => { r.plan.graphJson = evaluate(graph); r.plan.state = "ready"; });
  const stepId = graph.nodes[0].id;
  const nextId = graph.nodes[1].id;
  await assert.rejects(service.state("alice", plan.id, { requestId: id(), expectedRevision: plan.revision,
    operation: { type: "set_step_completed", stepId: nextId, completed: true } }),
    (error: unknown) => (error as { code: string }).code === "PREREQUISITES_INCOMPLETE");
  const saved = await service.state("alice", plan.id, { requestId: id(), expectedRevision: plan.revision,
    operation: { type: "set_step_completed", stepId, completed: true } });
  assert.ok(saved.graphJson.state.completedStepIds.includes(stepId));
  assert.equal(saved.graphJson.evaluation.progress.completed, 1);
  assert.equal(saved.graphJson.evaluation.progress.percent, 50);
  assert.ok(saved.graphJson.evaluation.progress.provisional);
  assert.ok(saved.graphJson.evaluation.steps.every(s => s.readiness === "needs_information"));
  assert.equal(saved.graphJson.evaluation.nextActionIds.length, 0);
  assert.deepEqual(saved.graphJson.evidence, graph.evidence);
  const both = await service.state("alice", plan.id, { requestId: id(), expectedRevision: saved.revision,
    operation: { type: "set_step_completed", stepId: nextId, completed: true } });
  assert.equal(both.graphJson.evaluation.progress.completed, 2);
  const reversed = await service.state("alice", plan.id, { requestId: id(), expectedRevision: both.revision,
    operation: { type: "set_step_completed", stepId, completed: false } });
  assert.equal(reversed.graphJson.evaluation.progress.completed, 0);
  assert.ok(reversed.graphJson.state.completedStepIds.includes(nextId));
  assert.equal(reversed.graphJson.evaluation.steps.find(s => s.stepId === nextId)?.completed, false);
  // Simulate a legacy snapshot whose stored evaluation still says everything
  // is done, even though its prerequisite declaration is absent.
  await service.change("alice", plan.id, record => {
    record.plan.graphJson.evaluation.steps.forEach(step => { step.completed = true; });
    record.plan.graphJson.evaluation.progress.completed = 2;
  });
  assert.equal((await service.get("alice", plan.id)).plan.graphJson.evaluation.progress.completed, 0);
});

test("source-review cards cannot be completed as application tasks", async () => {
  const { sourceReviewGraph } = await import("../src/modules/civic/findings.ts");
  const service = new CivicService(new MemoryStore());
  const plan = await preparedPlan(service);
  const graph = sourceReviewGraph(plan, [source])!;
  assert.ok(graph.nodes.filter(n => n.kind === "step").every(n => !n.actionable));
  assert.equal(graph.edges.length, 0);
  const stepId = graph.nodes.find(n => n.kind === "step")!.id;
  await service.change("alice", plan.id, r => { r.plan.graphJson = evaluate(graph); r.plan.state = "ready"; });
  await assert.rejects(service.state("alice", plan.id, {
    requestId: id(), expectedRevision: 1, operation: { type: "set_step_completed", stepId, completed: true },
  }), (error: unknown) => (error as { code: string }).code === "SOURCE_REVIEW_ONLY");
  const saved = await service.state("alice", plan.id, {
    requestId: id(), expectedRevision: 1, operation: { type: "set_step_completed", stepId, completed: false },
  });
  assert.ok(!saved.graphJson.state.completedStepIds.includes(stepId));
});

test("duplicate tool-call IDs are remapped before history is built", async () => {
  const { dedupeToolCallIds } = await import("../src/modules/civic/agent.ts");
  const messages: ModelMessage[] = [
    {
      role: "assistant",
      content: [
        { type: "tool-call", toolCallId: "dup", toolName: "extractContent", input: { urls: [] } },
        { type: "tool-call", toolCallId: "dup", toolName: "extractContent", input: { urls: [] } },
        { type: "tool-call", toolCallId: "solo", toolName: "searchSites", input: {} },
      ],
    },
  ];
  const calls = [
    { id: "dup", name: "extractContent", input: {} },
    { id: "dup", name: "extractContent", input: {} },
    { id: "solo", name: "searchSites", input: {} },
  ];
  let n = 0;
  const remapped = dedupeToolCallIds(calls, messages, new Set<string>(), () => `fresh-${++n}`);
  assert.equal(remapped, 1);
  assert.equal(new Set(calls.map((c) => c.id)).size, 3);
  const parts = (messages[0] as { content: Array<{ toolCallId?: string }> }).content;
  assert.deepEqual(parts.map((p) => p.toolCallId).sort(), [...calls.map((c) => c.id)].sort());
});

test("configured search budget includes prefetch and stops retrieval during finalisation", async () => {
  const { loadEnv } = await import("../src/config/env.ts");
  const env = loadEnv();
  const service = new CivicService(new MemoryStore());
  const plan = await preparedPlan(service);
  const accepted = await service.start("alice", plan.id, {
    requestId: id(),
    expectedRevision: 1,
    intent: "generate",
    message: { id: id(), role: "user", parts: [{ type: "text", text: question }] },
  });
  let searches = 0;
  let turns = 0;
  let searchesBeforeFinalisation = -1;
  const searching: ModelDriver = {
    async decide(): Promise<Decision> {
      if (turns === env.RESEARCH_MAX_TURNS - 1) searchesBeforeFinalisation = searches;
      turns++;
      const callId = id();
      const input = { query: question, scope: "discover", siteIds: [] };
      return {
        calls: [{ id: callId, name: "searchSites", input }],
        messages: [
          {
            role: "assistant",
            content: [{ type: "tool-call", toolCallId: callId, toolName: "searchSites", input }],
          },
        ],
        text: "",
      };
    },
  };
  await researchWorkflow(
    service,
    searching,
    {
      ...retrieval,
      search: async () => {
        searches++;
        return [{ url: source.url, title: source.title }];
      },
    },
    checkpoint,
    plan.id,
    accepted.runId,
  );
  assert.equal(searches, env.RESEARCH_MAX_SEARCHES);
  assert.equal(searchesBeforeFinalisation, searches);
  assert.equal(turns, env.RESEARCH_MAX_TURNS - 1 + env.RESEARCH_FINALISATION_TURNS);
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.runs[accepted.runId].run.status, "completed");
});

test("synthesized tool messages are dropped so results match uses one-to-one", async () => {
  const { dropInternalToolMessages } = await import("../src/modules/civic/agent.ts");
  const messages: ModelMessage[] = [
    { role: "assistant", content: [{ type: "text", text: "thinking" }] },
    {
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "x",
          toolName: "extractContent",
          output: { type: "text", value: "sdk error" },
        },
      ],
    },
  ];
  const kept = dropInternalToolMessages(messages);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].role, "assistant");
  assert.equal(messages.length, 2);
});
