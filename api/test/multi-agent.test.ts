import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { ModelDriver, Decision } from "../src/modules/civic/agent.ts";
import type { Retrieval } from "../src/modules/civic/providers.ts";
import type { ExtractedSource } from "../src/modules/civic/graph.ts";
process.env.AUTH_MODE = "local-test";
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "fatal";
process.env.RAG_ENABLED = "false";
const { loadEnv } = await import("../src/config/env.ts");
const { CivicService } = await import("../src/modules/civic/service.ts");
const { MemoryStore } = await import("../src/modules/civic/store.ts");
const { researchWorkflow } = await import("../src/modules/civic/worker.ts");
const { ResearchLedger } = await import("../src/modules/civic/research-ledger.ts");
const { sourcePassages, findingsGraph, retainValidFindings } = await import("../src/modules/civic/findings.ts");
const { draftRoadmap } = await import("../src/modules/civic/draft-roadmap.ts");
const { normalizeResearchReport } = await import("../src/modules/civic/research-types.ts");
const { completionChecks } = await import("../src/modules/civic/completion.ts");
const { id, parse } = await import("../src/modules/civic/domain.ts");
const checkpoint = async <T>(_name: string, task: () => Promise<T>) => task();
const result = (name: string, input: unknown): Decision => ({ calls: [{ id: id(), name, input }], text: "", messages: [] });
export const sampleSource: ExtractedSource = {
  id: "fictional_exa", versionId: "fictional_v1", url: "https://example.com/process", finalUrl: "https://example.com/process",
  title: "Fictional test procedure", markdown: "Fictional test fixture only. First collect the blue form. Then submit the blue form at the demonstration desk. Collecting the blue form is required before submission. This is not real civic guidance.",
  siteId: null, authority: "official", origin: "discovered", provider: "exa", extractionStatus: "partial", partial: true,
  retrievedAt: new Date().toISOString(), publishedAt: null, crawlTime: null, pagesParsed: null, totalPages: null,
  ocrUsed: null, excerpts: [], warnings: ["Fictional test"], error: null,
};
const tasks = ["Process", "Documents", "Exceptions"].map(title => ({ title, question: `Find fictional ${title}`, query: `Fictional ${title}` }));
test("source batches commit once, deduplicate versions, and reject writes after cancellation", async () => {
  const { service, plan, runId } = await prepared("ask");
  await service.activate(plan.id, runId);
  const before = await service.get("alice", plan.id);
  const another = { ...sampleSource, id: "second", versionId: "second_v1" };
  await service.saveSources(plan.id, runId, [sampleSource, another, sampleSource]);
  const saved = await service.get("alice", plan.id);
  assert.equal(saved.version, before.version + 1);
  assert.equal(saved.runs[runId].sources.length, 2);
  assert.equal(saved.runs[runId].run.progress.sourcesExtracted, 2);
  await service.cancel("alice", plan.id, runId);
  await assert.rejects(service.saveSources(plan.id, runId, [sampleSource]), { code: "RUN_INACTIVE" });
});
function scripted(options: { agents?: number; invalid?: boolean; reject?: boolean; followUp?: boolean; saved?: boolean } = {}): ModelDriver {
  return { async decide(messages, _signal, mode) {
    const input = JSON.parse(String(messages[0].content));
    if (mode === "intake") return result("deliverIntakeQuestions", { questions: [] });
    if (mode === "research-plan") return result("delegateResearch", { tasks: options.saved ? [] : tasks.slice(0, options.agents ?? 3), reason: "Cover distinct aspects" });
    if (mode === "research-select") return result("selectReferences", {
      selected: [{ sourceId: options.invalid ? "invented" : input.candidates[0]?.id, reason: "This fictional official page directly answers the assigned question." }], nextQuery: null,
    });
    if (mode === "research-report") {
      const source = input.sources[0];
      return result("reportResearch", { findings: source ? [{ claim: "Collect the blue form before submission.", citations: [{ sourceId: source.id, passageId: source.passages[0].id }] }] : [], unknowns: [], conflicts: [] });
    }
    if (mode === "research-gaps") return result("reviewCoverage", { task: options.followUp ? tasks[0] : null, reason: "Only one material gap" });
    if (mode === "synthesize") {
      const source = input.sources[0];
      const citation = { sourceId: source.id, passageId: source.passages[0].id };
      return result("submitFindings", { summary: "Fictional process", steps: [
        { title: "Collect the blue form", description: "Collect the blue form.", citation },
        { title: "Submit the blue form", description: "Submit at the demonstration desk.", citation },
      ], dependencies: [{ before: 0, after: 1, citation }], unknowns: ["Real-world applicability is not established."] });
    }
    if (mode === "research-answer") {
      const source = input.sources[0];
      return result("deliverResearchAnswer", { answer: "Collect the blue form first. [Source](https://example.com/process)", citations: source ? [{ sourceId: source.id, passageId: source.passages[0].id }] : [] });
    }
    if (mode === "verify") return result("verify", { supported: !options.reject, reasons: options.reject ? ["Unsupported"] : [] });
    throw new Error(`Unexpected mode ${mode}`);
  } };
}
function fakeRetrieval(options: { usage?: number | null; fail?: boolean } = {}) {
  const calls = { searches: 0, previews: 0, extracts: 0, paid: 0, active: 0, peak: 0 };
  const retrieval: Retrieval = {
    registry: async () => [],
    async search() {
      calls.searches++; calls.active++; calls.peak = Math.max(calls.peak, calls.active);
      await delay(30); calls.active--;
      if (options.fail) throw new Error("Search unavailable");
      return [{ url: sampleSource.url, title: sampleSource.title }];
    },
    async preview() { calls.previews++; return [structuredClone(sampleSource)]; },
    async extract(_url, _signal, guard) {
      calls.extracts++;
      assert.ok(calls.previews > 0, "Exa content must precede Firecrawl");
      await guard!.beforeRequest(); calls.paid++;
      await delay(20);
      await guard!.onUsage(options.usage === undefined ? 1 : options.usage);
      return { ...sampleSource, id: "fictional_firecrawl", versionId: "fictional_firecrawl_v1", provider: "firecrawl", partial: false, extractionStatus: "success" };
    },
  };
  return { retrieval, calls };
}
async function prepared(intent: "generate" | "ask" = "generate") {
  const service = new CivicService(new MemoryStore());
  let plan = await service.create("alice", id(), { query: "Research the fictional blue form process" });
  const start = (kind: "generate" | "ask" | "intake") => service.start("alice", plan.id, { requestId: id(), expectedRevision: plan.revision, intent: kind,
    message: { id: id(), role: "user", parts: [{ type: "text", text: plan.originalQuery! }] } });
  if (intent === "generate") {
    const intake = await start("intake");
    await researchWorkflow(service, scripted(), fakeRetrieval().retrieval, checkpoint, plan.id, intake.runId);
    plan = (await service.get("alice", plan.id)).plan;
    plan = await service.intake("alice", plan.id, { requestId: id(), expectedRevision: plan.revision, operation: { type: "confirm" } });
  }
  const accepted = await start(intent);
  return { service, plan, runId: accepted.runId };
}

