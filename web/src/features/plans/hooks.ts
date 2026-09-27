import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { plansApi } from '@/lib/api/client.ts';
import {
  isTerminalRun,
  type CreatePlanInput,
  type MessageList,
  type Plan,
  type Run,
  type StateOperation,
  type UIMessage,
  type IntakeInput,
  type IntakeOperation,
  type ChatInput,
} from '@/lib/api/types.ts';

export const planKeys = {
  all: ['plans'] as const,
  list: () => ['plans', 'list'] as const,
  detail: (planId: string) => ['plans', 'detail', planId] as const,
  messages: (planId: string) => ['plans', 'messages', planId] as const,
  navigator: (planId: string) => ['plans', 'navigator', planId] as const,
  run: (planId: string, runId: string) => ['plans', 'run', planId, runId] as const,
};

export function usePlans(enabled = true) {
  return useQuery({
    queryKey: planKeys.list(),
    queryFn: () => plansApi.listPlans(),
    enabled,
  });
}

export function usePlan(planId: string) {
  return useQuery({
    queryKey: planKeys.detail(planId),
    queryFn: () => plansApi.getPlan(planId),
    retry: false,
  });
}

export function useNavigator(planId: string, enabled: boolean) {
  return useQuery({
    queryKey: planKeys.navigator(planId),
    queryFn: () => plansApi.getNavigator(planId),
    enabled,
  });
}

export function useRun(planId: string, runId: string | null | undefined) {
  return useQuery({
    queryKey: planKeys.run(planId, runId ?? ''),
    queryFn: () => plansApi.getRun(planId, runId!),
    enabled: Boolean(runId),
    staleTime: Infinity,
  });
}

/** Revision to send as `expectedRevision`, from the cached plan. */
function cachedRevision(queryClient: ReturnType<typeof useQueryClient>, planId: string) {
  return queryClient.getQueryData<Plan>(planKeys.detail(planId))?.revision ?? 1;
}

function userMessage(text: string) {
  return {
    id: crypto.randomUUID(),
    role: 'user' as const,
    parts: [{ type: 'text' as const, text }] as [{ type: 'text'; text: string }],
  };
}

/**
 * Save the query and prepare questions. Never start research before confirmation.
 */
export function useCreatePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePlanInput & { idempotencyKey: string }) => {
      const { idempotencyKey, ...body } = input;
      const plan = await plansApi.createPlan(body, idempotencyKey);
      queryClient.setQueryData(planKeys.detail(plan.id), plan);
      if (plan.state === 'draft' && !plan.intake && body.query) {
        try {
          await plansApi.submitChat(plan.id, {
            requestId: idempotencyKey,
            expectedRevision: plan.revision,
            intent: 'intake',
            message: { ...userMessage(body.query), id: idempotencyKey },
          });
        } catch {
          // The draft is saved. Its screen offers an explicit retry if intake was not accepted.
        }
      }
      const saved = await plansApi.getPlan(plan.id).catch(() => plan);
      queryClient.setQueryData(planKeys.detail(plan.id), saved);
      return saved;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.list() }),
  });
}

export function usePrepareIntake(planId: string) {
  const queryClient = useQueryClient();
  const attempt = useRef<ChatInput | null>(null);
  return useMutation({
    mutationFn: async () => {
      const plan = await plansApi.getPlan(planId);
      if (plan.activeRunId || (plan.intake && !['preparing', 'failed'].includes(plan.intake.status))) return;
      attempt.current ??= {
        requestId: crypto.randomUUID(),
        expectedRevision: plan.revision,
        intent: 'intake',
        message: userMessage(plan.originalQuery ?? plan.title),
      };
      await plansApi.submitChat(planId, attempt.current);
      attempt.current = null;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) }),
    onError: (error) => {
      if ('status' in error && error.status === 409) attempt.current = null;
    },
  });
}

export function useUpdateIntake(planId: string) {
  const queryClient = useQueryClient();
  const attempt = useRef<IntakeInput | null>(null);
  return useMutation({
    mutationFn: async (operation: IntakeOperation) => {
      if (!attempt.current || JSON.stringify(attempt.current.operation) !== JSON.stringify(operation))
        attempt.current = {
          requestId: crypto.randomUUID(),
          expectedRevision: cachedRevision(queryClient, planId),
          operation,
        };
      await plansApi.updateIntake(planId, attempt.current);
      attempt.current = null;
      // Refetch avoids overwriting newer state with an old idempotent response.
      const plan = await plansApi.getPlan(planId);
      queryClient.setQueryData(planKeys.detail(planId), plan);
      return plan;
    },
    onError: (error) => {
      if ('status' in error && error.status === 409) attempt.current = null;
      void queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) });
    },
  });
}

