import assert from "node:assert/strict";
import { test } from "node:test";
import { computeAdminAnalytics } from "../src/modules/admin/analytics.ts";
import type { RecordState } from "../src/modules/civic/store.ts";
import type { AnalyticsRecord } from "../src/modules/admin/analytics.ts";

function fixture(overrides: Record<string, unknown>): RecordState {
  return {
    owner: "owner-1",
    deleted: false,
    plan: {
      originalQuery: null,
      title: "Civic research",
      state: "draft",
      intake: null,
      graphJson: { evaluation: { progress: { completed: 0, total: 0 } } },
    },
    runs: {},
    ...overrides,
  } as unknown as RecordState;
}

test("computeAdminAnalytics: funnel counts are monotonically non-increasing", () => {
  const records = [
    fixture({}), // created only
    fixture({ plan: { intake: { status: "preparing" }, state: "draft", graphJson: { evaluation: { progress: { completed: 0, total: 0 } } } } }), // started intake, abandoned
    fixture({
      plan: {
        intake: { status: "confirmed" },
        state: "draft",
        graphJson: { evaluation: { progress: { completed: 0, total: 0 } } },
      },
    }), // confirmed, roadmap never built
    fixture({
      plan: {
        intake: { status: "confirmed" },
        state: "ready",
        graphJson: { evaluation: { progress: { completed: 0, total: 3 } } },
      },
    }), // roadmap ready, never touched
    fixture({
      plan: {
        intake: { status: "confirmed" },
        state: "ready",
        graphJson: { evaluation: { progress: { completed: 3, total: 3 } } },
      },
    }), // fully completed
  ];
  const result = computeAdminAnalytics(records);
  const counts = result.funnel.map((s) => s.count);
  assert.equal(result.totalPlans, 5);
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] <= counts[i - 1], `stage ${i} should not exceed stage ${i - 1}`);
  assert.deepEqual(
    counts,
    [5, 4, 3, 2, 1, 1],
  );
});

const NOW = new Date("2026-09-29T06:00:00Z");
function datedRecord(createdAt = "2026-09-28T08:00:00Z"): AnalyticsRecord {
  return {
    deleted: false,
    plan: { createdAt, originalQuery: "license license Mumbai मुंबई", title: "Test", state: "ready", intake: { status: "confirmed" }, graphJson: { evaluation: { progress: { completed: 1, total: 2 } } } },
    runs: {}, messages: [], snapshots: {},
  } as unknown as AnalyticsRecord;
}
function addRun(record: AnalyticsRecord, id: string, overrides: Partial<AnalyticsRecord["runs"][string]["run"]> = {}, evidenceIds: string[] = []) {
  record.runs[id] = { run: { id, intent: "ask", status: "completed", outcome: "answer_only", createdAt: "2026-09-28T08:00:00Z", finishedAt: "2026-09-28T08:01:00Z", baseRevision: 1, committedRevision: null, ...overrides } };
  record.messages!.push({ id, role: "assistant", metadata: { runId: id, createdAt: "2026-09-28T08:01:00Z", completionState: "complete", sourceIds: ["retrieved-source"], evidenceIds } });
}

test("analytics uses IST boundaries, excludes future/deleted plans, and fills real zero days", () => {
  const before = datedRecord("2026-09-22T18:29:59Z");
  const atStart = datedRecord("2026-09-22T18:30:00Z");
  const future = datedRecord("2026-09-30T00:00:00Z");
  const deleted = { ...datedRecord(), deleted: true };
  const result = computeAdminAnalytics([before, atStart, future, deleted], 7, NOW);
  assert.equal(result.totalPlans, 1);
  assert.equal(result.previous.plans, 1);
  assert.equal(result.activity.length, 7);
  assert.deepEqual(result.activity.map(p => p.plans), [1, 0, 0, 0, 0, 0, 0]);
  assert.equal(result.activity[0].date, "2026-09-23");
  assert.equal(result.period.timezone, "Asia/Kolkata");
});

test("citations require explicit evidence from the response revision, not fetched sources or newer graphs", () => {
  const r = datedRecord();
  r.snapshots = { "1": { evidence: [{ id: "valid", sourceUrl: "https://example.gov.in/rules" }] }, "2": { evidence: [{ id: "new", sourceUrl: "https://example.gov.in/new" }] } };
  addRun(r, "cited", {}, ["valid"]);
  addRun(r, "only-fetched");
  addRun(r, "wrong-revision", {}, ["new"]);
  addRun(r, "gap", { outcome: "insufficient_evidence" });
  addRun(r, "intake", { intent: "intake", outcome: "intake_ready" });
  addRun(r, "failed", { status: "failed", outcome: null });
  addRun(r, "cancelled", { status: "cancelled", outcome: null });
  const result = computeAdminAnalytics([r], 7, NOW);
  assert.deepEqual(result.citations, { eligible: 4, cited: 1, percent: 25 });
  assert.deepEqual(result.contentGaps, [{ key: "insufficient_evidence", count: 1 }]);
  assert.equal(result.runStatuses.find(s => s.key === "failed")?.count, 1);
  assert.equal(result.activity.reduce((n, p) => n + p.questions, 0), 6);
});