test("parallel branches select Exa references, deduplicate extraction, and commit a cited verified roadmap", async () => {
  const { service, plan, runId } = await prepared();
  const { retrieval, calls } = fakeRetrieval();
  await researchWorkflow(service, scripted(), retrieval, checkpoint, plan.id, runId);
  const record = await service.get("alice", plan.id);
  assert.equal(calls.peak, 3);
  assert.equal(calls.previews, 1);
  assert.equal(calls.paid, 1);
  assert.equal(record.runs[runId].run.outcome, "graph_updated");
  assert.equal(record.plan.graphJson.nodes.length, 2);
  assert.equal(record.plan.graphJson.edges.length, 1);
  assert.equal(record.runs[runId].research!.tasks.length, 3);
  assert.equal(record.runs[runId].run.progress.research!.firecrawlCreditsReserved, 1);
  parse("Run", record.runs[runId].run);
  assert.ok(record.plan.graphJson.evidence.every(e => sampleSource.markdown.includes(e.excerpt)));
});

test("zero Firecrawl allowance still produces cited results from Exa and never makes a paid request", async t => {
  const env = loadEnv(); const previous = env.FIRECRAWL_MAX_CREDITS_PER_RUN;
  env.FIRECRAWL_MAX_CREDITS_PER_RUN = 0; t.after(() => { env.FIRECRAWL_MAX_CREDITS_PER_RUN = previous; });
  const { service, plan, runId } = await prepared();
  const { retrieval, calls } = fakeRetrieval();
  await researchWorkflow(service, scripted(), retrieval, checkpoint, plan.id, runId);
  const record = await service.get("alice", plan.id);
  assert.equal(calls.paid, 0);
  assert.equal(record.runs[runId].run.outcome, "graph_updated");
  assert.ok(record.runs[runId].research!.firecrawlPaused);
});

