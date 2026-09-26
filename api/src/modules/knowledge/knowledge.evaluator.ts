import { parseDefinition, parseState } from "./knowledge.validation.ts";
import type { Definition, Roadmap, RoadmapState, StepEvaluation } from "./knowledge.types.ts";

/** Pure deterministic evaluation. No model, network request or database write. */
export function evaluateRoadmap(input: Definition, userState: RoadmapState): Roadmap {
  const definition = parseDefinition(input);
  const state = parseState(definition, userState);
  const nodes = new Map(definition.nodes.map((node) => [node.id, node]));
  const conditions = new Map(definition.conditions.map((condition) => [condition.id, condition]));
  const completed = new Set(state.completedStepIds);
  const declared = new Set(state.declaredRequirementIds);
  const results = new Map<string, StepEvaluation>();
  const warnings: Roadmap["evaluation"]["warnings"] = [];
  const incomplete = new Set<string>();
  const conditionValue = (id: string | null): boolean | undefined => {
    if (id === null) return true;
    const condition = conditions.get(id)!;
    const answer = Object.hasOwn(state.answers, condition.answerKey)
      ? state.answers[condition.answerKey]
      : null;
    return answer === null ? undefined : answer === condition.value;
  };

  const evaluateStep = (id: string): StepEvaluation => {
    const cached = results.get(id);
    if (cached) return cached;
    const node = nodes.get(id)!;
    if (node.kind !== "step") throw new Error("Expected step");
    const applies = conditionValue(node.conditionId);
    const result: StepEvaluation = {
      stepId: id,
      applicability: applies === undefined ? "unknown" : applies ? "applicable" : "not_applicable",
      readiness: applies === false ? null : "ready",
      completed: completed.has(id),
      unmetGroups: [],
      unresolvedConditionIds: [],
    };
    const unresolved = new Set<string>();
    if (applies === undefined) unresolved.add(node.conditionId!);
    if (applies !== false) {
      for (const group of definition.requirementGroups.filter((item) => item.targetStepId === id)) {
        const active = conditionValue(group.conditionId);
        if (active === false) continue;
        if (active === undefined) {
          unresolved.add(group.conditionId!);
          continue;
        }
        const members = group.memberNodeIds.map((memberId) => {
          const member = nodes.get(memberId)!;
          const step = member.kind === "step" ? evaluateStep(memberId) : null;
          return {
            id: memberId,
            step,
            satisfied: step
              ? step.applicability === "applicable" && step.readiness === "ready" && step.completed
              : declared.has(memberId),
          };
        });
        const satisfied =
          group.mode === "any"
            ? members.some((member) => member.satisfied)
            : members.every((member) => member.satisfied);
        if (satisfied) continue;
        result.unmetGroups.push({
          groupId: group.id,
          mode: group.mode,
          missingNodeIds: members.filter((member) => !member.satisfied).map((member) => member.id),
          evidenceIds: group.evidenceIds,
        });
        const usableMembers =
          group.mode === "any"
            ? members.filter(
                (member) => member.step?.applicability !== "not_applicable" && !incomplete.has(member.id),
              )
            : members;
        if (usableMembers.length === 0) incomplete.add(id);
        for (const member of usableMembers) {
          for (const conditionId of member.step?.unresolvedConditionIds ?? []) unresolved.add(conditionId);
          if (member.step?.applicability === "not_applicable" || incomplete.has(member.id))
            incomplete.add(id);
        }
      }
      result.readiness =
        unresolved.size > 0 || incomplete.has(id)
          ? "needs_information"
          : result.unmetGroups.length > 0
            ? "blocked"
            : "ready";
    }
    result.unresolvedConditionIds = [...unresolved];
    if (incomplete.has(id))
      warnings.push({
        code: "INCOMPLETE_COVERAGE",
        message: "An active prerequisite refers to an unavailable path. This procedure needs review.",
        nodeIds: [id],
        evidenceIds: node.evidenceIds,
      });
    if (result.completed && result.applicability !== "not_applicable" && result.readiness !== "ready") {
      warnings.push({
        code: "INCONSISTENT_COMPLETION",
        message: "This step is recorded complete but its prerequisites or applicability are unresolved.",
        nodeIds: [id, ...new Set(result.unmetGroups.flatMap((group) => group.missingNodeIds))],
        evidenceIds: [
          ...new Set(result.unmetGroups.flatMap((group) => group.evidenceIds).concat(node.evidenceIds)),
        ],
      });
    }
    results.set(id, result);
    return result;
  };

  const steps = definition.nodes.filter((node) => node.kind === "step").map((node) => evaluateStep(node.id));
  const actionable = steps.filter(
    (step) =>
      step.applicability === "applicable" &&
      nodes.get(step.stepId)?.kind === "step" &&
      nodes.get(step.stepId)!.actionable,
  );
  const done = actionable.filter((step) => step.completed).length;
  const unresolvedQuestionIds = [
    ...new Set(
      steps.flatMap((step) => step.unresolvedConditionIds).map((id) => conditions.get(id)!.answerKey),
    ),
  ];
  return {
    ...definition,
    state,
    evaluation: {
      steps,
      nextActionIds: actionable
        .filter((step) => step.readiness === "ready" && !step.completed)
        .map((step) => step.stepId),
      unresolvedQuestionIds,
      progress: {
        completed: done,
        total: actionable.length,
        percent: actionable.length ? Math.round((done / actionable.length) * 100) : null,
        provisional: steps.some(
          (step) => step.applicability === "unknown" || step.readiness === "needs_information",
        ),
      },
      warnings,
    },
  };
}
