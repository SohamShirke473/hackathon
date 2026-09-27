import { useState } from 'react';
import { Check, Circle, Loader2, RotateCcw, SearchX, X } from 'lucide-react';

import { Button } from '@/components/ui/button.tsx';
import { Label } from '@/components/ui/label.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { cn } from '@/lib/utils.ts';
import type { Plan, Run } from '@/lib/api/types.ts';
import {
  useActiveRun,
  useCancelRun,
  useMessages,
  useNavigator,
  useStartResearch,
  useUpdatePlanState,
} from '../hooks.ts';
import { Questionnaire } from './Questionnaire.tsx';

/** A plan that has no roadmap yet: research running, questions to answer, or research to retry. */
export function DraftPlan({ plan }: { plan: Plan }) {
  const runId = plan.activeRunId;
  const navigator = useNavigator(plan.id, !runId);
  const update = useUpdatePlanState(plan.id);
  const startResearch = useStartResearch(plan.id);

  if (runId) return <ResearchProgress plan={plan} runId={runId} />;

  if (navigator.isPending) {
    return (
      <div className="mx-auto max-w-xl space-y-3 px-4 py-12">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const nav = navigator.data;
  if (nav?.status === 'needs_clarification' && nav.questions.length > 0) {
    return (
      <div>
        <div className="mx-auto max-w-xl px-4 pt-6">
          <p className="rounded-lg border bg-accent px-4 py-3 text-sm">
            To find the right steps for <strong>{plan.title}</strong>, we need a little more information.
          </p>
        </div>
        <Questionnaire
          key={plan.revision}
          questions={nav.questions}
          answers={plan.graphJson.state.answers}
          evidence={plan.graphJson.evidence}
          finishLabel="Continue research"
          saving={update.isPending || startResearch.isPending}
          onSave={(questionId, value) => update.mutateAsync({ type: 'set_answer', questionId, value })}
          onDone={() => startResearch.mutate(plan.originalQuery ?? plan.title)}
        />
        {startResearch.isError && (
          <p role="alert" className="mx-auto max-w-xl px-4 text-sm font-medium text-destructive">
            {startResearch.error.message}
          </p>
        )}
      </div>
    );
  }

  return <ResearchOutcome plan={plan} status={nav?.status} />;
}

const STAGES: { label: string; stages: Run['stage'][] }[] = [
  { label: 'Understanding your task', stages: ['queued', 'planning'] },
  { label: 'Finding official sources', stages: ['searching'] },
  { label: 'Reading the sources', stages: ['extracting'] },
  { label: 'Checking the steps', stages: ['resolving', 'evaluating', 'validating'] },
  { label: 'Building your roadmap', stages: ['saving', 'done'] },
];

function ResearchProgress({ plan, runId }: { plan: Plan; runId: string }) {
  const { run, error } = useActiveRun(plan.id, runId);
  const cancel = useCancelRun(plan.id);
  const [furthest, setFurthest] = useState(0);

  const current = run ? Math.max(0, STAGES.findIndex((s) => s.stages.includes(run.stage))) : 0;
  // The agent can loop back to planning/searching; never move the checklist backwards.
  if (current > furthest) setFurthest(current);
  const shown = Math.max(current, furthest);

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 sm:py-16">
      <p className="text-sm text-muted-foreground">Researching</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{plan.title}</h1>
      <p className="mt-2 text-muted-foreground">
        This usually takes 1–2 minutes. You can leave this page — research keeps going and your plan will be ready when you come back.
      </p>

      <ol className="mt-8 space-y-4" aria-live="polite">
        {STAGES.map((stage, i) => {
          const done = i < shown;
          const active = i === shown;
          return (
            <li key={stage.label} className="flex items-center gap-3">
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-full border-2',
                  done && 'border-success bg-success text-white',
                  active && 'border-primary text-primary',
                  !done && !active && 'border-border text-muted-foreground'
                )}
                aria-hidden="true"
              >
                {done ? <Check className="size-4" /> : active ? <Loader2 className="size-4 animate-spin" /> : <Circle className="size-2" />}
              </span>
              <span className={cn('text-base', active ? 'font-semibold' : done ? '' : 'text-muted-foreground')}>
                {stage.label}
                <span className="sr-only">{done ? ' — done' : active ? ' — in progress' : ' — waiting'}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {run && run.progress.sourcesDiscovered > 0 && (
        <p className="mt-6 text-sm text-muted-foreground">
          {run.progress.sourcesDiscovered} sources found · {run.progress.sourcesExtracted} read
          {run.progress.sourcesFailed > 0 ? ` · ${run.progress.sourcesFailed} couldn’t be opened` : ''}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-6 text-sm font-medium text-destructive">
          We lost the live connection. Refresh the page to see the latest status.
        </p>
      )}

      <Button variant="ghost" className="mt-8 h-11" disabled={cancel.isPending} onClick={() => cancel.mutate(runId)}>
        <X /> Stop research
      </Button>
    </div>
  );
}

function ResearchOutcome({ plan, status }: { plan: Plan; status?: string }) {
  const messages = useMessages(plan.id);
  const startResearch = useStartResearch(plan.id);
  const [query, setQuery] = useState(plan.originalQuery ?? '');
  const all = messages.data?.data ?? [];
  const lastAnswer = [...all].reverse().find((m) => m.role === 'assistant');
  const hasTried = all.length > 0 || status === 'unsupported';

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 sm:py-16">
      {hasTried ? (
        <>
          <SearchX className="size-9 text-muted-foreground" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">
            {lastAnswer ? 'We couldn’t build this plan yet.' : 'Research stopped before it finished.'}
          </h1>
          {lastAnswer && (
            <p className="mt-3 whitespace-pre-line rounded-lg border bg-card p-4 text-base leading-relaxed">
              {lastAnswer.parts.map((p) => p.text).join('\n')}
            </p>
          )}
          <p className="mt-3 text-muted-foreground">
            Try describing it differently — mention the city or state and what stage you are at.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{plan.title}</h1>
          <p className="mt-2 text-muted-foreground">Research hasn’t started for this plan yet.</p>
        </>
      )}

      <form
        className="mt-6 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) startResearch.mutate(query.trim());
        }}
      >
        <Label htmlFor="retry-query">What do you need help with?</Label>
        <textarea
          id="retry-query"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          rows={3}
          maxLength={8000}
          className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {startResearch.isError && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {startResearch.error.message}
          </p>
        )}
        <Button type="submit" className="h-11 w-full sm:w-auto" disabled={!query.trim() || startResearch.isPending}>
          {startResearch.isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          {hasTried ? 'Try again' : 'Start research'}
        </Button>
      </form>
    </div>
  );
}
