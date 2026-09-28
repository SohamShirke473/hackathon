/**
 * In-browser MOCK of the plans API (contract 0.2.1-draft).
 *
 * Plans and personal state (answers, declared documents, completed steps) are
 * saved in localStorage so they survive reloads. Replace with the real client in
 * `../client.ts` once the backend is live.
 */

import {
  isTerminalRun,
  type ChatAccepted,
  type ChatInput,
  type CreatePlanInput,
  type MessageList,
  type Navigator,
  type PersonalState,
  type Plan,
  type PlanList,
  type PlanSummary,
  type Run,
  type StateInput,
  type UIMessage,
  type PlanIntake,
  type IntakeInput,
} from '../types.ts';
import { ApiRequestError, type PlansApi } from '../client-types.ts';
import { answerQuestion } from './chat-answers.ts';
import { evaluateGraph } from './evaluate.ts';
import { PROCEDURE_TEMPLATES, SEED_PLANS, type ProcedureTemplate } from './fixtures.ts';

const STORAGE_KEY = 'civic-navigator.plans.v1';
const MESSAGES_KEY = 'civic-navigator.messages.v1';
const LATENCY_MS = 150;
/** How long the mock assistant "thinks" before answering. */
const ANSWER_DELAY_MS = 900;

interface StoredPlan {
  originalQuery?: string;
  phase?: 'draft' | 'ready';
  intake?: PlanIntake | null;
  createKey?: string;
  createHash?: string;
  operations?: Record<string, { hash: string; result: Plan | ChatAccepted }>;
  id: string;
  templateId: string;
  title: string;
  state: PersonalState;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

type Store = Record<string, StoredPlan>;

let memoryStore: Store | null = null;

function emptyState(): PersonalState {
  return {
    answers: {},
    declaredRequirementIds: [],
    completedStepIds: [],
    applicantRole: null,
  };
}

function seedStore(): Store {
  const store: Store = {};
  for (const seed of SEED_PLANS) {
    const at = new Date(Date.now() - seed.daysAgo * 86_400_000).toISOString();
    store[seed.id] = {
      id: seed.id,
      templateId: seed.templateId,
      title: seed.title,
      state: {
        ...emptyState(),
        answers: seed.answers,
        completedStepIds: seed.completedStepIds,
        declaredRequirementIds: seed.declaredRequirementIds,
      },
      revision: 1,
      createdAt: at,
      updatedAt: at,
    };
  }
  return store;
}

function loadStore(): Store {
  if (memoryStore) return memoryStore;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    memoryStore = raw ? (JSON.parse(raw) as Store) : seedStore();
  } catch {
    memoryStore = seedStore();
  }
  saveStore(memoryStore);
  return memoryStore;
}

function saveStore(store: Store) {
  memoryStore = store;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Private mode / storage blocked: keep working in memory for this session.
  }
}

// --- Chat messages (localStorage) and runs (memory) ---------------------------

let memoryMessages: Record<string, UIMessage[]> | null = null;
const runs = new Map<string, Run>();

function loadMessages(): Record<string, UIMessage[]> {
  if (memoryMessages) return memoryMessages;
  try {
    const raw = localStorage.getItem(MESSAGES_KEY);
    memoryMessages = raw ? (JSON.parse(raw) as Record<string, UIMessage[]>) : {};
  } catch {
    memoryMessages = {};
  }
  return memoryMessages;
}

function saveMessages(all: Record<string, UIMessage[]>) {
  memoryMessages = all;
  try {
    localStorage.setItem(MESSAGES_KEY, JSON.stringify(all));
  } catch {
    // Storage blocked: keep messages in memory for this session.
  }
}

function appendMessage(planId: string, message: UIMessage) {
  const all = loadMessages();
  saveMessages({ ...all, [planId]: [...(all[planId] ?? []), message] });
}

const delay = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), LATENCY_MS));

function templateFor(stored: StoredPlan): ProcedureTemplate {
  const template = PROCEDURE_TEMPLATES.find((t) => t.id === stored.templateId);
  if (!template) throw new ApiRequestError(404, 'NOT_FOUND', 'This plan uses a procedure that no longer exists.');
  return template;
}

