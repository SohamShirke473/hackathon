/**
 * Real client for the civic API (`api/src/modules/civic/routes.ts`, contract in /openapi.json).
 *
 * - Sends the current Clerk session token as `Authorization: Bearer …`.
 * - Maps `{ message, code, details }` errors to `ApiRequestError`.
 * - Follows runs over SSE (fetch stream, so the auth header can be sent),
 *   reconnecting with `?after=` and falling back to slow polling.
 *   The API allows ~100 requests / 15 min, so never poll quickly.
 */

import { env } from '@/env.ts';
import { getSessionToken } from './auth-token.ts';
import { ApiRequestError, type PlansApi } from './client-types.ts';
import {
  isTerminalRun,
  type ChatAccepted,
  type ChatInput,
  type CreatePlanInput,
  type MessageList,
  type Navigator,
  type Plan,
  type PlanList,
  type Run,
  type StateInput,
} from './types.ts';

const BASE = env.VITE_API_URL.replace(/\/$/, '');
const POLL_MS = 4000;
const MAX_STREAM_RECONNECTS = 5;

const FRIENDLY: Record<string, string> = {
  RATE_LIMITED: 'Too many requests. Please wait a minute and try again.',
  RUN_IN_PROGRESS: 'Please wait — the assistant is still working on this plan.',
  REVISION_CONFLICT: 'This plan changed in another tab. We reloaded it — please try again.',
  UNAUTHORIZED: 'Your session has expired. Please sign in again.',
};

async function request<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const token = await getSessionToken();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? 'GET',
      signal: init.signal,
      headers: {
        Accept: 'application/json',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      'We couldn’t reach the server. Check your connection and that the API is running.'
    );
  }

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as {
      message?: string;
      code?: string;
      details?: Record<string, unknown>;
    } | null;
    const code = data?.code ?? (res.status === 401 ? 'UNAUTHORIZED' : res.status === 404 ? 'NOT_FOUND' : 'HTTP_ERROR');
    throw new ApiRequestError(
      res.status,
      code,
      FRIENDLY[code] ?? data?.message ?? `Request failed (${res.status})`,
      data?.details
    );
  }
  return (await res.json()) as T;
}

const planPath = (planId: string) => `/api/plans/${encodeURIComponent(planId)}`;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

interface SseEvent {
  id: number | null;
  type: string;
  data: unknown;
}

/** Parse one `text/event-stream` response, calling `onEvent` per event. Resolves at EOF. */
async function readEventStream(res: Response, onEvent: (event: SseEvent) => void) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value.replace(/\r\n/g, '\n');
    let boundary: number;
    while ((boundary = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      let id: number | null = null;
      let type = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue; // heartbeat/comment
        const colon = line.indexOf(':');
        const field = colon === -1 ? line : line.slice(0, colon);
        const val = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
        if (field === 'id') id = Number(val);
        else if (field === 'event') type = val;
        else if (field === 'data') data.push(val);
      }
      if (data.length === 0) continue;
      try {
        // The server sends the whole RunEvent envelope as data.
        const parsed = JSON.parse(data.join('\n')) as {
          sequence?: number;
          type?: string;
          data?: unknown;
        };
        onEvent({
          id: parsed.sequence ?? id,
          type: parsed.type ?? type,
          data: parsed.data ?? parsed,
        });
      } catch {
        // Ignore malformed frames; polling will catch up.
      }
    }
  }
}

export const httpPlansApi: PlansApi = {
  isMock: false,

  listPlans: () => request<PlanList>('/api/plans?limit=100'),

  getPlan: (planId) => request<Plan>(planPath(planId)),

  createPlan: (input: CreatePlanInput, idempotencyKey: string) =>
    request<Plan>('/api/plans', {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  deletePlan: (planId) => request<{ id: string }>(planPath(planId), { method: 'DELETE' }),

  updatePlanState: (planId, input: StateInput) =>
    request<Plan>(`${planPath(planId)}/state`, {
      method: 'PATCH',
      body: input,
    }),

  updateIntake: (planId, input) =>
    request<Plan>(`${planPath(planId)}/intake`, {
      method: 'PATCH',
      body: input,
    }),

  listMessages: (planId) => request<MessageList>(`${planPath(planId)}/messages?limit=100`),

  submitChat: (planId, input: ChatInput) =>
    request<ChatAccepted>(`${planPath(planId)}/chat`, {
      method: 'POST',
      body: input,
    }),

  getRun: (planId, runId) => request<Run>(`${planPath(planId)}/runs/${encodeURIComponent(runId)}`),

  cancelRun: (planId, runId) =>
    request<unknown>(`${planPath(planId)}/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' }),

  getNavigator: (planId) => request<Navigator>(`${planPath(planId)}/navigator`),
  getRecovery: (planId, input) => request(`${planPath(planId)}/recovery`, { method: 'POST', body: input }),
  refreshDocuments: (planId, input) => request(`${planPath(planId)}/documents/refresh`, { method: 'POST', body: input }),

  async watchRun(planId, runId, onUpdate, signal) {
    let latest: Run | null = null;
    let after: number | null = null;
    const update = (run: Run) => {
      latest = run;
      onUpdate(run);
    };

    for (let attempt = 0; attempt <= MAX_STREAM_RECONNECTS; attempt++) {
      try {
        const token = await getSessionToken();
        const res = await fetch(
          `${BASE}${planPath(planId)}/runs/${encodeURIComponent(runId)}/events${after !== null ? `?after=${after}` : ''}`,
          {
            signal,
            headers: {
              Accept: 'text/event-stream',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          }
        );
        if (res.status === 410)
          after = null; // cursor expired: reconnect fresh
        else if (!res.ok || !res.body)
          break; // fall back to polling
        else {
          await readEventStream(res, (event) => {
            if (event.id !== null) after = event.id;
            if (['snapshot', 'completed', 'failed', 'cancelled'].includes(event.type)) {
              update(event.data as Run);
            } else if (event.type === 'progress' && latest) {
              const progress = event.data as Pick<Run, 'stage' | 'progress'>;
              update({
                ...(latest as Run),
                stage: progress.stage,
                progress: progress.progress,
              });
            }
          });
          if (latest && isTerminalRun(latest)) break;
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
      }
      await sleep(2000, signal);
    }

    // Authoritative terminal state (and polling fallback if streaming isn't available).
    for (;;) {
      const run = await request<Run>(`${planPath(planId)}/runs/${encodeURIComponent(runId)}`, { signal });
      update(run);
      if (isTerminalRun(run)) return run;
      await sleep(POLL_MS, signal);
    }
  },
};