test("activity counts older plans' new runs, and uses completion date for generated roadmaps", () => {
  const r = datedRecord("2026-08-01T00:00:00Z");
  addRun(r, "ask");
  addRun(r, "generate", { intent: "generate", outcome: "graph_updated", createdAt: "2026-09-21T00:00:00Z", finishedAt: "2026-09-23T00:00:00Z" });
  addRun(r, "revision", { intent: "revise", outcome: "graph_updated" });
  const result = computeAdminAnalytics([r], 7, NOW);
  assert.equal(result.totalPlans, 0);
  assert.equal(result.activity.reduce((n, p) => n + p.roadmap, 0), 2);
  assert.equal(result.activity.reduce((n, p) => n + p.questions, 0), 1);
  assert.equal(result.runIntents.find(i => i.key === "generate"), undefined);
  assert.equal(result.citations.eligible, 3);
});

test("empty periods do not claim 100 percent citation coverage", () => {
  const result = computeAdminAnalytics([], 30, NOW);
  assert.deepEqual(result.citations, { eligible: 0, cited: 0, percent: null });
  assert.equal(result.previous.citationPercent, null);
  assert.equal(result.activity.length, 30);
  assert.ok(result.activity.every(p => !p.plans && !p.questions && !p.roadmap));
});

test("keywords count once per plan and preserve Indian scripts", () => {
  const result = computeAdminAnalytics([datedRecord()], 7, NOW);
  assert.equal(result.topKeywords.find(k => k.text === "license")?.count, 1);
  assert.equal(result.topKeywords.find(k => k.text === "मुंबई")?.count, 1);
});

test("citation comparison uses the previous period and deduplicates assistant messages by run", () => {
  const r = datedRecord();
  r.snapshots = { "1": { evidence: [{ id: "valid", sourceUrl: "https://example.gov.in/rules" }] } };
  addRun(r, "previous", { finishedAt: "2026-09-22T18:29:59Z" }, ["valid"]);
  addRun(r, "current");
  r.messages!.push(r.messages![0]);
  const result = computeAdminAnalytics([r], 7, NOW);
  assert.deepEqual(result.citations, { eligible: 1, cited: 0, percent: 0 });
  assert.equal(result.previous.citationPercent, 100);
});

test("computeAdminAnalytics: deleted plans are excluded from every count", () => {
  const records = [fixture({ deleted: true, plan: { originalQuery: "renew trade license" } })];
  const result = computeAdminAnalytics(records);
  assert.equal(result.totalPlans, 0);
  assert.equal(result.funnel[0].count, 0);
  assert.equal(result.topQueries.length, 0);
});

test("computeAdminAnalytics: aggregates queries, keywords and run outcomes", () => {
  const records = [
    fixture({
      plan: { originalQuery: "How do I renew my trade license in Mumbai" },
      runs: { r1: { run: { intent: "generate", status: "completed", outcome: "graph_updated" } } },
    }),
    fixture({
      plan: { originalQuery: "how do i renew my trade license in mumbai" }, // same query, different case/spacing
      runs: { r1: { run: { intent: "ask", status: "completed", outcome: "insufficient_evidence" } } },
    }),
    fixture({
      plan: { originalQuery: "Register a food business under FSSAI" },
      runs: { r1: { run: { intent: "generate", status: "failed", outcome: "unsupported" } } },
    }),
  ];
  const result = computeAdminAnalytics(records);

  assert.equal(result.topQueries[0].text, "how do i renew my trade license in mumbai");
  assert.equal(result.topQueries[0].count, 2);

  const licenseKeyword = result.topKeywords.find((k) => k.text === "license");
  assert.ok(licenseKeyword);
  assert.equal(licenseKeyword?.count, 2);

  assert.deepEqual(
    result.runIntents.map((i) => i.key).sort(),
    ["ask", "generate"].sort(),
  );
  const gapKeys = result.contentGaps.map((g) => g.key).sort();
  assert.deepEqual(gapKeys, ["insufficient_evidence"]); // Failed attempts are not completed research outcomes.
});
