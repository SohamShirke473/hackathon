/**
 * Client-side evaluator adapter.
 *
 * Deterministically recalculates:
 * - Conditional applicability (e.g. building height, tree felling)
 * - Readiness (ready / blocked / needs_information)
 * - Unmet prerequisite IDs (AND dependencies and OR alternative groups)
 * - Safe completion reversal: keeps self-reported work but flags `inconsistencyWarning`
 */

import type {
  ApplicabilityStatus,
  EvaluatedRoadmap,
  RoadmapDependencyEdge,
  RoadmapStep,
  StepCondition,
} from '../types.ts';

export type AnswerValue = string | number | boolean;

export interface EvaluatorContext {
  completedStepIds: Set<string>;
  /**
   * Answers keyed by condition field. A key that is present with `undefined`
   * means the user explicitly said "not sure" and overrides any default.
   */
  userAnswers?: Record<string, AnswerValue | undefined>;
}

function evaluateCondition(
  condition: StepCondition,
  userAnswers: Record<string, AnswerValue | undefined>
): { applicability: ApplicabilityStatus; condition: StepCondition } {
  const answer = Object.hasOwn(userAnswers, condition.field)
    ? userAnswers[condition.field]
    : condition.userAnswer;

  if (answer === undefined || answer === '') {
    return {
      applicability: 'unknown_condition',
      condition: { ...condition, userAnswer: undefined, isSatisfied: undefined },
    };
  }

  let isSatisfied = false;
  if (condition.operator === 'greater_than') {
    isSatisfied = Number(answer) > Number(condition.expectedValue);
  } else if (condition.operator === 'equals') {
    isSatisfied = answer === condition.expectedValue;
  }

  return {
    applicability: isSatisfied ? 'applicable' : 'not_applicable',
    condition: { ...condition, userAnswer: answer, isSatisfied },
  };
}

export function evaluateRoadmap(
  baseRoadmap: EvaluatedRoadmap,
  context: EvaluatorContext
): EvaluatedRoadmap {
  const { completedStepIds, userAnswers = {} } = context;
  const warnings: string[] = [];

  // Pass 1: applicability of every step (needed before we can judge prerequisites).
  const applicabilityById = new Map<string, ApplicabilityStatus>();
  const conditionById = new Map<string, StepCondition | undefined>();
  for (const step of baseRoadmap.steps) {
    if (step.condition) {
      const result = evaluateCondition(step.condition, userAnswers);
      applicabilityById.set(step.id, result.applicability);
      conditionById.set(step.id, result.condition);
    } else {
      applicabilityById.set(step.id, step.applicability);
      conditionById.set(step.id, undefined);
    }
  }

  const isCompleted = (stepId: string) =>
    applicabilityById.get(stepId) === 'applicable' && completedStepIds.has(stepId);

  // A prerequisite that doesn't apply to this project shouldn't hold anything up.
  const isSatisfied = (stepId: string) =>
    applicabilityById.get(stepId) === 'not_applicable' || isCompleted(stepId);

  const groupSatisfied = new Map<string, boolean>();
  for (const group of baseRoadmap.requirementGroups) {
    groupSatisfied.set(
      group.id,
      group.type === 'ANY_ONE_REQUIRED'
        ? group.stepIds.some(isCompleted)
        : group.stepIds.every(isSatisfied)
    );
  }

  const stepTitle = (id: string) =>
    baseRoadmap.steps.find((s) => s.id === id)?.title ??
    baseRoadmap.requirementGroups.find((g) => g.id === id)?.title ??
    id;

  // Pass 2: readiness.
  const updatedSteps: RoadmapStep[] = baseRoadmap.steps.map((step) => {
    const applicability = applicabilityById.get(step.id) ?? step.applicability;
    const condition = conditionById.get(step.id);

    if (applicability !== 'applicable') {
      return {
        ...step,
        applicability,
        readiness: applicability === 'unknown_condition' ? 'needs_information' : 'ready',
        isCompleted: false,
        unmetPrerequisiteIds: [],
        condition,
        inconsistencyWarning: false,
      };
    }

    const incomingEdges = baseRoadmap.dependencies.filter((edge) => edge.targetStepId === step.id);
    const unmetPrerequisiteIds: string[] = [];
    const checkedGroups = new Set<string>();

    for (const dep of incomingEdges) {
      if (dep.dependencyType === 'alternative_or' && dep.requirementGroupId) {
        if (checkedGroups.has(dep.requirementGroupId)) continue;
        checkedGroups.add(dep.requirementGroupId);
        if (!groupSatisfied.get(dep.requirementGroupId)) {
          unmetPrerequisiteIds.push(dep.requirementGroupId);
        }
      } else if (!isSatisfied(dep.sourceStepId)) {
        unmetPrerequisiteIds.push(dep.sourceStepId);
      }
    }

    const readiness = unmetPrerequisiteIds.length === 0 ? 'ready' : 'blocked';
    const completed = completedStepIds.has(step.id);

    // Downstream was ticked, but an upstream prerequisite has since been unticked.
    const inconsistencyWarning = completed && readiness === 'blocked';
    if (inconsistencyWarning) {
      warnings.push(
        `"${step.title}" is marked done, but ${unmetPrerequisiteIds
          .map((id) => `"${stepTitle(id)}"`)
          .join(' and ')} ${unmetPrerequisiteIds.length === 1 ? 'is' : 'are'} not done yet.`
      );
    }

    return {
      ...step,
      applicability,
      readiness,
      isCompleted: completed,
      unmetPrerequisiteIds,
      condition,
      inconsistencyWarning,
    };
  });

  // Edge states (blocked vs clear).
  const updatedEdges: RoadmapDependencyEdge[] = baseRoadmap.dependencies.map((edge) => ({
    ...edge,
    isBlocked:
      edge.dependencyType === 'alternative_or' && edge.requirementGroupId
        ? !groupSatisfied.get(edge.requirementGroupId)
        : !isSatisfied(edge.sourceStepId),
  }));

  // Summary.
  const applicableSteps = updatedSteps.filter((s) => s.applicability === 'applicable');
  const completedCount = applicableSteps.filter((s) => s.isCompleted).length;
  const readyCount = applicableSteps.filter((s) => !s.isCompleted && s.readiness === 'ready').length;
  const blockedCount = applicableSteps.filter(
    (s) => !s.isCompleted && s.readiness === 'blocked'
  ).length;
  const progressPercentage =
    applicableSteps.length > 0 ? Math.round((completedCount / applicableSteps.length) * 100) : 0;

  return {
    ...baseRoadmap,
    lastEvaluatedAt: new Date().toISOString(),
    steps: updatedSteps,
    dependencies: updatedEdges,
    summary: {
      totalApplicableSteps: applicableSteps.length,
      completedSteps: completedCount,
      readySteps: readyCount,
      blockedSteps: blockedCount,
      progressPercentage,
    },
    warnings,
  };
}
