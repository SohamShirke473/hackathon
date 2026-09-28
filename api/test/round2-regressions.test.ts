import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Graph, PlanList } from "../src/modules/civic/contracts.ts";
import type { Checkpoint } from "../src/modules/civic/worker.ts";

process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "local-test";
process.env.LOG_LEVEL = "fatal";
const { createApp } = await import("../src/app.ts");
const { MemoryStore, retryRead } = await import("../src/modules/civic/store.ts");
const { CivicService } = await import("../src/modules/civic/service.ts");
const { id, parse } = await import("../src/modules/civic/domain.ts");
const { evaluate } = await import("../src/modules/civic/graph.ts");
const { savedCitations } = await import("../src/modules/civic/chat.ts");
const { withRunLifecycle } = await import("../src/modules/civic/run-lifecycle.ts");
const spec = JSON.parse(await readFile(new URL("../../openapi.json", import.meta.url), "utf8"));
const fixture: Graph = spec.components.examples.Graph.value;

function simpleGraph() {
  const graph = structuredClone(fixture);
  const step = graph.nodes.find(n => n.kind === "step")!;
  graph.nodes = [{ ...step, id: "first", conditionId: null }, { ...step, id: "second", conditionId: null }];
  graph.requirementGroups = [];
  graph.edges = [];
  graph.conditions = [];
  graph.questions = [];
  graph.state.completedStepIds = ["first"];
  graph.evaluation.warnings = [];
  return graph;
}

