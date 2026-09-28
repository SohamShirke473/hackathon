import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Decision, ModelDriver } from "../src/modules/civic/agent.ts";
import type { ChatInput, Graph, IntakeInput, Plan } from "../src/modules/civic/contracts.ts";
import type { ExtractedSource } from "../src/modules/civic/graph.ts";
process.env.AUTH_MODE = "local-test";
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "fatal";
const { CivicService } = await import("../src/modules/civic/service.ts");
const { MemoryStore } = await import("../src/modules/civic/store.ts");
const { researchWorkflow } = await import("../src/modules/civic/worker.ts");
const { buildResearchBrief } = await import("../src/modules/civic/research-brief.ts");
const { createApp } = await import("../src/app.ts");
const { id, parse } = await import("../src/modules/civic/domain.ts");
const { loadEnv } = await import("../src/config/env.ts");
const { findingsGraph, sourcePassages, sourceReviewGraph } = await import("../src/modules/civic/findings.ts");
const spec = JSON.parse(await readFile(new URL("../../openapi.json", import.meta.url), "utf8"));
const questions = [
  {
    id: "location",
    topic: "location",
    text: "Which city and state?",
    type: "text",
    options: [],
    reason: "Procedures vary by location.",
  },
  {
    id: "stage",
    topic: "stage",
    text: "Has the application been submitted?",
    type: "boolean",
    options: [],
    reason: "The next step depends on this.",
  },
];
function decision(name: string, input: unknown): Decision {
  const callId = id();
  return {
    calls: [{ id: callId, name, input }],
    messages: [
      { role: "assistant", content: [{ type: "tool-call", toolCallId: callId, toolName: name, input }] },
    ],
    text: "",
  };
}
const checkpoint = async <T>(_name: string, task: () => Promise<T>) => task();
const noRetrieval = {
  registry: async () => {
    throw new Error("Intake must not load the registry");
  },
  search: async () => {
    throw new Error("Intake must not search");
  },
  extract: async (): Promise<ExtractedSource> => {
    throw new Error("Intake must not extract");
  },
};
const input = (plan: Plan, intent: ChatInput["intent"]): ChatInput => ({
  requestId: id(),
  expectedRevision: plan.revision,
  intent,
  message: { id: id(), role: "user", parts: [{ type: "text", text: plan.originalQuery ?? plan.title }] },
});
async function prepare(service: InstanceType<typeof CivicService>, output: unknown = { questions }) {
  const plan = await service.create("alice", id(), { query: "Help with passport police verification" });
  const request = input(plan, "intake");
  const accepted = await service.start("alice", plan.id, request);
  let calls = 0;
  const model: ModelDriver = {
    async decide(_messages, _signal, mode) {
      assert.equal(mode, "intake");
      calls++;
      return decision("deliverIntakeQuestions", output);
    },
  };
  await researchWorkflow(service, model, noRetrieval, checkpoint, plan.id, accepted.runId);
  return { plan: (await service.get("alice", plan.id)).plan, request, accepted, calls };
}
async function edit(
  service: InstanceType<typeof CivicService>,
  plan: Plan,
  operation: IntakeInput["operation"],
) {
  return service.intake("alice", plan.id, { requestId: id(), expectedRevision: plan.revision, operation });
}

