/**
 * Read-only helpers that turn an API `Plan` into what the UI shows.
 * No readiness is computed here — that comes from `graphJson.evaluation`.
 */

import {
  AlertTriangle,
  Check,
  CircleHelp,
  FileText,
  Minus,
  Play,
  type LucideIcon,
} from "lucide-react"

import type {
  TimingWindow,
  EvaluatedStep,
  Evidence,
  Fee,
  Graph,
  Question,
  RequirementGroup,
  RequirementNode,
  StepNode,
} from "@/lib/api/types.ts"
import {
  completionChecks,
  type CompletionCheck,
} from "../../../../api/src/modules/civic/completion.ts"

export type StepStatusKey =
  "done" | "ready" | "prepare" | "blocked" | "unknown" | "notNeeded"

export interface StepStatus {
  key: StepStatusKey
  label: string
  icon: LucideIcon
  /** Pill / badge colours. */
  badge: string
  /** Border colour for nodes and rows. */
  border: string
  /** Solid dot / icon background. */
  solid: string
}

const STATUS: Record<StepStatusKey, Omit<StepStatus, "key">> = {
  done: {
    label: "Done",
    icon: Check,
    badge: "bg-success/12 text-success",
    border: "border-success/50",
    solid: "bg-success text-white",
  },
  ready: {
    label: "Ready to do",
    icon: Play,
    badge: "bg-primary/10 text-primary",
    border: "border-primary/60",
    solid: "bg-primary text-primary-foreground",
  },
  prepare: {
    label: "Prerequisites first",
    icon: FileText,
    badge: "bg-primary/10 text-primary",
    border: "border-primary/40 border-dashed",
    solid: "bg-primary/15 text-primary",
  },
  blocked: {
    label: "Blocked",
    icon: AlertTriangle,
    badge: "bg-destructive/10 text-destructive",
    border: "border-destructive/40",
    solid: "bg-destructive text-white",
  },
  unknown: {
    label: "Needs verification",
    icon: CircleHelp,
    badge: "bg-warning/15 text-warning-foreground",
    border: "border-warning/60",
    solid: "bg-warning text-black",
  },
  notNeeded: {
    label: "Not needed",
    icon: Minus,
    badge: "bg-muted text-muted-foreground",
    border: "border-border",
    solid: "bg-muted text-muted-foreground",
  },
}

export function stepStatus(evaluated: EvaluatedStep | undefined): StepStatus {
  let key: StepStatusKey = "unknown"
  if (evaluated) {
    if (evaluated.applicability === "not_applicable") key = "notNeeded"
    else if (evaluated.completed) key = "done"
    else if (evaluated.trafficLight === "READY") key = "ready"
    else if (evaluated.trafficLight === "PREPARE") key = "prepare"
    else if (evaluated.trafficLight === "BLOCKED") key = "blocked"
  }
  return {
    key,
    ...STATUS[key],
    ...(key === "unknown" && evaluated?.unresolvedConditionIds.length
      ? { label: "Needs your answer" }
      : {}),
  }
}

/** Completion records personal progress; source extracts are not procedure tasks. */
export function canCompleteStep(step: StepNode, view: PlanView): boolean {
  return view.completion.get(step.id)?.canComplete ?? false
}

export const STATUS_LEGEND = (
  ["ready", "prepare", "blocked", "unknown", "done", "notNeeded"] as const
).map((key) => ({
  key,
  ...STATUS[key],
}))

export interface PlanView {
  completion: Map<string, CompletionCheck>
  recordedCompletionIds: Set<string>
  steps: StepNode[]
  stepNumber: Map<string, number>
  evaluated: Map<string, EvaluatedStep>
  nodeById: Map<string, StepNode | RequirementNode>
  evidenceById: Map<string, Evidence>
  /** Step → steps it directly depends on. */
  prerequisites: Map<string, string[]>
  /** Step → steps that directly depend on it. */
  dependents: Map<string, string[]>
  conditionalStepIds: Set<string>
}