test("unknown or unexpectedly high credit usage pauses further Firecrawl requests", async () => {
  for (const usage of [null, 5]) {
    const { service, plan, runId } = await prepared();
    await researchWorkflow(service, scripted(), fakeRetrieval({ usage }).retrieval, checkpoint, plan.id, runId);
    const record = await service.get("alice", plan.id);
    assert.ok(record.runs[runId].research!.firecrawlPaused);
    assert.match(record.runs[runId].research!.notice!, /usage/);
  }
});

test("an invented source selection cannot trigger Firecrawl", async () => {
  const { service, plan, runId } = await prepared();
  const { retrieval, calls } = fakeRetrieval();
  await researchWorkflow(service, scripted({ invalid: true }), retrieval, checkpoint, plan.id, runId);
  assert.equal(calls.paid, 0);
});

test("parallel reservations cannot exceed the shared allowance and replay does not reserve twice", async () => {
  const { service, plan, runId } = await prepared("ask");
  await service.activate(plan.id, runId);
  const env = { ...loadEnv(), FIRECRAWL_MAX_CREDITS_PER_RUN: 1 };
  const ledgers = Array.from({ length: 3 }, () => new ResearchLedger(service, plan.id, runId, env));
  await ledgers[0].init();
  const reservations = await Promise.all(ledgers.map((ledger, i) => ledger.reserveFirecrawl(`https://example.com/${i}`)));
  assert.equal(reservations.filter(Boolean).length, 1);
  assert.equal(await ledgers[0].reserveFirecrawl("https://example.com/0"), false);
  let executions = 0;
  assert.equal(await ledgers[0].operation("saved-model", "model", async () => ++executions), 1);
  assert.equal(await ledgers[1].operation("saved-model", "model", async () => ++executions), 1);
  assert.equal(executions, 1);
});

test("research timeout aborts slow work and leaves a separate finalization window", async () => {
  const { service, plan, runId } = await prepared("ask");
  await service.activate(plan.id, runId);
  // This ledger is for an "ask" run, which is deadlined by RESEARCH_ASK_DEADLINE_MS, not
  // RESEARCH_DEADLINE_MS (that one governs generate/revise runs) — override both so the
  // test exhausts its deadline immediately regardless of which run kind it is.
  const ledger = new ResearchLedger(service, plan.id, runId, {
    ...loadEnv(), RESEARCH_DEADLINE_MS: 50, RESEARCH_ASK_DEADLINE_MS: 50,
  });
  await ledger.init();
  let aborted = false;
  await assert.rejects(ledger.operation("slow", "search", signal => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); });
  })));
  assert.ok(aborted);
  await assert.rejects(ledger.operation("late", "search", async () => []));
  await ledger.finalise();
  assert.equal(await ledger.operation("final", "model", async () => "verified", true), "verified");
});