test("intake persists without retrieval, validates edits, confirms, snapshots and consumes the shared budget", async () => {
  const store = new MemoryStore();
  let service = new CivicService(store);
  const setup = await prepare(service);
  let plan = setup.plan;
  assert.equal(setup.calls, 1);
  assert.equal(plan.state, "draft");
  assert.equal(plan.intake?.intakeTurnsUsed, 1);
  assert.equal((await service.run("alice", plan.id, setup.accepted.runId)).run.outcome, "intake_ready");
  assert.equal((await service.start("alice", plan.id, setup.request)).runId, setup.accepted.runId);
  await assert.rejects(service.start("alice", plan.id, input(plan, "generate")), {
    code: "INTAKE_NOT_CONFIRMED",
  });
  await assert.rejects(service.start("alice", plan.id, input(plan, "intake")), {
    code: "INTAKE_ALREADY_PREPARED",
  });
  await assert.rejects(edit(service, plan, { type: "confirm" }), { code: "INTAKE_INCOMPLETE" });
  await assert.rejects(
    edit(service, plan, { type: "set_answer", questionId: "invented", answer: { status: "unknown" } }),
    { code: "VALIDATION_ERROR" },
  );
  await assert.rejects(
    edit(service, plan, {
      type: "set_answer",
      questionId: "intake_2",
      answer: { status: "answered", value: "yes" },
    }),
    { code: "VALIDATION_ERROR" },
  );
  const operation: IntakeInput = {
    requestId: id(),
    expectedRevision: plan.revision,
    operation: {
      type: "set_answer",
      questionId: "intake_1",
      answer: { status: "answered", value: "Mumbai, Maharashtra" },
    },
  };
  plan = await service.intake("alice", plan.id, operation);
  assert.deepEqual(await service.intake("alice", plan.id, operation), plan);
  await assert.rejects(service.intake("bob", plan.id, operation), { code: "NOT_FOUND" });
  await assert.rejects(service.intake("alice", plan.id, { ...operation, requestId: id() }), {
    code: "REVISION_CONFLICT",
  });
  service = new CivicService(store); // Simulate reload with persisted state.
  plan = (await service.get("alice", plan.id)).plan;
  assert.deepEqual(plan.intake?.answers.intake_1, { status: "answered", value: "Mumbai, Maharashtra" });
  plan = await edit(service, plan, {
    type: "set_answer",
    questionId: "intake_2",
    answer: { status: "unknown" },
  });
  assert.equal(plan.intake?.status, "ready");
  assert.match(plan.intake!.brief!.searchQuery, /Mumbai/);
  assert.equal(plan.intake?.brief?.unknowns.length, 1);
  plan = await edit(service, plan, { type: "confirm" });
  plan = await edit(service, plan, {
    type: "set_additional_context",
    value: "The police have not contacted me.",
  });
  assert.equal(plan.intake?.confirmedAt, null);
  await assert.rejects(service.start("alice", plan.id, input(plan, "generate")), {
    code: "INTAKE_NOT_CONFIRMED",
  });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  await assert.rejects(edit(service, plan, { type: "set_additional_context", value: "Late edit" }), {
    code: "RUN_IN_PROGRESS",
  });
  let searches = 0,
    turns = 0;
  const model: ModelDriver = {
    async decide(messages) {
      const payload = JSON.parse(messages[0].content as string);
      assert.equal(payload.remainingResearchTurns, loadEnv().RESEARCH_MAX_TURNS - 1);
      assert.match(payload.researchBrief.renderedText, /Mumbai/);
      turns++;
      return decision("searchSites", { query: "Passport Mumbai", scope: "discover", siteIds: [] });
    },
  };
  await researchWorkflow(
    service,
    model,
    {
      registry: async () => [],
      search: async (query) => {
        if (!searches) assert.match(query, /Mumbai/);
        searches++;
        return [];
      },
      extract: noRetrieval.extract,
    },
    checkpoint,
    plan.id,
    accepted.runId,
  );
  assert.equal(turns + setup.calls, loadEnv().RESEARCH_MAX_TURNS + loadEnv().RESEARCH_FINALISATION_TURNS);
  assert.equal(searches, loadEnv().RESEARCH_MAX_SEARCHES);
  assert.equal(
    (await service.get("alice", plan.id)).runs[accepted.runId].researchBrief?.renderedText,
    plan.intake?.brief?.renderedText,
  );
});

test("invalid intake output and a lost reserved call recover with a free form", async () => {
  const service = new CivicService(new MemoryStore());
  const bad = await prepare(service, { questions: [{ malformed: true }] });
  assert.equal(bad.calls, 1);
  assert.ok(bad.plan.intake!.questions.length > 0);
  const plan = await service.create("alice", id(), { query: "Shop registration" });
  const accepted = await service.start("alice", plan.id, input(plan, "intake"));
  await service.activate(plan.id, accepted.runId);
  assert.equal(await service.reserveIntakeCall(plan.id, accepted.runId), true);
  let extraCalls = 0;
  await researchWorkflow(
    service,
    {
      async decide() {
        extraCalls++;
        throw new Error("Must not repeat");
      },
    },
    noRetrieval,
    checkpoint,
    plan.id,
    accepted.runId,
  );
  assert.equal(extraCalls, 0);
  assert.equal((await service.get("alice", plan.id)).plan.intake?.intakeTurnsUsed, 1);
});

