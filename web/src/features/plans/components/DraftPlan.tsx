import { useState } from 'react';
import { Check, Circle, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { cn } from '@/lib/utils.ts';
import type { Plan, Run } from '@/lib/api/types.ts';
import { useActiveRun, useCancelRun } from '../hooks.ts';
import { IntakeFlow } from './IntakeFlow.tsx';
import { ResearchActivity } from './ResearchActivity.tsx';

export function DraftPlan({ plan }: { plan: Plan }) {
  if (plan.activeRunId) return <ResearchProgress key={plan.activeRunId} plan={plan} runId={plan.activeRunId} />;
  return <IntakeFlow key={plan.intake?.id ?? plan.id} plan={plan} />;
}
const STAGES: { label: string; stages: Run['stage'][] }[] = [
  { label: 'Understanding your task', stages: ['queued', 'planning'] },
  { label: 'Finding official sources', stages: ['searching'] },
  { label: 'Reading the sources', stages: ['extracting'] },
  {
    label: 'Checking the steps',
    stages: ['resolving', 'evaluating', 'validating'],
  },
  { label: 'Building your roadmap', stages: ['saving', 'done'] },
];

function ResearchProgress({ plan, runId }: { plan: Plan; runId: string }) {
  const { run, error } = useActiveRun(plan.id, runId);
  const cancel = useCancelRun(plan.id);
  const [furthest, setFurthest] = useState(0);
  const preparing = run?.intent === 'intake' || plan.intake?.status === 'preparing';

  const current = run
    ? Math.max(
        0,
        STAGES.findIndex((s) => s.stages.includes(run.stage))
      )
    : 0;
  // The agent can loop back to planning/searching; never move the checklist backwards.
  if (current > furthest) setFurthest(current);
  const shown = Math.max(current, furthest);

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 sm:py-16">
      <p className="text-sm text-muted-foreground">{preparing ? 'Preparing your questions' : 'Researching'}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{plan.title}</h1>
      <p className="mt-2 text-muted-foreground">
        {preparing
          ? 'We’re checking what context is missing. Research begins after you review your answers.'
          : 'We’re researching with your confirmed context. You can leave this page and return to your saved plan.'}
      </p>

      {preparing ? (
        <Loader2 className="mt-8 animate-spin" aria-label="Preparing questions" />
      ) : run?.progress.research ? (
        <>
          <ResearchActivity research={run.progress.research} />
          {['resolving', 'validating', 'saving'].includes(run.stage) && (
            <p role="status" className="mt-4 text-sm text-muted-foreground">Combining the evidence and checking the final answer…</p>
          )}
        </>
      ) : (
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
                  {done ? (
                    <Check className="size-4" />
                  ) : active ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Circle className="size-2" />
                  )}
                </span>
                <span className={cn('text-base', active ? 'font-semibold' : done ? '' : 'text-muted-foreground')}>
                  {stage.label}
                  <span className="sr-only">{done ? ' — done' : active ? ' — in progress' : ' — waiting'}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}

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
        <X /> {preparing ? 'Stop preparation' : 'Stop research'}
      </Button>
      {cancel.isError && (
        <p role="alert" className="text-sm text-destructive">
          {cancel.error.message}
        </p>
      )}
    </div>
  );
}
