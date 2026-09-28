/**
 * Frontend types for the Civic Task Navigator API, contract 0.2.1-draft.
 * Mirrors the schemas in `openapi.json` (repo root). Keep names and shapes in
 * sync with that file; anything frontend-only is marked as such.
 */

import type { PlanIntake } from './intake-types.ts';
export type { Recovery, RecoveryInput } from '../../../../api/src/modules/civic/contracts.ts';
import type { ResearchProgress } from './research-types.ts';
export type { ResearchProgress } from './research-types.ts';
export type {
  IntakeAnswer,
  IntakeQuestion,
  IntakeQuestions,
  ResearchBrief,
  PlanIntake,
  IntakeInput,
  IntakeOperation,
} from './intake-types.ts';

export type ReviewStatus = 'reviewed' | 'unreviewed' | 'rejected';

export interface Why {
  status: 'known' | 'unknown' | 'missing_evidence' | 'conflicting_evidence' | 'stale' | 'unsupported';
  text: string | null;
  conditionIds: string[];
  requirementGroupIds: string[];
  evidenceIds: string[];
  reviewedAt: string | null;
}

export interface Evidence {
  id: string;
  claimId: string;
  claimText: string;
  sourceId: string;
  sourceVersionId: string;
  sourceTitle: string;
  sourceUrl: string;
  sourceType: 'official' | 'third_party' | 'community' | 'synthetic';
  jurisdictionId: string;
  excerpt: string;
  pageNumber: number | null;
  section: string | null;
  fetchedAt: string;
  reviewedAt: string | null;
  publishedDate: string | null;
  effectiveDate: string | null;
  reviewStatus: ReviewStatus;
}

export interface Procedure {
  id: string;
  versionId: string;
  jurisdictionId: string;
  title: string;
  status: 'research' | 'fixture';
}

export type ApplicantRole = 'self' | 'family_member' | 'authorized_representative' | 'other';

export type AnswerValue = string | number | boolean | null;

export interface PersonalState {
  answers: Record<string, AnswerValue>;
  declaredRequirementIds: string[];
  completedStepIds: string[];
  applicantRole: ApplicantRole | null;
}

export interface Question {
  id: string;
  text: string;
  type: 'boolean' | 'choice' | 'text' | 'number';
  options: { value: string; label: string }[];
  evidenceIds: string[];
  why: Why;
  /**
   * FRONTEND-ONLY (not in contract 0.2.1-draft): whether the roadmap can be shown
   * without this answer. Proposed addition for the backend.
   */
  required?: boolean;
  /** FRONTEND-ONLY: short hint shown under the question. */
  hint?: string;
}

export interface Condition {
  id: string;
  answerKey: string;
  operator: 'equals';
  value: string | number | boolean;
  evidenceIds: string[];
}

export interface Fee {
  /** 0.2.3: stable fee identity used to de-duplicate shared fees. */
  id?: string;
  /** 0.2.3 */
  amountKind?: 'fixed' | 'variable' | 'unknown';
  status: 'unknown' | 'published';
  amount: number | null;
  currency: string | null;
  note: string | null;
  evidenceIds: string[];
}

export interface StepNode {
  id: string;
  kind: 'step';
  title: string;
  description: string;
  conditionId: string | null;
  actionable: boolean;
  department: { id: string; name: string } | null;
  office: { id: string; name: string; address: string | null } | null;
  applicationUrl: string | null;
  formUrl: string | null;
  fee: Fee;
  evidenceIds: string[];
  reviewStatus: ReviewStatus;
  why: Why;
  /** 0.2.3 */
  timingWindows?: TimingWindow[];
  /** 0.2.3 */
  visitDetails?: {
    counter?: string | null;
    purpose?: string | null;
    askFor?: string | null;
    currentAction?: string | null;
  };
}

export interface TimingWindow {
  id: string;
  stepId: string;
  kind: 'processing' | 'waiting';
  quantity: number | null;
  unit: 'working_days' | 'calendar_days' | 'hours' | 'weeks' | 'months' | null;
  qualifier: string | null;
  evidenceIds: string[];
}

export interface RequirementNode {
  id: string;
  kind: 'requirement';
  requirementKind: 'document' | 'prerequisite';
  title: string;
  description: string;
  evidenceIds: string[];
  reviewStatus: ReviewStatus;
  why: Why;
}

export type GraphNode = StepNode | RequirementNode;

export interface RequirementGroup {
  id: string;
  targetStepId: string;
  mode: 'all' | 'any';
  memberNodeIds: string[];
  conditionId: string | null;
  evidenceIds: string[];
  /** 0.2.3: recommended/informational groups never block a step. */
  classification?: 'required' | 'recommended' | 'informational';
}

export interface Edge {
  id: string;
  sourceNodeId: string;
  targetStepId: string;
  requirementGroupId: string;
  evidenceIds: string[];
}

export interface ParallelGroup {
  id: string;
  stepIds: string[];
  evidenceIds: string[];
}

export interface UnmetGroup {
  groupId: string;
  mode: 'all' | 'any';
  missingNodeIds: string[];
  evidenceIds: string[];
}

export type TrafficLight = 'READY' | 'PREPARE' | 'BLOCKED' | 'UNKNOWN';

export interface EvaluatedStep {
  stepId: string;
  applicability: 'applicable' | 'not_applicable' | 'unknown';
  readiness: 'ready' | 'blocked' | 'needs_information' | null;
  completed: boolean;
  unmetGroups: UnmetGroup[];
  unresolvedConditionIds: string[];
  trafficLight: TrafficLight | null;
  statusLabel: string;
  statusReason: Why;
  preparationActionIds: string[];
}

