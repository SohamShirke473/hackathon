import { test } from "node:test";
import assert from "node:assert/strict";
import type { ExtractedSource } from "../src/modules/civic/graph.ts";
import type { ModelDriver } from "../src/modules/civic/agent.ts";
import { CivicService } from "../src/modules/civic/service.ts";
import { MemoryStore } from "../src/modules/civic/store.ts";
import { id } from "../src/modules/civic/domain.ts";
import { draftRoadmap } from "../src/modules/civic/draft-roadmap.ts";
import { findingsGraph } from "../src/modules/civic/findings.ts";
import { completionChecks } from "../src/modules/civic/completion.ts";
import { evaluate, validateGraph } from "../src/modules/civic/graph.ts";
process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "local-test";
process.env.LOG_LEVEL = "fatal";
const { refreshDocuments } = await import("../src/modules/civic/documents.ts");

const source: ExtractedSource = {
  id: "fixture", versionId: "v1", url: "https://example.invalid/fixture", finalUrl: null,
  title: "Fictional test process", markdown: "Fictional process only. Prepare first, then submit. Submit either the blue form or the green form. Tracking requires no documents.",
  siteId: null, authority: "official", origin: "discovered", provider: "exa", extractionStatus: "success", partial: false,
  retrievedAt: "2026-09-28T00:00:00Z", publishedAt: null, crawlTime: null, pagesParsed: null, totalPages: null,
  ocrUsed: null, excerpts: [], warnings: [], error: null,
};
const citation = { sourceId: source.id, excerpt: source.markdown };
const documents = [{ mode: "any", classification: "required", items: [
  { title: "Blue form", description: "Either blue or green", citation },
  { title: "Green form", description: "Either blue or green", citation },
] }];
const proposal = () => ({ summary: "Synthetic workflow", steps: [
  { title: "Prepare", description: "Prepare first", citation },
  { title: "Submit", description: "Submit next", citation, documentGroups: documents },
], dependencies: [{ before: 0, after: 1, citation }], unknowns: [] });
async function fixture(withDocuments = false) {
  const service = new CivicService(new MemoryStore());
  const plan = await service.create("alice", id(), { title: "Synthetic QA" });
  const input = proposal();
  if (!withDocuments) input.steps[1].documentGroups = [];
  const graph = draftRoadmap(plan, input, [source]);
  await service.change("alice", plan.id, r => {
    r.plan.graphJson = evaluate(graph); r.plan.state = "ready";
    r.sourcesByRevision[String(r.plan.revision)] = [source];
  });
  return { service, plan: (await service.get("alice", plan.id)).plan };
}
test("saved draft arrows enforce API locks, reload, unlock and undo without erasing declarations", async () => {
  const { service, plan } = await fixture();
  const mutate = async (stepId: string, completed: boolean) => {
    const current = (await service.get("alice", plan.id)).plan;
    return service.state("alice", plan.id, { requestId: id(), expectedRevision: current.revision,
      operation: { type: "set_step_completed", stepId, completed } });
  };
  await assert.rejects(mutate("draft_step_2", true), { code: "PREREQUISITES_INCOMPLETE" });
  await mutate("draft_step_1", true);
  assert.equal((await mutate("draft_step_2", true)).graphJson.evaluation.progress.completed, 2);
  const undone = await mutate("draft_step_1", false);
  assert.equal(undone.graphJson.evaluation.progress.completed, 0);
  assert.deepEqual(undone.graphJson.state.completedStepIds, ["draft_step_2"]);
  const reopened = (await service.get("alice", plan.id)).plan;
  assert.equal(completionChecks(reopened.graphJson).get("draft_step_2")!.canComplete, false);
});
test("draft branch and join order stays branched instead of adding sequential restrictions", async () => {
  const { plan } = await fixture();
  const graph = draftRoadmap(plan, { steps: ["start", "left", "right", "finish"].map(title => ({ title, description: title })),
    dependencies: [{ before: 0, after: 1 }, { before: 0, after: 2 }, { before: 1, after: 3 }, { before: 2, after: 3 }] }, []);
  assert.equal(graph.edges.length, 4);
  graph.state.completedStepIds = ["draft_step_1"];
  const checks = completionChecks(graph);
  assert.ok(checks.get("draft_step_2")!.canComplete && checks.get("draft_step_3")!.canComplete);
  assert.equal(checks.get("draft_step_4")!.canComplete, false);
});
test("document alternatives survive findings, draft fallback and serialization with exact evidence", async () => {
  const { plan } = await fixture();
  for (const build of [findingsGraph, draftRoadmap]) {
    const graph = validateGraph(JSON.parse(JSON.stringify(build(plan, proposal(), [source]))), [source]);
    const steps = graph.nodes.filter(n => n.kind === "step");
    const docs = graph.nodes.filter(n => n.kind === "requirement");
    assert.equal(docs.length, 2);
    graph.state.completedStepIds = [steps[0].id];
    assert.equal(completionChecks(graph).get(steps[1].id)!.canComplete, false);
    graph.state.declaredRequirementIds = [docs[1].id];
    assert.equal(completionChecks(graph).get(steps[1].id)!.canComplete, true);
    assert.ok(docs.every(d => graph.evidence.some(e => d.evidenceIds.includes(e.id))));
  }
});
test("a bad document alternative cannot collapse OR into a mandatory remaining document", async () => {
  const { plan } = await fixture();
  const input = structuredClone(proposal());
  input.steps[1].documentGroups![0].items[1].citation = { sourceId: source.id, excerpt: "invented passage" };
  const graph = findingsGraph(plan, input, [source]);
  assert.equal(graph.nodes.filter(n => n.kind === "requirement").length, 0);
});
test("no-documents state requires an exact citation and survives draft fallback", async () => {
  const { plan } = await fixture();
  const input = { summary: "Track", steps: [{ title: "Track", description: "Track outcome", citation, noDocumentsCitation: citation }], dependencies: [], unknowns: [] };
  const graph = draftRoadmap(plan, input, [source]);
  assert.ok(graph.evaluation.warnings.some(w => w.code === "NO_DOCUMENTS_REQUIRED" && w.evidenceIds.length));
  input.steps[0].noDocumentsCitation = { sourceId: source.id, excerpt: "invented" };
  assert.ok(!draftRoadmap(plan, input, [source]).evaluation.warnings.some(w => w.code === "NO_DOCUMENTS_REQUIRED"));
});
const model = (supported = true): ModelDriver => ({ async decide(_messages, _signal, mode) {
  return { calls: [{ id: id(), name: mode === "documents" ? "deliverDocuments" : "verify", input: mode === "documents"
    ? { steps: [{ stepId: "draft_step_2", documentGroups: documents }] } : { supported, reasons: [] } }], text: "", messages: [] };
} });
test("old-plan document refresh preserves steps, workflow edges and recorded progress and is idempotent", async () => {
  const { service, plan } = await fixture();
  const before = await service.state("alice", plan.id, { requestId: id(), expectedRevision: plan.revision,
    operation: { type: "set_step_completed", stepId: "draft_step_1", completed: true } });
  const result = await refreshDocuments(service, "alice", plan.id, before.revision, "draft_step_2", model());
  assert.equal(result.plan.revision, before.revision + 1);
  assert.deepEqual(result.plan.graphJson.nodes.filter(n => n.kind === "step"), before.graphJson.nodes);
  assert.deepEqual(result.plan.graphJson.state, before.graphJson.state);
  assert.ok(before.graphJson.edges.every(e => result.plan.graphJson.edges.some(saved => JSON.stringify(saved) === JSON.stringify(e))));
  assert.equal(result.plan.graphJson.nodes.filter(n => n.kind === "requirement").length, 2);
  const again = await refreshDocuments(service, "alice", plan.id, result.plan.revision, "draft_step_2", { decide: async () => { throw new Error("Must reuse saved checklist"); } });
  assert.equal(again.plan.revision, result.plan.revision);
});
test("document refresh rejects stale revisions and another owner, and never saves rejected claims", async () => {
  const { service, plan } = await fixture();
  await assert.rejects(refreshDocuments(service, "bob", plan.id, plan.revision, "draft_step_2", model()), { code: "NOT_FOUND" });
  await assert.rejects(refreshDocuments(service, "alice", plan.id, 999, "draft_step_2", model()), { code: "REVISION_CONFLICT" });
  const result = await refreshDocuments(service, "alice", plan.id, plan.revision, "draft_step_2", model(false));
  assert.equal(result.plan.revision, plan.revision);
  assert.equal(result.plan.graphJson.nodes.filter(n => n.kind === "requirement").length, 0);
});
