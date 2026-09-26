import { ApiError } from "../../common/errors/ApiError.ts";
import { definitionSchema, stateSchema, type Definition, type RoadmapState } from "./knowledge.types.ts";

export function parseDefinition(input: unknown): Definition {
  const definition = definitionSchema.parse(input);
  const fail = (message: string): never => {
    throw new Error(`Invalid procedure definition: ${message}`);
  };
  const index = <T extends { id: string }>(items: T[]) => {
    const map = new Map(items.map((item) => [item.id, item]));
    if (map.size !== items.length) fail("duplicate IDs");
    return map;
  };
  const nodes = index(definition.nodes);
  const questions = index(definition.questions);
  const conditions = index(definition.conditions);
  const groups = index(definition.requirementGroups);
  const evidence = index(definition.evidence);
  index(definition.edges);
  index(definition.parallelGroups);
  const reviewed = definition.dataMode === "reviewed";
  if (
    (reviewed && definition.procedure.status !== "published") ||
    (!reviewed && definition.procedure.status !== "fixture")
  )
    fail("data mode/status mismatch");
  const checkEvidence = (ids: string[]) => {
    if (ids.length === 0) fail("missing evidence");
    for (const id of ids) {
      const source = evidence.get(id);
      if (!source) fail(`unknown evidence ${id}`);
      if (reviewed && (source!.sourceType !== "official" || source!.reviewStatus !== "reviewed")) {
        fail("published rules need reviewed official evidence");
      }
    }
  };
  const checkCondition = (id: string | null) => {
    if (id !== null && !conditions.has(id)) fail(`unknown condition ${id}`);
  };
  for (const node of nodes.values()) {
    checkEvidence(node.evidenceIds);
    if (reviewed && node.reviewStatus !== "reviewed") fail("unreviewed node");
    if (node.kind === "step") checkCondition(node.conditionId);
  }
  for (const question of questions.values()) {
    checkEvidence(question.evidenceIds);
    if (
      question.type === "choice" &&
      (question.options.length === 0 ||
        new Set(question.options.map((option) => option.value)).size !== question.options.length)
    )
      fail("invalid choices");
  }
  for (const condition of conditions.values()) {
    const question = questions.get(condition.answerKey);
    if (!question || !validAnswer(question, condition.value)) fail("condition/question type mismatch");
    checkEvidence(condition.evidenceIds);
  }
  const expectedEdges = new Set<string>();
  for (const group of groups.values()) {
    if (nodes.get(group.targetStepId)?.kind !== "step") fail("group target is not a step");
    checkCondition(group.conditionId);
    checkEvidence(group.evidenceIds);
    if (new Set(group.memberNodeIds).size !== group.memberNodeIds.length) fail("duplicate group members");
    for (const member of group.memberNodeIds) {
      if (!nodes.has(member)) fail(`unknown prerequisite ${member}`);
      expectedEdges.add(JSON.stringify([group.id, member, group.targetStepId]));
    }
  }
  const actualEdges = new Set<string>();
  for (const edge of definition.edges) {
    checkEvidence(edge.evidenceIds);
    const key = JSON.stringify([edge.requirementGroupId, edge.sourceNodeId, edge.targetStepId]);
    if (!expectedEdges.has(key) || actualEdges.has(key)) fail("edge/group mismatch");
    actualEdges.add(key);
  }
  if (actualEdges.size !== expectedEdges.size) fail("missing dependency edges");
  for (const parallel of definition.parallelGroups) {
    checkEvidence(parallel.evidenceIds);
    if (
      new Set(parallel.stepIds).size !== parallel.stepIds.length ||
      parallel.stepIds.some((id) => nodes.get(id)?.kind !== "step")
    )
      fail("invalid parallel group");
  }
  const active = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (active.has(id)) fail("dependency cycle");
    if (visited.has(id)) return;
    active.add(id);
    for (const group of groups.values()) {
      if (group.targetStepId === id) {
        for (const member of group.memberNodeIds) if (nodes.get(member)?.kind === "step") visit(member);
      }
    }
    active.delete(id);
    visited.add(id);
  };
  for (const node of nodes.values()) if (node.kind === "step") visit(node.id);
  return definition;
}

function validAnswer(question: Definition["questions"][number], value: unknown): boolean {
  if (value === null) return true;
  switch (question.type) {
    case "boolean":
      return typeof value === "boolean";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "text":
      return typeof value === "string";
    case "choice":
      return question.options.some((option) => option.value === value);
  }
}

export function parseState(definition: Definition, input: unknown): RoadmapState {
  const parsed = stateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.badRequest("Invalid roadmap state", parsed.error.issues);
  const state = parsed.data;
  const nodes = new Map(definition.nodes.map((node) => [node.id, node]));
  for (const [key, value] of Object.entries(state.answers)) {
    const question = definition.questions.find((item) => item.id === key);
    if (!question || !validAnswer(question, value)) throw ApiError.badRequest(`Invalid answer: ${key}`);
  }
  for (const id of state.declaredRequirementIds) {
    if (nodes.get(id)?.kind !== "requirement") throw ApiError.badRequest(`Unknown requirement: ${id}`);
  }
  for (const id of state.completedStepIds) {
    const node = nodes.get(id);
    if (node?.kind !== "step" || !node.actionable)
      throw ApiError.badRequest(`Unknown actionable step: ${id}`);
  }
  state.declaredRequirementIds = [...new Set(state.declaredRequirementIds)];
  state.completedStepIds = [...new Set(state.completedStepIds)];
  return state;
}