test("cancelled intake cannot commit and resuming a reserved intake does not spend another turn", async () => {
  const service = new CivicService(new MemoryStore());
  let plan = await service.create("alice", id(), { query: "Shop registration" });
  const accepted = await service.start("alice", plan.id, input(plan, "intake"));
  await assert.rejects(
    researchWorkflow(
      service,
      {
        async decide() {
          await service.cancel("alice", plan.id, accepted.runId);
          return decision("deliverIntakeQuestions", { questions });
        },
      },
      noRetrieval,
      checkpoint,
      plan.id,
      accepted.runId,
    ),
    { code: "RUN_INACTIVE" },
  );
  plan = (await service.get("alice", plan.id)).plan;
  assert.equal(plan.intake?.status, "failed");
  const resumed = await service.start("alice", plan.id, input(plan, "intake"));
  await researchWorkflow(
    service,
    {
      async decide() {
        throw new Error("No extra call permitted");
      },
    },
    noRetrieval,
    checkpoint,
    plan.id,
    resumed.runId,
  );
  assert.equal((await service.get("alice", plan.id)).plan.intake?.status, "questions_ready");
});

test("zero-question intake still requires confirmation and long search inputs preserve location", async () => {
  const service = new CivicService(new MemoryStore());
  const { plan } = await prepare(service, { questions: [] });
  assert.equal(plan.intake?.status, "ready");
  await assert.rejects(service.start("alice", plan.id, input(plan, "generate")), {
    code: "INTAKE_NOT_CONFIRMED",
  });
  const intake = structuredClone(plan.intake!);
  intake.questions = [
    { id: "city", topic: "location", text: "City?", type: "text", options: [], reason: "Scope" },
  ];
  intake.answers = { city: { status: "answered", value: "Mumbai" } };
  const brief = buildResearchBrief("A long request ".repeat(100), intake);
  assert.ok(brief.searchQuery.length <= 500);
  assert.match(brief.searchQuery, /Mumbai/);
  assert.throws(() => buildResearchBrief("x".repeat(8000), intake), { code: "BRIEF_TOO_LONG" });
});

test("finalisation can commit a grounded partial graph and carry exact intake answers into conditions", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service);
  plan = await edit(service, plan, {
    type: "set_answer",
    questionId: "intake_1",
    answer: { status: "answered", value: "Mumbai" },
  });
  plan = await edit(service, plan, {
    type: "set_answer",
    questionId: "intake_2",
    answer: { status: "answered", value: false },
  });
  plan = await edit(service, plan, { type: "confirm" });
  const g = structuredClone(spec.components.examples.Graph.value) as Graph;
  g.dataMode = "research";
  g.procedure!.status = "research";
  g.evidence[0].sourceType = "official";
  g.evaluation.warnings = [
    { code: "RESEARCH_NOT_REVIEWED", message: "Synthetic test research", nodeIds: [], evidenceIds: [] },
  ];
  g.questions.push(
    ...plan.intake!.questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      options: q.options,
      evidenceIds: [],
      why: {
        status: "unknown" as const,
        text: null,
        conditionIds: [],
        requirementGroupIds: [],
        evidenceIds: [],
        reviewedAt: null,
      },
    })),
  );
  const ev = g.evidence[0];
  const source: ExtractedSource = {
    id: ev.sourceId,
    versionId: ev.sourceVersionId,
    url: ev.sourceUrl,
    finalUrl: ev.sourceUrl,
    title: ev.sourceTitle,
    markdown: ev.excerpt,
    siteId: null,
    origin: "discovered",
    authority: "official",
    provider: "firecrawl",
    extractionStatus: "success",
    retrievedAt: ev.fetchedAt,
    publishedAt: null,
    crawlTime: null,
    partial: false,
    pagesParsed: null,
    totalPages: null,
    ocrUsed: null,
    excerpts: [],
    warnings: [],
    error: null,
  };
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  let turns = 0;
  await researchWorkflow(
    service,
    {
      async decide(_messages, _signal, mode) {
        if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
        if (turns++ < loadEnv().RESEARCH_MAX_TURNS - 1) return { calls: [], messages: [], text: "" };
        return decision("submitRoadmap", g);
      },
    },
    {
      registry: async () => [],
      search: async () => [{ url: source.url, title: source.title }],
      extract: async () => source,
    },
    checkpoint,
    plan.id,
    accepted.runId,
  );
  const saved = (await service.get("alice", plan.id)).plan;
  assert.equal(saved.state, "ready");
  assert.equal(saved.graphJson.state.answers.intake_1, "Mumbai");
  assert.equal(saved.graphJson.state.answers.intake_2, false);
  assert.ok(saved.graphJson.evaluation.warnings.some((w) => w.code === "PARTIAL_RESEARCH"));
  assert.ok(saved.graphJson.evaluation.steps.every((step) => step.trafficLight !== "READY"));
  parse("Plan", saved);
});

