import assert from "node:assert/strict";
import { test } from "node:test";
import { computeAdminAnalytics } from "../src/modules/admin/analytics.ts";
import type { RecordState } from "../src/modules/civic/store.ts";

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
  assert.deepEqual(gapKeys, ["insufficient_evidence", "unsupported"]);
});
