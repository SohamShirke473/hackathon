import type {
  ChatAccepted,
  ChatInput,
  CreatePlanInput,
  MessageList,
  Navigator,
  Plan,
  PlanList,
  Run,
  StateInput,
  IntakeInput,
  Recovery,
  RecoveryInput,
} from './types.ts';

/** Everything the UI needs from the plans API. The mock and the real client both implement it. */
export interface PlansApi {
  /** true for the in-browser mock (saved intake followed by synthetic graphs). */
  readonly isMock: boolean;
  listPlans(): Promise<PlanList>;
  getPlan(planId: string): Promise<Plan>;
  /** `idempotencyKey` must stay the same when retrying the same create action. */
  createPlan(input: CreatePlanInput, idempotencyKey: string): Promise<Plan>;
  deletePlan(planId: string): Promise<{ id: string }>;
  updatePlanState(planId: string, input: StateInput): Promise<Plan>;
  updateIntake(planId: string, input: IntakeInput): Promise<Plan>;
  listMessages(planId: string): Promise<MessageList>;
  submitChat(planId: string, input: ChatInput): Promise<ChatAccepted>;
  getRun(planId: string, runId: string): Promise<Run>;
  cancelRun(planId: string, runId: string): Promise<unknown>;
  getNavigator(planId: string): Promise<Navigator>;
  getRecovery(planId: string, input: RecoveryInput): Promise<Recovery>;
  refreshDocuments(planId: string, input: { expectedRevision: number; stepId: string }): Promise<{ plan: Plan; message: string }>;
  /**
   * Follow a run until it finishes (SSE with polling fallback). Calls `onUpdate`
   * with each new run snapshot and resolves with the terminal run.
   */
  watchRun(planId: string, runId: string, onUpdate: (run: Run) => void, signal?: AbortSignal): Promise<Run>;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