test("intake HTTP contract enforces ownership and keeps answers out of plan summaries", async (t) => {
  const service = new CivicService(new MemoryStore());
  const { plan } = await prepare(service, { questions: [] });
  const app = createApp({ service, owner: (req) => req.header("X-Test-Owner") ?? "alice" });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/plans`;
  const payload = { requestId: id(), expectedRevision: plan.revision, operation: { type: "confirm" } };
  const send = (owner: string, body = payload) =>
    fetch(`${base}/${plan.id}/intake`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Test-Owner": owner },
      body: JSON.stringify(body),
    });
  assert.equal((await send("bob")).status, 404);
  const result = await send("alice");
  assert.equal(result.status, 200);
  parse("Plan", await result.json());
  assert.equal((await send("alice")).status, 200);
  assert.equal((await send("alice", { ...payload, requestId: id() })).status, 409);
  const list = (await (await fetch(base)).json()) as { data: Record<string, unknown>[] };
  assert.ok(!Object.hasOwn(list.data[0], "intake"));
  parse("PlanList", list);
});

function findingSource(): ExtractedSource {
  return {
    id: "source_test",
    versionId: "version_test",
    url: "https://example.gov.in/process",
    finalUrl: "https://example.gov.in/process",
    title: "Test source",
    markdown: "Submit the application online. After submission, check its status.",
    siteId: null,
    origin: "discovered",
    authority: "official",
    provider: "firecrawl",
    extractionStatus: "success",
    retrievedAt: new Date().toISOString(),
    publishedAt: null,
    crawlTime: null,
    partial: false,
    pagesParsed: null,
    totalPages: null,
    ocrUsed: null,
    excerpts: [],
    warnings: [],
    error: null,
  };
}
const finding = () => ({
  summary: "Submit the application online and check its status after submission.",
  steps: [
    {
      title: "Submit application",
      description: "Submit the application online.",
      citation: { sourceId: "source_test", excerpt: "Submit the application online." },
    },
    {
      title: "Check status",
      description: "After submission, check its status.",
      citation: { sourceId: "source_test", excerpt: "After submission, check its status." },
    },
  ],
  dependencies: [
    {
      before: 0,
      after: 1,
      citation: { sourceId: "source_test", excerpt: "After submission, check its status." },
    },
  ],
  unknowns: ["Documents and fees are not verified."],
});

test("RAG evidence reaches the model and graph with no speculative web calls; replay reuses lookup", async () => {
  const env = loadEnv(); const previous = env.RAG_ENABLED; env.RAG_ENABLED = true;
  try {
    const service = new CivicService(new MemoryStore());
    let { plan } = await prepare(service, { questions: [] });
    plan = await edit(service, plan, { type: "confirm" });
    const accepted = await service.start("alice", plan.id, input(plan, "generate"));
    const source = findingSource();
    const passage = sourcePassages(source)[0];
    source.excerpts = [{ id: passage.id, text: passage.text, section: null, page: null }];
    let lookups = 0;
    const retrieval = {
      registry: async () => [],
      search: async () => { throw new Error("RAG hit should avoid speculative searches"); },
      extract: async (): Promise<ExtractedSource> => { throw new Error("No extraction needed"); },
      searchKnowledge: async () => { lookups++; return { sources: [source], matches: [{
        sourceId: source.id, passageId: passage.id, text: passage.text, similarity: 0.9,
      }] }; },
    };
    const model: ModelDriver = { decide: async (messages, _signal, mode) => {
      if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
      assert.match(JSON.stringify(messages), /initialKnowledge/);
      assert.match(JSON.stringify(messages), new RegExp(passage.id));
      return decision("submitFindings", finding());
    } };
    const memo = new Map<string, unknown>();
    const durable = async <T>(key: string, task: () => Promise<T>): Promise<T> => {
      if (!memo.has(key)) memo.set(key, structuredClone(await task()));
      return structuredClone(memo.get(key)) as T;
    };
    await researchWorkflow(service, model, retrieval, durable, plan.id, accepted.runId);
    await researchWorkflow(service, model, retrieval, durable, plan.id, accepted.runId);
    assert.equal(lookups, 1);
    const result = await service.get("alice", plan.id);
    assert.equal(result.plan.graphJson.nodes.length, 2);
    assert.equal(result.plan.graphJson.edges.length, 1);
    assert.ok(result.plan.graphJson.evidence.every(e => source.markdown.includes(e.excerpt)));
  } finally { env.RAG_ENABLED = previous; }
});

test("RAG outage falls back to the existing web research pipeline", async () => {
  const env = loadEnv(); const previous = env.RAG_ENABLED; env.RAG_ENABLED = true;
  try {
    const service = new CivicService(new MemoryStore());
    let { plan } = await prepare(service, { questions: [] });
    plan = await edit(service, plan, { type: "confirm" });
    const accepted = await service.start("alice", plan.id, input(plan, "generate"));
    let searches = 0, extractions = 0;
    await researchWorkflow(service, { decide: async (_messages, _signal, mode) => mode === "verify"
      ? decision("verify", { supported: true, reasons: [] }) : decision("submitFindings", finding()) }, {
      registry: async () => [],
      searchKnowledge: async () => { throw new Error("Vector database unavailable"); },
      search: async () => { searches++; return [{ url: findingSource().url, title: "Synthetic source" }]; },
      extract: async () => { extractions++; return findingSource(); },
    }, checkpoint, plan.id, accepted.runId);
    assert.ok(searches > 0); assert.equal(extractions, 1);
    assert.equal((await service.get("alice", plan.id)).plan.graphJson.nodes.length, 2);
  } finally { env.RAG_ENABLED = previous; }
});

test("agent RAG tool is bounded, closes during finalisation and preserves a partial graph", async () => {
  const env = loadEnv(); const previous = env.RAG_ENABLED; env.RAG_ENABLED = true;
  try {
    const service = new CivicService(new MemoryStore());
    let { plan } = await prepare(service, { questions: [] });
    plan = await edit(service, plan, { type: "confirm" });
    const accepted = await service.start("alice", plan.id, input(plan, "generate"));
    let lookups = 0;
    await researchWorkflow(service, {
      decide: async () => decision("searchKnowledge", { query: "Missing document requirements" }),
    }, {
      registry: async () => [], search: async () => [], extract: async () => findingSource(),
      searchKnowledge: async () => {
        lookups++;
        const source = findingSource(), passage = sourcePassages(source)[0];
        return { sources: [source], matches: [{ sourceId: source.id, passageId: passage.id, text: passage.text, similarity: 0.8 }] };
      },
    }, checkpoint, plan.id, accepted.runId);
    assert.equal(lookups, env.RAG_MAX_LOOKUPS);
    assert.ok((await service.get("alice", plan.id)).plan.graphJson.nodes.length > 0);
  } finally { env.RAG_ENABLED = previous; }
});

test("compact findings retain exact-cited steps and omit fabricated quotations and dependencies", async () => {
  const service = new CivicService(new MemoryStore());
  const { plan } = await prepare(service, { questions: [] });
  const graph = findingsGraph(plan, finding(), [findingSource()]);
  parse("Graph", graph);
  assert.equal(graph.nodes.length, 2);
  assert.equal(graph.edges.length, 1);
  assert.ok(graph.nodes.every((n) => n.kind === "step" && n.fee.amount === null && !n.actionable));
  const invalid = finding();
  invalid.steps[0].citation.excerpt = "An invented fee is required.";
  const partial = findingsGraph(plan, invalid, [findingSource()]);
  assert.deepEqual(partial.nodes.map((node) => node.id), ["step_2"]);
  assert.equal(partial.edges.length, 0);
  assert.equal(partial.evidence.length, 1);
  invalid.steps[1].citation.excerpt = "Another fabricated quote.";
  assert.throws(() => findingsGraph(plan, invalid, [findingSource()]));
  invalid.steps[1].citation.excerpt = "After submission, check its status.";
  invalid.steps[0].citation.excerpt = "Submit the application online.";
  invalid.dependencies[0].after = 20;
  assert.equal(findingsGraph(plan, invalid, [findingSource()]).edges.length, 0);
  assert.equal(sourceReviewGraph(plan, []), null);
});

test("no supported actions is a valid model response but cannot become a procedure graph", async () => {
  const { findingsSchema } = await import("../src/modules/civic/findings.ts");
  const findings = findingsSchema.parse({ summary: "Only resource information was available.",
    steps: [], dependencies: [], unknowns: ["Applicant actions could not be established."] });
  const service = new CivicService(new MemoryStore());
  const { plan } = await prepare(service, { questions: [] });
  assert.throws(() => findingsGraph(plan, findings, [findingSource()]), /No findings have exact source quotations/);
  const fallback = sourceReviewGraph(plan, [findingSource()])!;
  assert.ok(fallback.evaluation.warnings.some(w => w.code === "SOURCE_REVIEW_ONLY"));
  assert.equal(fallback.edges.length, 0);
  assert.ok(fallback.nodes.every(n => n.kind === "step" && !n.actionable));
});

test("partial findings send only retained claims to verification and the final result", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  await service.saveSource(plan.id, accepted.runId, findingSource());
  const partial = finding();
  partial.summary = "Invented fee is required.";
  partial.steps[0].description = "Invented fee is required.";
  partial.steps[0].citation.excerpt = "Invented fee is required.";
  await researchWorkflow(service, {
    async decide(messages, _signal, mode) {
      if (mode === "verify") {
        assert.ok(!JSON.stringify(messages).includes("Invented fee"));
        return decision("verify", { supported: true, reasons: [] });
      }
      return decision("submitFindings", partial);
    },
  }, noRetrieval, checkpoint, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.plan.state, "ready");
  assert.equal(saved.plan.graphJson.nodes.length, 1);
  assert.equal(saved.plan.graphJson.edges.length, 0);
  assert.ok(!JSON.stringify(saved.messages.at(-1)).includes("Invented fee"));
});

test("saved research retries synthesize directly, verify, and replay without retrieval or duplicate commits", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const old = await service.start("alice", plan.id, input(plan, "generate"));
  await service.saveSource(plan.id, old.runId, findingSource());
  await service.finish(plan.id, old.runId, {
    outcome: "insufficient_evidence",
    text: "Previous summary only.",
  });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  assert.equal((await service.get("alice", plan.id)).runs[accepted.runId].sources.length, 1);
  const modes: string[] = [];
  const model: ModelDriver = {
    async decide(_messages, _signal, mode) {
      modes.push(mode!);
      if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
      const result = decision("submitFindings", finding());
      result.calls.unshift(...decision("submitFindings", { invalid: true }).calls);
      result.calls.push(...decision("submitFindings", finding()).calls);
      return result;
    },
  };
  const memo = new Map<string, unknown>();
  const durable = async <T>(name: string, task: () => Promise<T>): Promise<T> => {
    if (!memo.has(name)) memo.set(name, structuredClone(await task()));
    return structuredClone(memo.get(name)) as T;
  };
  await researchWorkflow(service, model, noRetrieval, durable, plan.id, accepted.runId);
  await researchWorkflow(service, model, noRetrieval, durable, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.deepEqual(modes, ["synthesize", "verify"]);
  assert.equal(saved.plan.state, "ready");
  assert.equal(saved.plan.graphJson.edges.length, 1);
  assert.equal(saved.messages.at(-1)?.parts[0].type, "text");
  assert.equal(saved.runs[accepted.runId].events.filter((e) => e.type === "graph").length, 1);
  assert.ok(saved.plan.graphJson.evaluation.steps.every((s) => s.trafficLight !== "READY"));
});

test("failed grounding preserves a source-review graph without presenting invented steps", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  await service.saveSource(plan.id, accepted.runId, findingSource());
  let attempts = 0;
  await researchWorkflow(
    service,
    {
      async decide(_m, _s, mode) {
        if (mode === "verify")
          return decision("verify", { supported: false, reasons: ["Unsupported instruction"] });
        attempts++;
        return decision("submitFindings", finding());
      },
    },
    noRetrieval,
    checkpoint,
    plan.id,
    accepted.runId,
  );
  const saved = await service.get("alice", plan.id);
  assert.equal(attempts, loadEnv().RESEARCH_FINALISATION_TURNS);
  assert.equal(saved.runs[accepted.runId].run.outcome, "graph_updated");
  assert.ok(saved.plan.graphJson.evaluation.warnings.some((w) => w.code === "SOURCE_REVIEW_ONLY"));
  assert.equal(saved.plan.graphJson.edges.length, 0);
  assert.equal(saved.plan.graphJson.nodes[0].description, findingSource().markdown);
});

test("changing the confirmed brief prevents reuse of a previous failed research attempt", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const old = await service.start("alice", plan.id, input(plan, "generate"));
  await service.saveSource(plan.id, old.runId, findingSource());
  await service.finish(plan.id, old.runId, { outcome: "insufficient_evidence", text: "Previous result." });
  plan = await edit(service, plan, { type: "set_additional_context", value: "Different service scope." });
  plan = await edit(service, plan, { type: "confirm" });
  const next = await service.start("alice", plan.id, input(plan, "generate"));
  assert.equal((await service.get("alice", plan.id)).runs[next.runId].sources.length, 0);
});

test("two initial extracts still allow research to find missing prerequisite evidence", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  const first = findingSource();
  const second = { ...first, id: "source_second", url: "https://example.gov.in/visit" };
  const modes: Array<string | undefined> = [];
  let searches = 0;
  await researchWorkflow(service, {
    async decide(_messages, _signal, mode) {
      modes.push(mode);
      if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
      if (modes.length === 1) return decision("searchSites", {
        query: "official prerequisite instructions", scope: "discover", siteIds: [],
      });
      return decision("submitFindings", finding());
    },
  }, {
    registry: async () => [{ slug: "official", url: "https://example.gov.in", authority: "official", description: "Official procedures" }],
    search: async (_query, domains) => {
      searches++;
      const source = domains.length ? first : second;
      return [{ url: source.url, title: source.title }];
    },
    extract: async (url) => url === first.url ? first : { ...second, finalUrl: second.url },
  }, checkpoint, plan.id, accepted.runId);
  assert.equal(searches, 3);
  assert.deepEqual(modes, ["research", "research", "verify"]);
  assert.equal((await service.get("alice", plan.id)).plan.graphJson.edges.length, 1);
});

test("an unconnected findings graph gets one bounded connection repair with cited edges", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  await service.saveSource(plan.id, accepted.runId, findingSource());
  let attempts = 0;
  await researchWorkflow(service, {
    async decide(messages, _signal, mode) {
      if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
      const result = finding();
      if (attempts++ === 0) result.dependencies = [];
      else assert.match(JSON.stringify(messages), /contains no dependencies/);
      return decision("submitFindings", result);
    },
  }, noRetrieval, checkpoint, plan.id, accepted.runId);
  assert.equal(attempts, 2);
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.plan.graphJson.edges.length, 1);
  assert.equal(saved.runs[accepted.runId].run.outcome, "graph_updated");
});

test("connection repair never forces an unsupported arrow or repeats indefinitely", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  await service.saveSource(plan.id, accepted.runId, findingSource());
  let attempts = 0;
  await researchWorkflow(service, {
    async decide(_messages, _signal, mode) {
      if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
      attempts++;
      const result = finding();
      result.dependencies = [];
      result.unknowns = ["No prerequisite relation has been verified."];
      return decision("submitFindings", result);
    },
  }, noRetrieval, checkpoint, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(attempts, 2);
  assert.equal(saved.plan.state, "ready");
  assert.equal(saved.plan.graphJson.nodes.length, 2);
  assert.equal(saved.plan.graphJson.edges.length, 0);
  assert.ok(saved.plan.graphJson.evaluation.warnings.some(w => w.message.includes("No prerequisite")));
});

test("passage citations copy exact server text and reject unknown or cross-source IDs", async () => {
  const service = new CivicService(new MemoryStore());
  const { plan } = await prepare(service, { questions: [] });
  const source = { ...findingSource(), markdown: "**Submit** the application.\n\nAfter submission, check its status." };
  const passages = sourcePassages(source);
  const input = finding();
  const selected = {
    ...input,
    steps: input.steps.map(step => ({ ...step, citation: { sourceId: source.id, passageId: passages[0].id } })),
    dependencies: input.dependencies.map(dep => ({ ...dep, citation: { sourceId: source.id, passageId: passages[0].id } })),
  };
  const graph = findingsGraph(plan, selected, [source]);
  assert.equal(graph.nodes.length, 2);
  assert.equal(graph.edges.length, 1);
  assert.ok(graph.evidence.every(ev => ev.excerpt === source.markdown));
  assert.deepEqual(passages, sourcePassages(source));
  const other = { ...source, id: "other_source" };
  selected.steps.forEach(step => { step.citation.passageId = sourcePassages(other)[0].id; });
  assert.throws(() => findingsGraph(plan, selected, [source, other]));
  const long = { ...source, markdown: (source.markdown + "\n\n").repeat(80) };
  const bounded = sourcePassages(long, 2400);
  assert.ok(bounded.length > 1);
  assert.ok(bounded.every(p => p.text.length <= 1100 && long.markdown.includes(p.text)));
  assert.ok(bounded.reduce((n,p) => n + p.text.length,0) <= 2400);
});

test("a one-step survivor triggers passage-based coverage recovery and stays replay-safe", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  const source = findingSource();
  await service.saveSource(plan.id, accepted.runId, source);
  let attempts = 0;
  const model: ModelDriver = {
    async decide(messages, _signal, mode) {
      if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
      if (attempts++ === 0) {
        const broken = finding();
        broken.steps[0].citation.excerpt = "Incorrectly formatted quotation";
        return decision("submitFindings", broken);
      }
      const payload = JSON.parse(messages[0].content as string);
      assert.match(payload.feedback, /Recover the incomplete roadmap/);
      assert.equal(payload.sources[0].passages[0].text, source.markdown);
      const ref = { sourceId: source.id, passageId: payload.sources[0].passages[0].id };
      const repaired = finding();
      return decision("submitFindings", {
        ...repaired,
        steps: repaired.steps.map(step => ({ ...step, citation: ref })),
        dependencies: repaired.dependencies.map(dep => ({ ...dep, citation: ref })),
      });
    },
  };
  const memo = new Map<string, unknown>();
  const durable = async <T>(key: string, task: () => Promise<T>): Promise<T> => {
    if (!memo.has(key)) memo.set(key, structuredClone(await task()));
    return structuredClone(memo.get(key)) as T;
  };
  await researchWorkflow(service, model, noRetrieval, durable, plan.id, accepted.runId);
  await researchWorkflow(service, model, noRetrieval, durable, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(attempts, 2);
  assert.equal(saved.plan.graphJson.nodes.length, 2);
  assert.equal(saved.plan.graphJson.edges.length, 1);
  assert.equal(saved.runs[accepted.runId].events.filter(e => e.type === "graph").length, 1);
});

test("failed coverage repair preserves the previously verified partial graph", async () => {
  const service = new CivicService(new MemoryStore());
  let { plan } = await prepare(service, { questions: [] });
  plan = await edit(service, plan, { type: "confirm" });
  const accepted = await service.start("alice", plan.id, input(plan, "generate"));
  await service.saveSource(plan.id, accepted.runId, findingSource());
  let attempts = 0;
  await researchWorkflow(service, {
    async decide(_messages, _signal, mode) {
      if (mode === "verify") return decision("verify", { supported: true, reasons: [] });
      if (attempts++ > 0) return { calls: [], messages: [], text: "" };
      const partial = finding();
      partial.steps[0].citation.excerpt = "Invalid quotation";
      return decision("submitFindings", partial);
    },
  }, noRetrieval, checkpoint, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.plan.graphJson.nodes.length, 1);
  assert.equal(saved.plan.graphJson.nodes[0].title, "Check status");
  assert.ok(!saved.plan.graphJson.evaluation.warnings.some(w=>w.code === "SOURCE_REVIEW_ONLY"));
  assert.ok(saved.plan.graphJson.evaluation.warnings.some(w=>w.code === "CITATIONS_DROPPED"));
});