export interface Warning {
  code: string;
  message: string;
  nodeIds: string[];
  evidenceIds: string[];
}

export interface Evaluation {
  steps: EvaluatedStep[];
  nextActionIds: string[];
  unresolvedQuestionIds: string[];
  progress: {
    completed: number;
    total: number;
    percent: number | null;
    provisional: boolean;
  };
  warnings: Warning[];
}

export interface Graph {
  schemaVersion: 2;
  contractVersion: string;
  dataMode: 'research' | 'synthetic' | 'unavailable';
  title: string;
  procedure: Procedure | null;
  state: PersonalState;
  questions: Question[];
  conditions: Condition[];
  nodes: GraphNode[];
  requirementGroups: RequirementGroup[];
  edges: Edge[];
  parallelGroups: ParallelGroup[];
  evidence: Evidence[];
  evaluation: Evaluation;
}

export interface Plan {
  intake?: PlanIntake | null;
  id: string;
  title: string;
  originalQuery: string | null;
  state: 'draft' | 'ready';
  revision: number;
  graphJson: Graph;
  activeRunId: string | null;
  createdAt: string;
  updatedAt: string;
  procedureVersionId: string | null;
  jurisdictionId: string | null;
}

export type PlanSummary = Omit<Plan, 'graphJson' | 'originalQuery' | 'intake'> & {
  /** Server-evaluated progress, including prerequisite and applicability checks. */
  progress?: Evaluation['progress'];
  /** Procedure title supplied by the plan-list endpoint. */
  procedureTitle?: string | null;
};

export interface PlanList {
  data: PlanSummary[];
  pagination: { limit: number; nextCursor: string | null };
}

export interface CreatePlanInput {
  title?: string;
  query?: string;
  jurisdictionId?: string | null;
  applicantRole?: ApplicantRole | null;
  /** FRONTEND-ONLY while there is no research run: which fake procedure to start from. */
  templateId?: string;
}

export type StateOperation =
  | { type: 'set_answer'; questionId: string; value: AnswerValue }
  | {
      type: 'set_requirement_available';
      requirementId: string;
      available: boolean;
    }
  | { type: 'set_step_completed'; stepId: string; completed: boolean }
  | { type: 'set_applicant_role'; role: ApplicantRole }
  | { type: 'set_jurisdiction'; jurisdictionId: string };

export interface StateInput {
  requestId: string;
  expectedRevision: number;
  operation: StateOperation;
}

export interface ApiError {
  message: string;
  code?: string;
  details?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Chat (POST /api/plans/{planId}/chat → Run → messages)
// ---------------------------------------------------------------------------

export interface TextPart {
  type: 'text';
  text: string;
}

export interface UIMessage {
  id: string;
  role: 'user' | 'assistant';
  /** The contract also allows graph/explanation parts; the UI renders text parts. */
  parts: TextPart[];
  metadata: {
    runId?: string;
    createdAt: string;
    completionState: 'streaming' | 'complete' | 'failed' | 'cancelled';
    sourceIds: string[];
    evidenceIds: string[];
  };
}

export interface MessageList {
  data: UIMessage[];
  pagination: { limit: number; nextCursor: string | null };
}

export interface ChatInput {
  requestId: string;
  expectedRevision: number;
  intent: 'generate' | 'revise' | 'ask' | 'intake';
  message: { id: string; role: 'user'; parts: [TextPart] };
}

export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface ChatAccepted {
  planId: string;
  runId: string;
  requestId: string;
  status: RunStatus;
  statusUrl: string;
  eventsUrl: string;
  cancelUrl: string;
}

export interface Run {
  id: string;
  planId: string;
  requestId: string;
  intent: 'generate' | 'revise' | 'ask' | 'simplify' | 'intake';
  status: RunStatus;
  stage:
    | 'queued'
    | 'planning'
    | 'searching'
    | 'extracting'
    | 'resolving'
    | 'evaluating'
    | 'simplifying'
    | 'validating'
    | 'saving'
    | 'done';
  baseRevision: number;
  committedRevision: number | null;
  progress: {
    sourcesDiscovered: number;
    sourcesExtracted: number;
    sourcesFailed: number;
    research?: ResearchProgress;
  };
  outcome:
    | 'intake_ready'
    | 'graph_updated'
    | 'answer_only'
    | 'needs_clarification'
    | 'unsupported'
    | 'insufficient_evidence'
    | 'explanation_created'
    | null;
  assistantMessageId: string | null;
  error: { code: string; message: string; retryable: boolean } | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  explanationId: string | null;
  resolution: RunResolution | null;
}

export interface RunResolution {
  status: 'needs_clarification' | 'unsupported';
  message: string;
  reasonCode: string | null;
  procedureVersionId: string | null;
  questions: Question[];
  requirementOptions: RequirementNode[];
}

/** Subset of the Navigator schema the UI reads (GET /api/plans/{id}/navigator). */
export interface Navigator {
  planId: string;
  revision: number;
  procedureVersionId: string | null;
  status: 'ready' | 'needs_clarification' | 'unsupported' | 'unknown';
  goal: string;
  questions: Question[];
  nextActionIds: string[];
  warnings: Warning[];
}

export function isTerminalRun(run: Pick<Run, 'status'>) {
  return run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled';
}