test("only one gap round runs and failed branches preserve usable sources", async () => {
  const { service, plan, runId } = await prepared();
  await researchWorkflow(service, scripted({ followUp: true }), fakeRetrieval().retrieval, checkpoint, plan.id, runId);
  const record = await service.get("alice", plan.id);
  assert.equal(record.runs[runId].research!.tasks.length, 4);
  assert.equal(record.runs[runId].research!.tasks.filter(t => t.id === "research_gap").length, 1);
});

test("follow-up research is read-only and sufficient saved evidence needs no retrieval", async () => {
  const { service, plan, runId } = await prepared("ask");
  const { retrieval, calls } = fakeRetrieval();
  await researchWorkflow(service, scripted({ agents: 1 }), retrieval, checkpoint, plan.id, runId);
  const record = await service.get("alice", plan.id);
  assert.equal(record.plan.revision, plan.revision);
  assert.equal(record.runs[runId].run.outcome, "answer_only");
  const next = await service.start("alice", plan.id, { requestId: id(), expectedRevision: plan.revision, intent: "ask",
    message: { id: id(), role: "user", parts: [{ type: "text", text: "Explain the same form again" }] } });
  const before = calls.searches;
  await researchWorkflow(service, scripted({ saved: true }), retrieval, checkpoint, plan.id, next.runId);
  assert.equal(calls.searches, before);
});

test("rejected verification preserves a labelled draft with suggested connections and progress", async () => {
  const { service, plan, runId } = await prepared();
  await researchWorkflow(service, scripted({ reject: true }), fakeRetrieval().retrieval, checkpoint, plan.id, runId);
  const record = await service.get("alice", plan.id);
  const graph = record.plan.graphJson;
  assert.ok(graph.evaluation.warnings.some(w => w.code === "DRAFT_PROCEDURE"));
  assert.ok(!graph.evaluation.warnings.some(w => w.code === "SOURCE_REVIEW_ONLY"));
  assert.equal(graph.nodes.length, 2);
  assert.equal(graph.edges.length, 1);
  assert.ok(graph.requirementGroups.every(g => g.classification === "recommended"));
  assert.equal(completionChecks(graph).get(graph.nodes[0].id)!.canComplete, true);
  assert.equal(completionChecks(graph).get(graph.nodes[1].id)!.canComplete, false,
    "A draft confidence label must not bypass displayed workflow order");
});

test("report notes can be missing or structured without dropping valid findings", () => {
  const finding = { claim: "Collect the form", citations: [{ sourceId: sampleSource.id, passageId: sourcePassages(sampleSource)[0].id }] };
  const report = normalizeResearchReport({ findings: [finding, { claim: "malformed" }], conflicts: [{ detail: "Two different fees" }] });
  assert.deepEqual(report.findings, [finding]);
  assert.deepEqual(report.unknowns, []);
  assert.deepEqual(report.conflicts, ["Two different fees"]);
});

test("a verifier outage preserves the proposed roadmap without repeating synthesis", async () => {
  const { service, plan, runId } = await prepared();
  const base = scripted();
  let syntheses = 0;
  const model: ModelDriver = { async decide(messages, signal, mode) {
    if (mode === "synthesize") syntheses++;
    if (mode === "verify") throw new Error("Verifier timed out");
    return base.decide(messages, signal, mode);
  } };
  await researchWorkflow(service, model, fakeRetrieval().retrieval, checkpoint, plan.id, runId);
  const record = await service.get("alice", plan.id);
  assert.equal(record.runs[runId].run.status, "completed");
  assert.equal(record.plan.graphJson.nodes.length, 2);
  assert.equal(record.plan.graphJson.edges.length, 1);
  assert.equal(syntheses, 1);
});

test("drafts keep uncited steps without inventing evidence and discard cyclic connections", async () => {
  const { plan } = await prepared("ask");
  const graph = draftRoadmap(plan, { steps: [
    { title: "Prepare", description: "Prepare an application", citation: { sourceId: "invented", passageId: "invented" } },
    { title: "Submit", description: "Submit the application" },
    { title: "Track", description: "Track its progress" },
  ], dependencies: [{ before: 0, after: 1 }, { before: 1, after: 0 }, { before: 99, after: 2 }] }, [sampleSource]);
  assert.equal(graph.nodes.length, 3);
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.evidence.length, 0);
  assert.ok(graph.edges.every(e => e.evidenceIds.length === 0));
  parse("Graph", graph);
});

