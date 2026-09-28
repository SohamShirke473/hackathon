/**
 * MOCK of the server's shared snapshot evaluator (contract 0.2.1-draft).
 *
 * The real API owns this logic; the UI must only read `graphJson.evaluation`.
 * It lives here so the mock API can return realistic responses until the
 * backend exists.
 */

import type {
  AnswerValue,
  Condition,
  EvaluatedStep,
  Evaluation,
  Graph,
  PersonalState,
  StepNode,
  TrafficLight,
  UnmetGroup,
  Warning,
  Why,
} from '../types.ts';
import { completionChecks } from '../../../../../api/src/modules/civic/completion.ts';

type ConditionResult = 'true' | 'false' | 'unknown';

function why(text: string | null, extra: Partial<Why> = {}): Why {
  return {
    status: text ? 'known' : 'unknown',
    text,
    conditionIds: [],
    requirementGroupIds: [],
    evidenceIds: [],
    reviewedAt: null,
    ...extra,
  };
}

function checkCondition(condition: Condition | undefined, answers: Record<string, AnswerValue>): ConditionResult {
  if (!condition) return 'true';
  const answer = answers[condition.answerKey];
  if (answer === undefined || answer === null) return 'unknown';
  return answer === condition.value ? 'true' : 'false';
}

const STATUS_LABELS: Record<TrafficLight, string> = {
  READY: 'Ready to do now',
  PREPARE: 'Gather documents first',
  BLOCKED: 'Blocked by an earlier step',
  UNKNOWN: 'Needs your answer',
};

