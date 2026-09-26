import assert from "node:assert/strict";
import test from "node:test";
import fixture from "../src/modules/knowledge/fixtures/roadmap.synthetic.json" with { type: "json" };
import { evaluateRoadmap } from "../src/modules/knowledge/knowledge.evaluator.ts";
import { getProcedureDefinition } from "../src/modules/knowledge/knowledge.registry.ts";
import { definitionSchema, stateSchema } from "../src/modules/knowledge/knowledge.types.ts";
import { parseDefinition } from "../src/modules/knowledge/knowledge.validation.ts";

const definition = parseDefinition(definitionSchema.strip().parse(fixture.roadmapPreview));

for (const scenario of fixture.scenarios) {
  test(`evaluates shared fixture: ${scenario.id}`, () => {
    const result = evaluateRoadmap(definition, stateSchema.parse(scenario.state)).evaluation;
    assert.deepEqual(result.nextActionIds, scenario.expected.nextActionIds);
    assert.deepEqual(result.progress, scenario.expected.progress);
    assert.deepEqual(result.unresolvedQuestionIds, scenario.expected.unresolvedQuestionIds);
    for (const [key, predicate] of [
      [
        "notApplicableStepIds",
        (step: (typeof result.steps)[number]) => step.applicability === "not_applicable",
      ],
      [
        "needsInformationStepIds",
        (step: (typeof result.steps)[number]) => step.readiness === "needs_information",
      ],
      ["blockedStepIds", (step: (typeof result.steps)[number]) => step.readiness === "blocked"],
    ] as const)
      assert.deepEqual(
        result.steps.filter(predicate).map((step) => step.stepId),
        scenario.expected[key],
      );
    assert.deepEqual(
      result.warnings.map((warning) => warning.code),
      scenario.expected.warnings.map((warning) => warning.code),
    );
  });
}

test("preserves unmet OR alternatives without requiring both documents", () => {
  const result = evaluateRoadmap(definition, fixture.roadmapPreview.state);
  const submit = result.evaluation.steps.find((step) => step.stepId === "step_submit")!;
  assert.deepEqual(submit.unmetGroups.find((group) => group.mode === "any")?.missingNodeIds, [
    "req_a",
    "req_b",
  ]);
});

test("rejects unknown IDs and wrongly typed answers", () => {
  for (const state of [
    { answers: { needsExtra: "false" }, declaredRequirementIds: [], completedStepIds: [] },
    { answers: { madeUp: true }, declaredRequirementIds: [], completedStepIds: [] },
    { answers: {}, declaredRequirementIds: ["fake"], completedStepIds: [] },
    { answers: {}, declaredRequirementIds: [], completedStepIds: ["req_a"] },
  ])
    assert.throws(() => evaluateRoadmap(definition, stateSchema.parse(state)));
});

test("rejects cycles and edge/group mismatches before evaluating", () => {
  const cycle = structuredClone(definition);
  cycle.requirementGroups.push({
    id: "cycle",
    targetStepId: "step_prepare",
    mode: "all",
    memberNodeIds: ["step_submit"],
    conditionId: null,
    evidenceIds: ["ev_demo"],
  });
  cycle.edges.push({
    id: "cycle_edge",
    sourceNodeId: "step_submit",
    targetStepId: "step_prepare",
    requirementGroupId: "cycle",
    evidenceIds: ["ev_demo"],
  });
  assert.throws(() => parseDefinition(cycle), /cycle/);
  const missing = structuredClone(definition);
  missing.edges.pop();
  assert.throws(() => parseDefinition(missing), /missing dependency edges/);
});

test("synthetic or unreviewed evidence cannot be published as reviewed", () => {
  const invalid = structuredClone(definition);
  invalid.dataMode = "reviewed";
  invalid.procedure.status = "published";
  assert.throws(() => parseDefinition(invalid), /reviewed official evidence/);
});

test("inconsistent downstream completion cannot unlock a later step", () => {
  const extended = structuredClone(definition);
  extended.nodes.push({ ...extended.nodes[0], id: "step_after", title: "After submission" });
  extended.requirementGroups.push({
    id: "after",
    targetStepId: "step_after",
    mode: "all",
    memberNodeIds: ["step_submit"],
    conditionId: null,
    evidenceIds: ["ev_demo"],
  });
  extended.edges.push({
    id: "after_edge",
    sourceNodeId: "step_submit",
    targetStepId: "step_after",
    requirementGroupId: "after",
    evidenceIds: ["ev_demo"],
  });
  const result = evaluateRoadmap(extended, {
    answers: { needsExtra: false },
    declaredRequirementIds: ["req_a"],
    completedStepIds: ["step_submit"],
  });
  assert.equal(result.evaluation.steps.find((step) => step.stepId === "step_after")?.readiness, "blocked");
});

test("an inactive OR alternative does not block another valid path", () => {
  const alternative = structuredClone(definition);
  const group = alternative.requirementGroups.find((item) => item.id === "group_submit_prepare")!;
  group.mode = "any";
  group.memberNodeIds.push("step_extra");
  alternative.edges.push({
    id: "alternative_edge",
    sourceNodeId: "step_extra",
    targetStepId: "step_submit",
    requirementGroupId: group.id,
    evidenceIds: ["ev_demo"],
  });
  const result = evaluateRoadmap(alternative, {
    answers: { needsExtra: false },
    declaredRequirementIds: ["req_a"],
    completedStepIds: [],
  });
  assert.equal(result.evaluation.steps.find((step) => step.stepId === "step_submit")?.readiness, "blocked");
  assert.deepEqual(result.evaluation.warnings, []);
});

test("demo procedure requires explicit opt-in and is never enabled in production", () => {
  const oldMode = process.env.NODE_ENV;
  const oldFlag = process.env.ENABLE_DEMO_ROADMAPS;
  try {
    process.env.NODE_ENV = "test";
    delete process.env.ENABLE_DEMO_ROADMAPS;
    assert.throws(() => getProcedureDefinition("proc_demo_v1"), /No supported/);
    process.env.ENABLE_DEMO_ROADMAPS = "true";
    assert.equal(getProcedureDefinition("proc_demo_v1").dataMode, "synthetic");
    process.env.NODE_ENV = "production";
    assert.throws(() => getProcedureDefinition("proc_demo_v1"), /No supported/);
  } finally {
    if (oldMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldMode;
    if (oldFlag === undefined) delete process.env.ENABLE_DEMO_ROADMAPS;
    else process.env.ENABLE_DEMO_ROADMAPS = oldFlag;
  }
});