test("task list returns evaluated progress without histories, preserves ownership and pagination", async t => {
  const service = new CivicService(new MemoryStore());
  const first = await service.create("alice", id(), { title: "In progress" });
  await service.change("alice", first.id, r => { r.plan.graphJson = simpleGraph(); r.plan.state = "ready"; });
  await service.create("alice", id(), { title: "Another" });
  await service.create("bob", id(), { title: "Private" });
  const server = createApp({ service, owner: () => "alice" }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/plans`;
  const response = await fetch(base);
  assert.equal(response.status, 200);
  const result = parse<PlanList>("PlanList", await response.json());
  assert.equal(result.data.length, 2);
  const plan = result.data.find(p => p.id === first.id)!;
  assert.equal(plan.progress!.completed, 1);
  assert.equal(plan.progress!.total, 2);
  assert.equal(plan.progress!.percent, 50);
  assert.equal(plan.procedureTitle, fixture.procedure!.title);
  assert.ok(!("graphJson" in plan) && !("runs" in plan));
  const page = parse<PlanList>("PlanList", await (await fetch(`${base}?limit=1`)).json());
  const next = parse<PlanList>("PlanList", await (await fetch(`${base}?limit=1&cursor=${page.pagination.nextCursor}`)).json());
  assert.notEqual(page.data[0].id, next.data[0].id);
  assert.equal(next.pagination.nextCursor, null);
});

test("non-actionable draft steps cannot be marked ready even when they contain a citation", () => {
  const graph = simpleGraph();
  graph.state.completedStepIds = [];
  const step = graph.nodes[0];
  assert.equal(step.kind, "step");
  if (step.kind !== "step") throw new Error("Invalid fixture");
  step.actionable = false;
  const result = evaluate(graph);
  assert.equal(result.evaluation.steps[0].readiness, "needs_information");
  assert.equal(result.evaluation.steps[0].trafficLight, "UNKNOWN");
  assert.ok(!result.evaluation.nextActionIds.includes(step.id));
  step.actionable = true;
  assert.equal(evaluate(graph).evaluation.steps[0].readiness, "ready");
});

test("saved citations resolve exact IDs and URLs without attaching unknown or prefix-matching evidence", () => {
  const evidence = [1, 10].map(n => ({ ...fixture.evidence[0], id: `evidence_${n}`, sourceTitle: `Source ${n}`, sourceUrl: `https://example.invalid/${n}` }));
  const result = savedCitations("See evidence_10, not evidence_999.", evidence);
  assert.deepEqual(result.evidenceIds, ["evidence_10"]);
  assert.match(result.text, /\[Source 10\]\(https:\/\/example.invalid\/10\)/);
  assert.ok(result.text.includes("evidence_999"));
  assert.deepEqual(savedCitations(result.text, evidence), result);
  assert.deepEqual(savedCitations("See https://example.invalid/1", evidence).evidenceIds, ["evidence_1"]);
});

test("old saved chat answers gain source links on read without rewriting the stored plan", async () => {
  const service = new CivicService(new MemoryStore());
  const plan = await service.create("alice", id(), { title: "Existing chat" });
  await service.change("alice", plan.id, r => {
    r.plan.graphJson = simpleGraph();
    r.messages.push({ id: id(), role: "assistant", parts: [{ type: "text", text: `See ${fixture.evidence[0].id}.` }],
      metadata: { runId: id(), createdAt: new Date().toISOString(), completionState: "complete", evidenceIds: [], sourceIds: [] } });
  });
  const before = await service.store.read(plan.id);
  const shown = await service.get("alice", plan.id);
  const message = shown.messages.at(-1)!;
  assert.deepEqual(message.metadata.evidenceIds, [fixture.evidence[0].id]);
  assert.match(JSON.stringify(message.parts), /https:/);
  assert.deepEqual(await service.store.read(plan.id), before);
});

async function activeChat() {
  const service = new CivicService(new MemoryStore());
  const plan = await service.create("alice", id(), { query: "QA" });
  const accepted = await service.start("alice", plan.id, { requestId: id(), expectedRevision: 1,
    intent: "ask", message: { id: id(), role: "user", parts: [{ type: "text", text: "Explain" }] } });
  await service.activate(plan.id, accepted.runId);
  return { service, planId: plan.id, runId: accepted.runId };
}
const checkpoint: Checkpoint = async (_name, task) => task();

test("late worker deliveries skip completed runs and retain the original result", async () => {
  const { service, planId, runId } = await activeChat();
  await service.finish(planId, runId, { outcome: "answer_only", text: "Saved answer" });
  let called = false;
  await withRunLifecycle(service, planId, runId, checkpoint, async () => { called = true; });
  assert.equal(called, false);
  const record = await service.get("alice", planId);
  assert.equal(record.runs[runId].run.status, "completed");
  assert.equal(record.messages.filter(m => m.role === "assistant").length, 1);
});

test("cancellation during a worker step stops normally without leaking a retryable step error", async () => {
  const { service, planId, runId } = await activeChat();
  let stepErrors = 0;
  const durable: Checkpoint = async (_name, task) => {
    try { return await task(); } catch (error) { stepErrors++; throw error; }
  };
  await withRunLifecycle(service, planId, runId, durable, async guarded => {
    await guarded("stream", async () => {
      await service.cancel("alice", planId, runId);
      await service.publishAnswer(planId, runId, "Late token");
    });
    assert.fail("A cancelled run must not continue");
  });
  assert.equal(stepErrors, 0);
  assert.equal((await service.get("alice", planId)).messages.filter(m => m.role === "assistant").length, 0);
});

test("real worker errors remain visible and retryable", async () => {
  const { service, planId, runId } = await activeChat();
  const failure = new Error("Provider failure");
  await assert.rejects(withRunLifecycle(service, planId, runId, checkpoint,
    async guarded => guarded("model", async () => { throw failure; })), error => error === failure);
});

test("transient list read failures recover with bounded retries; other failures are not hidden", async () => {
  let attempts = 0;
  assert.equal(await retryRead(async () => {
    if (++attempts < 3) throw new TypeError("fetch failed");
    return "loaded";
  }), "loaded");
  assert.equal(attempts, 3);
  attempts = 0;
  await assert.rejects(retryRead(async () => { attempts++; throw new TypeError("fetch failed"); }));
  assert.equal(attempts, 3);
  attempts = 0;
  await assert.rejects(retryRead(async () => { attempts++; throw new Error("Invalid query"); }));
  assert.equal(attempts, 1);
});