function toPlan(stored: StoredPlan): Plan {
  const template = templateFor(stored);
  const evaluation = evaluateGraph(template.graph, stored.state);
  return {
    id: stored.id,
    title: stored.title,
    originalQuery: stored.originalQuery ?? null,
    state: stored.phase ?? 'ready',
    intake: stored.intake ?? null,
    revision: stored.revision,
    graphJson: {
      ...template.graph,
      title: stored.title,
      state: stored.state,
      evaluation,
    },
    activeRunId: null,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    procedureVersionId: template.graph.procedure?.versionId ?? null,
    jurisdictionId: template.jurisdictionId,
  };
}

function toSummary(stored: StoredPlan): PlanSummary {
  const plan = toPlan(stored);
  return {
    id: plan.id,
    title: plan.title,
    state: plan.state,
    revision: plan.revision,
    activeRunId: plan.activeRunId,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    procedureVersionId: plan.procedureVersionId,
    jurisdictionId: plan.jurisdictionId,
    progress: plan.graphJson.evaluation.progress,
    procedureTitle: plan.graphJson.procedure?.title ?? null,
  };
}

function getStored(planId: string): StoredPlan {
  const stored = loadStore()[planId];
  if (!stored) throw new ApiRequestError(404, 'NOT_FOUND', 'We could not find this plan. It may have been deleted.');
  return stored;
}

function toggle(list: string[], id: string, on: boolean) {
  const without = list.filter((x) => x !== id);
  return on ? [...without, id] : without;
}

/** The mock has no research: pick the closest sample procedure from the user's words. */
function templateForQuery(query: string): ProcedureTemplate {
  const q = query.toLowerCase();
  const shop = /(shop|store|food|restaurant|stall|gumasta|business|fssai|signboard)/.test(q);
  return PROCEDURE_TEMPLATES[shop ? 1 : 0];
}