export function getNextActionIds(graph: Graph, view: PlanView): string[] {
  const ids: string[] = []
  const nodeById = view.nodeById
  const explicitActionIds = new Set(graph.evaluation.nextActionIds)
  const hasIncompletePrerequisite = (id: string) =>
    (view.prerequisites.get(id) ?? []).some((prerequisiteId) => {
      const prerequisite = view.evaluated.get(prerequisiteId)
      return prerequisite
        ? !prerequisite.completed &&
            prerequisite.applicability !== "not_applicable"
        : view.nodeById.get(prerequisiteId)?.kind === "step"
    })
  const isUsable = (id: string) => {
    const node = nodeById.get(id)
    const evaluated = view.evaluated.get(id)
    const completed =
      evaluated?.completed ?? view.completion.get(id)?.completed ?? false
    const blocked =
      evaluated?.readiness === "blocked" ||
      evaluated?.trafficLight === "BLOCKED"
    const needsVerification =
      !evaluated ||
      evaluated.trafficLight === "UNKNOWN" ||
      evaluated.trafficLight === null
    return (
      node?.kind === "step" &&
      !completed &&
      evaluated?.applicability !== "not_applicable" &&
      !blocked &&
      (node.actionable || needsVerification)
    )
  }
  const add = (candidateIds: string[], dependencySafe = false) => {
    for (const id of candidateIds) {
      if (
        isUsable(id) &&
        (!dependencySafe ||
          explicitActionIds.has(id) ||
          !hasIncompletePrerequisite(id)) &&
        !ids.includes(id)
      ) {
        ids.push(id)
      }
    }
  }

  // Prefer the evaluator's explicit actions, then its preparation and parallel
  // opportunities before considering broader non-blocked fallback candidates.
  add(graph.evaluation.nextActionIds)
  add(graph.evaluation.steps.flatMap((step) => step.preparationActionIds))
  for (const group of graph.parallelGroups) add(group.stepIds, true)
  add(
    graph.evaluation.steps
      .filter(
        (step) =>
          step.readiness === "ready" ||
          step.preparationActionIds.length > 0 ||
          step.trafficLight === "UNKNOWN"
      )
      .map((step) => step.stepId),
    true
  )

  // The evaluator's topological view is the dependency order; it is safer than
  // choosing by display number when an older snapshot has no explicit actions.
  add(
    view.steps
      .filter(
        (step) => isUsable(step.id) && !hasIncompletePrerequisite(step.id)
      )
      .map((step) => step.id),
    true
  )

  return ids
}

export function buildPlanView(graph: Graph): PlanView {
  const completion = completionChecks(graph)
  // The UI supplies numbering; discard model-added prefixes such as "2)" or "Step 2:".
  const displayNodes = graph.nodes.map((node) =>
    node.kind === "step"
      ? {
          ...node,
          title:
            node.title.replace(/^(?:step\s+)?\d+\s*[.):-]\s*/i, "").trim() ||
            node.title,
        }
      : node
  )
  const steps = displayNodes.filter((n): n is StepNode => n.kind === "step")
  const nodeById = new Map(displayNodes.map((n) => [n.id, n]))
  const prerequisites = new Map<string, string[]>(steps.map((s) => [s.id, []]))
  const dependents = new Map<string, string[]>(steps.map((s) => [s.id, []]))

  for (const group of graph.requirementGroups) {
    for (const member of group.memberNodeIds) {
      if (nodeById.get(member)?.kind !== "step") continue
      const pre = prerequisites.get(group.targetStepId)
      if (pre && !pre.includes(member)) pre.push(member)
      const dep = dependents.get(member)
      if (dep && !dep.includes(group.targetStepId)) dep.push(group.targetStepId)
    }
  }

  // Stable dependency order keeps map and checklist numbers aligned even when
  // model output or saved nodes arrive out of order. Siblings retain input order;
  // their numbering does not assert an additional dependency or independence.
  const remaining = new Set(steps.map((s) => s.id))
  const ordered: StepNode[] = []
  while (remaining.size) {
    const layer = steps.filter(
      (s) =>
        remaining.has(s.id) &&
        (prerequisites.get(s.id) ?? []).every((id) => !remaining.has(id))
    )
    // Invalid legacy cycles must not hide tasks or hang the UI.
    if (!layer.length) {
      ordered.push(...steps.filter((s) => remaining.has(s.id)))
      break
    }
    for (const step of layer) {
      ordered.push(step)
      remaining.delete(step.id)
    }
  }

  return {
    completion,
    recordedCompletionIds: new Set(graph.state.completedStepIds),
    steps: ordered,
    stepNumber: new Map(ordered.map((s, i) => [s.id, i + 1])),
    evaluated: new Map(
      graph.evaluation.steps.map((e) => [
        e.stepId,
        { ...e, completed: completion.get(e.stepId)?.completed ?? false },
      ])
    ),
    nodeById,
    evidenceById: new Map(graph.evidence.map((e) => [e.id, e])),
    prerequisites,
    dependents,
    conditionalStepIds: new Set(
      steps.filter((s) => s.conditionId).map((s) => s.id)
    ),
  }
}