export function evaluateGraph(graph: Omit<Graph, 'state' | 'evaluation'>, state: PersonalState): Evaluation {
  const conditions = new Map(graph.conditions.map((c) => [c.id, c]));
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const steps = graph.nodes.filter((n): n is StepNode => n.kind === 'step');
  const declared = new Set(state.declaredRequirementIds);
  const completion = completionChecks({ ...graph, state, evaluation: { warnings: [] } });
  const completedIds = new Set([...completion].filter(([, result]) => result.completed).map(([id]) => id));
  const title = (id: string) => nodes.get(id)?.title ?? id;

  const results = new Map<string, EvaluatedStep>();

  // A prerequisite step counts as satisfied when it doesn't apply, or when it is
  // completed *and* not itself blocked (inconsistent completion never unlocks work).
  const isSatisfied = (nodeId: string): boolean => {
    const node = nodes.get(nodeId);
    if (!node) return false;
    if (node.kind === 'requirement') return declared.has(nodeId);
    const r = evaluateStep(node);
    if (r.applicability === 'not_applicable') return true;
    return r.completed && r.trafficLight !== 'BLOCKED' && r.trafficLight !== 'UNKNOWN';
  };

  function evaluateStep(step: StepNode): EvaluatedStep {
    const cached = results.get(step.id);
    if (cached) return cached;

    const selfCondition = step.conditionId ? conditions.get(step.conditionId) : undefined;
    const applies = checkCondition(selfCondition, state.answers);

    if (applies === 'false') {
      const r: EvaluatedStep = {
        stepId: step.id,
        applicability: 'not_applicable',
        readiness: null,
        completed: false,
        unmetGroups: [],
        unresolvedConditionIds: [],
        trafficLight: null,
        statusLabel: 'Not needed for your project',
        statusReason: why('Based on your answers, this step does not apply.', {
          conditionIds: selfCondition ? [selfCondition.id] : [],
          evidenceIds: selfCondition?.evidenceIds ?? [],
        }),
        preparationActionIds: [],
      };
      results.set(step.id, r);
      return r;
    }

    const unresolved: string[] = applies === 'unknown' && selfCondition ? [selfCondition.id] : [];
    const unmetGroups: UnmetGroup[] = [];

    for (const group of graph.requirementGroups.filter((g) => g.targetStepId === step.id)) {
      const groupCondition = group.conditionId ? conditions.get(group.conditionId) : undefined;
      const groupApplies = checkCondition(groupCondition, state.answers);
      if (groupApplies === 'false') continue;
      if (groupApplies === 'unknown' && groupCondition) {
        if (!unresolved.includes(groupCondition.id)) unresolved.push(groupCondition.id);
        continue;
      }
      const missing = group.memberNodeIds.filter((id) => !isSatisfied(id));
      const unmet = group.mode === 'all' ? missing.length > 0 : missing.length === group.memberNodeIds.length;
      if (unmet) {
        unmetGroups.push({ groupId: group.id, mode: group.mode, missingNodeIds: missing, evidenceIds: group.evidenceIds });
      }
    }

    const blockedByStep = unmetGroups.some((g) => g.missingNodeIds.some((id) => nodes.get(id)?.kind === 'step'));
    const trafficLight: TrafficLight =
      unresolved.length > 0 ? 'UNKNOWN' : blockedByStep ? 'BLOCKED' : unmetGroups.length > 0 ? 'PREPARE' : 'READY';

    const missingSteps = unmetGroups
      .flatMap((g) => g.missingNodeIds)
      .filter((id) => nodes.get(id)?.kind === 'step')
      .map(title);

    const reasonText: Record<TrafficLight, string> = {
      READY: 'Everything this step depends on is done.',
      PREPARE: 'Collect the listed documents before you start.',
      BLOCKED: `Finish ${missingSteps.join(' and ')} first.`,
      UNKNOWN: 'We need one of your answers to know if this applies.',
    };

    const r: EvaluatedStep = {
      stepId: step.id,
      applicability: applies === 'unknown' ? 'unknown' : 'applicable',
      readiness: trafficLight === 'UNKNOWN' ? 'needs_information' : trafficLight === 'BLOCKED' ? 'blocked' : 'ready',
      completed: applies === 'true' && completedIds.has(step.id),
      unmetGroups,
      unresolvedConditionIds: unresolved,
      trafficLight,
      statusLabel: applies === 'true' && completedIds.has(step.id) ? 'Completed by you' : STATUS_LABELS[trafficLight],
      statusReason: why(reasonText[trafficLight], {
        conditionIds: unresolved,
        requirementGroupIds: unmetGroups.map((g) => g.groupId),
        evidenceIds: step.evidenceIds,
      }),
      preparationActionIds: [],
    };
    results.set(step.id, r);
    return r;
  }

  const evaluated = steps.map(evaluateStep).map(step => ({ ...step, completed: completion.get(step.stepId)?.completed ?? false }));

  const warnings: Warning[] = [];
  for (const r of evaluated) {
    if (r.completed && r.trafficLight === 'BLOCKED') {
      warnings.push({
        code: 'INCONSISTENT_COMPLETION',
        message: `"${title(r.stepId)}" is marked complete, but an earlier step it needs is not complete.`,
        nodeIds: [r.stepId],
        evidenceIds: [],
      });
    }
  }
  if (graph.dataMode === 'synthetic') {
    warnings.push({
      code: 'SYNTHETIC_FIXTURE',
      message: 'Sample data for development. Not official guidance.',
      nodeIds: [],
      evidenceIds: [],
    });
  }

  const applicable = evaluated.filter((r) => r.applicability === 'applicable');
  const completed = applicable.filter((r) => r.completed).length;

  return {
    steps: evaluated,
    nextActionIds: applicable
      .filter((r) => !r.completed && (r.trafficLight === 'READY' || r.trafficLight === 'PREPARE'))
      .map((r) => r.stepId),
    unresolvedQuestionIds: graph.questions
      .filter((q) => state.answers[q.id] === undefined || state.answers[q.id] === null)
      .map((q) => q.id),
    progress: {
      completed,
      total: applicable.length,
      percent: applicable.length > 0 ? Math.round((completed / applicable.length) * 100) : null,
      provisional: evaluated.some((r) => r.applicability === 'unknown'),
    },
    warnings,
  };
}