export const mockPlansApi: PlansApi & {
  updateIntake(planId: string, input: IntakeInput): Promise<Plan>;
} = {
  isMock: true,

  async listPlans(): Promise<PlanList> {
    const data = Object.values(loadStore())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id))
      .map(toSummary);
    return delay({ data, pagination: { limit: 20, nextCursor: null } });
  },

  async getPlan(planId: string): Promise<Plan> {
    return delay(toPlan(getStored(planId)));
  },

  async createPlan(input: CreatePlanInput, idempotencyKey: string): Promise<Plan> {
    const existing = Object.values(loadStore()).find((p) => p.createKey === idempotencyKey);
    if (existing) {
      if (existing.createHash !== JSON.stringify(input))
        throw new ApiRequestError(409, 'IDEMPOTENCY_CONFLICT', 'The create request changed.');
      return delay(toPlan(existing));
    }
    const template =
      PROCEDURE_TEMPLATES.find((t) => t.id === input.templateId) ?? templateForQuery(input.query ?? input.title ?? '');
    const now = new Date().toISOString();
    const stored: StoredPlan = {
      id: crypto.randomUUID(),
      originalQuery: input.query,
      phase: 'draft',
      intake: null,
      createKey: idempotencyKey,
      createHash: JSON.stringify(input),
      templateId: template.id,
      title: input.title?.trim() || template.title,
      state: emptyState(),
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    saveStore({ ...loadStore(), [stored.id]: stored });
    return delay(toPlan(stored));
  },

  async deletePlan(planId: string): Promise<{ id: string }> {
    getStored(planId);
    const { [planId]: _removed, ...rest } = loadStore();
    void _removed;
    saveStore(rest);
    const { [planId]: _messages, ...otherMessages } = loadMessages();
    void _messages;
    saveMessages(otherMessages);
    return delay({ id: planId });
  },

  async updatePlanState(planId: string, input: StateInput): Promise<Plan> {
    const stored = getStored(planId);
    if (input.expectedRevision !== stored.revision) {
      throw new ApiRequestError(409, 'REVISION_CONFLICT', 'The plan changed. Reload it before saving.', {
        expectedRevision: input.expectedRevision,
        currentRevision: stored.revision,
      });
    }

    const graph = templateFor(stored).graph;
    const op = input.operation;
    let state = stored.state;

    switch (op.type) {
      case 'set_answer': {
        if (!graph.questions.some((q) => q.id === op.questionId)) {
          throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Unknown question.');
        }
        const answers = { ...state.answers };
        if (op.value === null) delete answers[op.questionId];
        else answers[op.questionId] = op.value;
        state = { ...state, answers };
        break;
      }
      case 'set_step_completed':
        if (!graph.nodes.some((n) => n.id === op.stepId && n.kind === 'step')) {
          throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Unknown step.');
        }
        state = {
          ...state,
          completedStepIds: toggle(state.completedStepIds, op.stepId, op.completed),
        };
        break;
      case 'set_requirement_available':
        if (!graph.nodes.some((n) => n.id === op.requirementId && n.kind === 'requirement')) {
          throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Unknown document.');
        }
        state = {
          ...state,
          declaredRequirementIds: toggle(state.declaredRequirementIds, op.requirementId, op.available),
        };
        break;
      case 'set_applicant_role':
        state = { ...state, applicantRole: op.role };
        break;
      case 'set_jurisdiction':
        throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Jurisdiction can only change on a draft plan.');
    }

    const next: StoredPlan = {
      ...stored,
      state,
      revision: stored.revision + 1,
      updatedAt: new Date().toISOString(),
    };
    saveStore({ ...loadStore(), [planId]: next });
    return delay(toPlan(next));
  },

  async listMessages(planId: string): Promise<MessageList> {
    getStored(planId);
    return delay({
      data: loadMessages()[planId] ?? [],
      pagination: { limit: 100, nextCursor: null },
    });
  },

  async updateIntake(planId: string, input: IntakeInput): Promise<Plan> {
    const stored = structuredClone(getStored(planId));
    const hash = JSON.stringify(input);
    const previous = stored.operations?.[input.requestId];
    if (previous) {
      if (previous.hash !== hash) throw new ApiRequestError(409, 'IDEMPOTENCY_CONFLICT', 'The request changed.');
      return delay(previous.result as Plan);
    }
    if (input.expectedRevision !== stored.revision)
      throw new ApiRequestError(409, 'REVISION_CONFLICT', 'Reload this plan before saving.');
    const intake = stored.intake;
    if (!intake || stored.phase !== 'draft')
      throw new ApiRequestError(409, 'INTAKE_NOT_READY', 'Prepare questions first.');
    const op = input.operation;
    if (op.type === 'set_answer') {
      const q = intake.questions.find((q) => q.id === op.questionId);
      if (!q) throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Unknown question.');
      if (op.answer.status === 'answered') {
        const value = op.answer.value;
        if (
          (q.type === 'boolean' && typeof value !== 'boolean') ||
          (q.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) ||
          (['text', 'choice'].includes(q.type) &&
            (typeof value !== 'string' || !value.trim() || value.length > 1000)) ||
          (q.type === 'choice' && !q.options.some((o) => o.value === value))
        )
          throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Check your answer.');
      }
      intake.answers[q.id] = op.answer;
    } else if (op.type === 'set_additional_context') {
      if (op.value.length > 1000) throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Context is too long.');
      intake.additionalContext = op.value;
    }
    const complete = intake.questions.every((q) => Object.hasOwn(intake.answers, q.id));
    if (op.type === 'confirm' && !complete)
      throw new ApiRequestError(409, 'INTAKE_INCOMPLETE', 'Answer each question or choose Not sure.');
    const confirmedContext = intake.questions.flatMap((q) => {
      const a = intake.answers[q.id];
      return a?.status === 'answered' ? [{ questionId: q.id, question: q.text, value: a.value }] : [];
    });
    const unknowns = intake.questions
      .filter((q) => intake.answers[q.id]?.status !== 'answered')
      .map((q) => ({ questionId: q.id, question: q.text }));
    intake.brief = complete
      ? {
          version: 1,
          originalQuery: stored.originalQuery ?? stored.title,
          confirmedContext,
          unknowns,
          additionalContext: intake.additionalContext,
          searchQuery: [stored.originalQuery, ...confirmedContext.map((c) => c.value)].join(' ').slice(0, 500),
          renderedText: [
            stored.originalQuery,
            ...confirmedContext.map((c) => `${c.question}: ${c.value}`),
            ...unknowns.map((q) => `Unknown: ${q.question}`),
            intake.additionalContext,
          ].join('\n'),
        }
      : null;
    if (intake.brief && intake.brief.renderedText.length > 8000)
      throw new ApiRequestError(400, 'BRIEF_TOO_LONG', 'Shorten your context.');
    intake.status = op.type === 'confirm' ? 'confirmed' : complete ? 'ready' : 'questions_ready';
    intake.confirmedAt = op.type === 'confirm' ? new Date().toISOString() : null;
    stored.revision++;
    stored.updatedAt = new Date().toISOString();
    const result = toPlan(stored);
    stored.operations = {
      ...stored.operations,
      [input.requestId]: { hash, result },
    };
    saveStore({ ...loadStore(), [planId]: stored });
    return delay(result);
  },

  async submitChat(planId: string, input: ChatInput): Promise<ChatAccepted> {
    const stored = getStored(planId);
    if (input.intent === 'intake' || input.intent === 'generate') {
      const hash = JSON.stringify(input);
      const previous = stored.operations?.[input.requestId];
      if (previous) {
        if (previous.hash !== hash) throw new ApiRequestError(409, 'IDEMPOTENCY_CONFLICT', 'The request changed.');
        return delay(previous.result as ChatAccepted);
      }
      if (input.expectedRevision !== stored.revision)
        throw new ApiRequestError(409, 'REVISION_CONFLICT', 'Reload this plan before continuing.');
      if (stored.phase !== 'draft')
        throw new ApiRequestError(409, 'PLAN_ALREADY_GENERATED', 'This plan already has a graph.');
      if (input.intent === 'intake') {
        if (stored.intake) throw new ApiRequestError(409, 'INTAKE_ALREADY_PREPARED', 'Questions are already saved.');
        stored.intake = {
          id: crypto.randomUUID(),
          status: 'questions_ready',
          answers: {},
          additionalContext: '',
          brief: null,
          confirmedAt: null,
          intakeTurnsUsed: 1,
          questions: [
            {
              id: 'intake_location',
              topic: 'location',
              text: 'Which city and state is this for?',
              type: 'text',
              options: [],
              reason: 'Procedures can vary by location.',
            },
            {
              id: 'intake_stage',
              topic: 'stage',
              text: 'What stage are you at?',
              type: 'choice',
              options: [
                { value: 'not_started', label: 'Not started' },
                { value: 'submitted', label: 'Application submitted' },
              ],
              reason: 'This helps focus on your next steps.',
            },
          ],
        };
      } else {
        if (stored.intake?.status !== 'confirmed')
          throw new ApiRequestError(409, 'INTAKE_NOT_CONFIRMED', 'Confirm the summary first.');
        stored.phase = 'ready';
      }
      const at = new Date().toISOString();
      const runId = crypto.randomUUID();
      const base = `/api/plans/${planId}/runs/${runId}`;
      const result: ChatAccepted = {
        planId,
        runId,
        requestId: input.requestId,
        status: 'completed',
        statusUrl: base,
        eventsUrl: `${base}/events`,
        cancelUrl: `${base}/cancel`,
      };
      runs.set(runId, {
        id: runId,
        planId,
        requestId: input.requestId,
        intent: input.intent,
        status: 'completed',
        stage: 'done',
        baseRevision: stored.revision,
        committedRevision: input.intent === 'generate' ? stored.revision + 1 : null,
        progress: {
          sourcesDiscovered: 0,
          sourcesExtracted: 0,
          sourcesFailed: 0,
        },
        outcome: input.intent === 'intake' ? 'intake_ready' : 'graph_updated',
        assistantMessageId: null,
        error: null,
        createdAt: at,
        updatedAt: at,
        finishedAt: at,
        explanationId: null,
        resolution: null,
      });
      stored.revision++;
      stored.updatedAt = at;
      stored.operations = {
        ...stored.operations,
        [input.requestId]: { hash, result },
      };
      saveStore({ ...loadStore(), [planId]: stored });
      return delay(result);
    }
    if (input.intent !== 'ask') {
      throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Only questions are supported until research is available.');
    }
    const text = input.message.parts[0]?.text.trim() ?? '';
    if (!text) throw new ApiRequestError(400, 'VALIDATION_ERROR', 'Type a question first.');
    if ([...runs.values()].some((r) => r.planId === planId && (r.status === 'queued' || r.status === 'running'))) {
      throw new ApiRequestError(409, 'RUN_IN_PROGRESS', 'Please wait for the current answer.');
    }

    const now = new Date().toISOString();
    const runId = crypto.randomUUID();
    appendMessage(planId, {
      id: input.message.id,
      role: 'user',
      parts: [{ type: 'text', text }],
      metadata: {
        runId,
        createdAt: now,
        completionState: 'complete',
        sourceIds: [],
        evidenceIds: [],
      },
    });

    const run: Run = {
      id: runId,
      planId,
      requestId: input.requestId,
      intent: 'ask',
      status: 'running',
      stage: 'planning',
      baseRevision: stored.revision,
      committedRevision: null,
      progress: { sourcesDiscovered: 0, sourcesExtracted: 0, sourcesFailed: 0 },
      outcome: null,
      assistantMessageId: null,
      error: null,
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
      explanationId: null,
      resolution: null,
    };
    runs.set(runId, run);

    setTimeout(() => {
      const current = loadStore()[planId];
      if (!current || isTerminalRun(runs.get(runId)!)) return;
      const answer = answerQuestion(toPlan(current), text);
      const messageId = crypto.randomUUID();
      const finishedAt = new Date().toISOString();
      appendMessage(planId, {
        id: messageId,
        role: 'assistant',
        parts: [{ type: 'text', text: answer.text }],
        metadata: {
          runId,
          createdAt: finishedAt,
          completionState: 'complete',
          sourceIds: [],
          evidenceIds: [...new Set(answer.evidenceIds)],
        },
      });
      runs.set(runId, {
        ...run,
        status: 'completed',
        stage: 'done',
        outcome: 'answer_only',
        assistantMessageId: messageId,
        updatedAt: finishedAt,
        finishedAt,
      });
    }, ANSWER_DELAY_MS);

    const base = `/api/plans/${planId}/runs/${runId}`;
    return delay({
      planId,
      runId,
      requestId: input.requestId,
      status: 'running',
      statusUrl: base,
      eventsUrl: `${base}/events`,
      cancelUrl: `${base}/cancel`,
    });
  },

  async getRun(planId: string, runId: string): Promise<Run> {
    const run = runs.get(runId);
    if (!run || run.planId !== planId) throw new ApiRequestError(404, 'NOT_FOUND', 'Run not found.');
    return delay(run);
  },

  async cancelRun(planId: string, runId: string) {
    const run = await this.getRun(planId, runId);
    if (!isTerminalRun(run))
      runs.set(runId, {
        ...run,
        status: 'cancelled',
        finishedAt: new Date().toISOString(),
      });
    return { runId, status: 'cancelled' };
  },

  async getNavigator(planId: string): Promise<Navigator> {
    const plan = toPlan(getStored(planId));
    return delay({
      planId,
      revision: plan.revision,
      procedureVersionId: plan.procedureVersionId,
      status: 'ready',
      goal: plan.title,
      questions: plan.graphJson.questions,
      nextActionIds: plan.graphJson.evaluation.nextActionIds,
      warnings: plan.graphJson.evaluation.warnings,
    });
  },
  async getRecovery(planId, input) {
    const plan = toPlan(getStored(planId));
    if (plan.revision !== input.expectedRevision) throw new ApiRequestError(409, 'REVISION_CONFLICT', 'Reload the current plan.');
    const step = plan.graphJson.nodes.find(n => n.id === input.stepId);
    return { planId, revision: plan.revision, stepId: input.stepId, issue: input.issue,
      status: step ? 'known' : 'unknown', known: step ? [step.description] : [],
      unknown: ['This is sample guidance. Check the cited sources.'], evidenceIds: step?.evidenceIds ?? [],
      blockers: [], nextActionIds: plan.graphJson.evaluation.nextActionIds, actions: [],
      siteAvailability: 'not_checked', siteCheckedAt: null };
  },
  async refreshDocuments(planId) {
    return { plan: toPlan(getStored(planId)), message: 'Sample mode uses its saved checklist; live document research is available on real plans.' };
  },

  async watchRun(planId, runId, onUpdate, signal) {
    for (;;) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const run = await this.getRun(planId, runId);
      onUpdate(run);
      if (isTerminalRun(run)) return run;
      await new Promise((r) => setTimeout(r, 400));
    }
  },
};
