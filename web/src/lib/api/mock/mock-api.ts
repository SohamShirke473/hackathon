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
  return { answers: {}, declaredRequirementIds: [], completedStepIds: [], applicantRole: null };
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

const delay = <T,>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), LATENCY_MS));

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
    originalQuery: null,
    state: 'ready',
    revision: stored.revision,
    graphJson: { ...template.graph, title: stored.title, state: stored.state, evaluation },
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

export const mockPlansApi: PlansApi = {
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

  async createPlan(input: CreatePlanInput): Promise<Plan> {
    const template =
      PROCEDURE_TEMPLATES.find((t) => t.id === input.templateId) ?? templateForQuery(input.query ?? input.title ?? '');
    const now = new Date().toISOString();
    const stored: StoredPlan = {
      id: crypto.randomUUID(),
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
        state = { ...state, completedStepIds: toggle(state.completedStepIds, op.stepId, op.completed) };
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

    const next: StoredPlan = { ...stored, state, revision: stored.revision + 1, updatedAt: new Date().toISOString() };
    saveStore({ ...loadStore(), [planId]: next });
    return delay(toPlan(next));
  },

  async listMessages(planId: string): Promise<MessageList> {
    getStored(planId);
    return delay({ data: loadMessages()[planId] ?? [], pagination: { limit: 100, nextCursor: null } });
  },

  async submitChat(planId: string, input: ChatInput): Promise<ChatAccepted> {
    const stored = getStored(planId);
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
      metadata: { runId, createdAt: now, completionState: 'complete', sourceIds: [], evidenceIds: [] },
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
      if (!current) return;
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
    if (!isTerminalRun(run)) runs.set(runId, { ...run, status: 'cancelled', finishedAt: new Date().toISOString() });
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