test("bad passage references retain the complete proposal as a draft instead of losing the graph", async () => {
  const { service, plan, runId } = await prepared();
  const base = scripted();
  const model: ModelDriver = { async decide(messages, signal, mode) {
    const decision = await base.decide(messages, signal, mode);
    if (mode === "synthesize") {
      const input = decision.calls[0].input as { steps: Array<{ citation: { passageId: string } }> };
      input.steps[1].citation = { ...input.steps[1].citation, passageId: "missing-passage" };
    }
    return decision;
  } };
  await researchWorkflow(service, model, fakeRetrieval().retrieval, checkpoint, plan.id, runId);
  const { plan: saved } = await service.get("alice", plan.id);
  assert.equal(saved.graphJson.nodes.length, 2);
  assert.equal(saved.graphJson.edges.length, 1);
  assert.ok(saved.graphJson.evaluation.warnings.some(w => w.code === "DRAFT_PROCEDURE"));
  assert.equal(saved.graphJson.nodes[1].evidenceIds.length, 0);
});

test("a total research outage still returns an explicitly general draft checklist", async () => {
  const { service, plan, runId } = await prepared();
  const model: ModelDriver = { async decide() { throw new Error("Model unavailable"); } };
  await researchWorkflow(service, model, fakeRetrieval({ fail: true }).retrieval, checkpoint, plan.id, runId);
  const record = await service.get("alice", plan.id);
  assert.equal(record.runs[runId].run.status, "completed");
  assert.equal(record.plan.graphJson.nodes.length, 5);
  assert.equal(record.plan.graphJson.edges.length, 4);
  assert.match(record.plan.graphJson.evaluation.warnings[0].message, /General application checklist/);
  assert.equal(record.plan.graphJson.evidence.length, 0);
});

test("cancellation prevents new reservations and committing a completed answer", async () => {
  const { service, plan, runId } = await prepared("ask");
  await service.activate(plan.id, runId);
  const ledger = new ResearchLedger(service, plan.id, runId, loadEnv());
  await ledger.init();
  await service.cancel("alice", plan.id, runId);
  await assert.rejects(ledger.reserveFirecrawl(sampleSource.url), { code: "RUN_INACTIVE" });
  await assert.rejects(service.finish(plan.id, runId, { outcome: "answer_only", text: "late answer" }), { code: "RUN_INACTIVE" });
});

test("source passage references are stable for saved Exa text", () => {
  const passage = sourcePassages(sampleSource)[0];
  assert.equal(passage.text, sampleSource.markdown);
  assert.equal(sourcePassages(structuredClone(sampleSource))[0].id, passage.id);
});

test("malformed entries are omitted with a warning and dependency indices are remapped safely", async () => {
  const { plan } = await prepared("ask");
  const citation = { sourceId: "mistyped_source_id", passageId: sourcePassages(sampleSource)[0].id };
  const findings = retainValidFindings({ summary: "Test", steps: ["malformed",
    { title: "Collect the blue form", description: "Collect the blue form.", citation },
    { title: "Submit the blue form", description: "Submit at the demonstration desk.", citation },
  ], dependencies: [{ before: 1, after: 2, citation }] });
  const graph = findingsGraph(plan, findings, [sampleSource]);
  assert.equal(graph.nodes.length, 2);
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.edges[0].sourceNodeId, "step_1");
  assert.equal(graph.edges[0].targetStepId, "step_2");
  assert.ok(graph.evidence.every(e => e.sourceId === sampleSource.id));
  assert.match(findings.unknowns.join(" "), /malformed/);
  assert.throws(() => retainValidFindings({ steps: ["uncited prose"] }));
});