/** All steps upstream / downstream of `stepId` (used to highlight a path in the graph). */
export function relatedSteps(view: PlanView, stepId: string): Set<string> {
  const related = new Set<string>([stepId])
  const walk = (id: string, edges: Map<string, string[]>) => {
    for (const next of edges.get(id) ?? []) {
      if (!related.has(next)) {
        related.add(next)
        walk(next, edges)
      }
    }
  }
  walk(stepId, view.prerequisites)
  walk(stepId, view.dependents)
  return related
}

/** Document groups a step needs, only for groups that currently apply. */
export function documentGroupsFor(
  graph: Graph,
  view: PlanView,
  stepId: string
): { group: RequirementGroup; items: RequirementNode[] }[] {
  const answers = graph.state.answers
  const conditions = new Map(graph.conditions.map((c) => [c.id, c]))
  return graph.requirementGroups
    .filter((g) => g.targetStepId === stepId)
    .filter((g) => {
      if (!g.conditionId) return true
      const c = conditions.get(g.conditionId)
      return c ? answers[c.answerKey] === c.value : true
    })
    .map((group) => ({
      group,
      items: group.memberNodeIds
        .map((id) => view.nodeById.get(id))
        .filter((n): n is RequirementNode => n?.kind === "requirement" && n.requirementKind === "document"),
    }))
    .filter((g) => g.items.length > 0)
}

/** Questions the roadmap can't be shown without. */
export function unansweredRequiredQuestions(graph: Graph): Question[] {
  return graph.questions.filter(
    (q) =>
      q.required !== false &&
      (graph.state.answers[q.id] === undefined ||
        graph.state.answers[q.id] === null)
  )
}

/** The question that decides whether a step applies, if it's unanswered. */
export function questionForStep(
  graph: Graph,
  evaluated: EvaluatedStep | undefined
): Question | undefined {
  const conditionId = evaluated?.unresolvedConditionIds[0]
  const condition = graph.conditions.find((c) => c.id === conditionId)
  return condition
    ? graph.questions.find((q) => q.id === condition.answerKey)
    : undefined
}

export function formatFee(fee: Fee): string {
  if (fee.amountKind === "variable")
    return fee.note ? `Varies · ${fee.note}` : "Varies"
  if (fee.status !== "published" || fee.amount === null) return "Not published"
  const amount =
    fee.currency === "INR"
      ? `₹${fee.amount.toLocaleString("en-IN")}`
      : `${fee.amount.toLocaleString()} ${fee.currency ?? ""}`.trim()
  return fee.note ? `${amount} · ${fee.note}` : amount
}

export const SOURCE_TYPE_LABEL: Record<
  Evidence["sourceType"],
  { label: string; className: string }
> = {
  official: { label: "Official", className: "bg-success/12 text-success" },
  third_party: { label: "Secondary", className: "bg-primary/10 text-primary" },
  community: {
    label: "Community reported",
    className: "bg-optional/12 text-optional",
  },
  synthetic: {
    label: "Sample data",
    className: "bg-muted text-muted-foreground",
  },
}

export function formatAnswer(question: Question, value: unknown): string {
  if (value === undefined || value === null) return "Not answered"
  if (question.type === "boolean") return value ? "Yes" : "No"
  if (question.type === "choice")
    return (
      question.options.find((o) => o.value === value)?.label ?? String(value)
    )
  return String(value)
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const minutes = Math.round(diff / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? "" : "s"} ago`
}

const UNIT_LABEL: Record<NonNullable<TimingWindow["unit"]>, string> = {
  working_days: "working days",
  calendar_days: "days",
  hours: "hours",
  weeks: "weeks",
  months: "months",
}

/** "Processing: 7 working days (after submission)" — or null when nothing is published. */
export function formatTiming(window: TimingWindow): string | null {
  if (window.quantity === null || window.unit === null) return null
  const kind = window.kind === "waiting" ? "Waiting time" : "Processing time"
  return `${kind}: ${window.quantity} ${UNIT_LABEL[window.unit]}${window.qualifier ? ` (${window.qualifier})` : ""}`
}

export const GROUP_CLASSIFICATION_LABEL = {
  required: null,
  recommended: "Recommended — not required",
  informational: "Good to know",
} as const