export function useBuildRoadmap(planId: string) {
  const queryClient = useQueryClient();
  const attempt = useRef<ChatInput | null>(null);
  return useMutation({
    mutationFn: async () => {
      if (!attempt.current) {
        let plan = await plansApi.getPlan(planId);
        if (plan.activeRunId || plan.state === 'ready') return;
        if (plan.intake?.status !== 'confirmed') {
          plan = await plansApi.updateIntake(planId, {
            requestId: crypto.randomUUID(),
            expectedRevision: plan.revision,
            operation: { type: 'confirm' },
          });
          queryClient.setQueryData(planKeys.detail(planId), plan);
        }
        attempt.current = {
          requestId: crypto.randomUUID(),
          expectedRevision: plan.revision,
          intent: 'generate',
          message: userMessage(plan.originalQuery ?? plan.title),
        };
      }
      await plansApi.submitChat(planId, attempt.current);
      attempt.current = null;
    },
    onError: (error) => {
      if ('status' in error && error.status === 409) attempt.current = null;
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) });
      void queryClient.invalidateQueries({ queryKey: planKeys.list() });
      void queryClient.invalidateQueries({
        queryKey: planKeys.messages(planId),
      });
    },
  });
}

/** Start (or restart) research on a draft plan, e.g. after answering clarification questions. */
export function useStartResearch(planId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) =>
      plansApi.submitChat(planId, {
        requestId: crypto.randomUUID(),
        expectedRevision: cachedRevision(queryClient, planId),
        intent: 'generate',
        message: userMessage(text),
      }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) });
      void queryClient.invalidateQueries({
        queryKey: planKeys.messages(planId),
      });
    },
  });
}

/**
 * Follow the plan's active run live. When it finishes, refetch the plan,
 * navigator and messages so the page shows the result.
 */
export function useActiveRun(planId: string, runId: string | null) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!runId) return;
    const controller = new AbortController();
    plansApi
      .watchRun(planId, runId, setRun, controller.signal)
      .then((finished) => {
        queryClient.setQueryData(planKeys.run(planId, runId), finished);
        void queryClient.invalidateQueries({
          queryKey: planKeys.detail(planId),
        });
        void queryClient.invalidateQueries({
          queryKey: planKeys.navigator(planId),
        });
        void queryClient.invalidateQueries({
          queryKey: planKeys.messages(planId),
        });
        void queryClient.invalidateQueries({ queryKey: planKeys.list() });
      })
      .catch((e: Error) => {
        if (e.name !== 'AbortError') setError(e);
      });
    return () => controller.abort();
  }, [planId, runId, queryClient]);

  return { run: run?.id === runId ? run : null, error };
}

export function useCancelRun(planId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => plansApi.cancelRun(planId, runId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) }),
  });
}

export function useDeletePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => plansApi.deletePlan(planId),
    onSuccess: ({ id }) => {
      queryClient.removeQueries({ queryKey: planKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: planKeys.list() });
    },
  });
}

/**
 * Save one personal-state change (answer, document, completion). Sends the
 * cached revision as `expectedRevision`; on any error it refetches the plan.
 */
export function useUpdatePlanState(planId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (operation: StateOperation) =>
      plansApi.updatePlanState(planId, {
        requestId: crypto.randomUUID(),
        expectedRevision: cachedRevision(queryClient, planId),
        operation,
      }),
    onSuccess: (plan) => {
      queryClient.setQueryData(planKeys.detail(planId), plan);
      void queryClient.invalidateQueries({
        queryKey: planKeys.navigator(planId),
      });
      void queryClient.invalidateQueries({ queryKey: planKeys.list() });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) });
    },
  });
}

export function useMessages(planId: string, enabled = true) {
  return useQuery({
    queryKey: planKeys.messages(planId),
    queryFn: () => plansApi.listMessages(planId),
    enabled,
  });
}

/**
 * Ask a question about a ready plan (`intent: ask`). Shows the question right
 * away, then follows the run until the assistant's answer is saved.
 */
export function useAskQuestion(planId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (text: string) => {
      const message = userMessage(text);
      const optimistic: UIMessage = {
        ...message,
        metadata: {
          createdAt: new Date().toISOString(),
          completionState: 'complete',
          sourceIds: [],
          evidenceIds: [],
        },
      };
      queryClient.setQueryData<MessageList>(planKeys.messages(planId), (old) => ({
        data: [...(old?.data ?? []), optimistic],
        pagination: old?.pagination ?? { limit: 100, nextCursor: null },
      }));

      const accepted = await plansApi.submitChat(planId, {
        requestId: crypto.randomUUID(),
        expectedRevision: cachedRevision(queryClient, planId),
        intent: 'ask',
        message,
      });
      const run = await plansApi.watchRun(planId, accepted.runId, () => {});
      if (!isTerminalRun(run) || run.status !== 'completed') {
        throw new Error(run.error?.message ?? 'The assistant could not answer this time.');
      }
      return run;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: planKeys.messages(planId),
      });
      void queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) });
    },
  });
}
