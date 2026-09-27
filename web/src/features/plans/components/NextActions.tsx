import { ArrowRight, CircleHelp, PartyPopper } from 'lucide-react';

import { Button } from '@/components/ui/button.tsx';
import type { Graph } from '@/lib/api/types.ts';
import { formatAnswer, type PlanView } from '../plan-view.ts';

interface NextActionsProps {
  graph: Graph;
  view: PlanView;
  onSelectStep: (stepId: string) => void;
  onEditAnswers: () => void;
}

/** Shown in the drawer when no step is selected: what to do now, and the answers used. */
export function NextActions({ graph, view, onSelectStep, onEditAnswers }: NextActionsProps) {
  const { nextActionIds, progress } = graph.evaluation;
  const allDone = progress.total > 0 && progress.completed === progress.total && !progress.provisional;
  const waitingOnAnswer = view.steps.filter((s) => view.evaluated.get(s.id)?.applicability === 'unknown');

  return (
    <div className="flex flex-col gap-6">
      {allDone ? (
        <section className="rounded-lg border border-success/40 bg-success/5 p-4">
          <PartyPopper className="size-6 text-success" aria-hidden="true" />
          <h2 className="mt-2 text-base font-semibold">All steps are done</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Keep your documents together — the office will check them when you apply.
          </p>
        </section>
      ) : (
        <section>
          <h2 className="text-xs font-bold uppercase tracking-wide text-primary">
            {nextActionIds.length > 1 ? 'Ready to do' : 'Next action'}
          </h2>
          {nextActionIds.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {graph.evaluation.warnings.some(w => ['MISSING_EVIDENCE', 'CITATIONS_DROPPED', 'SOURCE_REVIEW_ONLY'].includes(w.code))
                ? 'Research is incomplete. Review the available steps and their sources; missing evidence prevents us from confirming what is ready to do.'
                : 'Nothing can be started right now. Check the blocked steps or answer the remaining questions.'}
            </p>
          ) : (
            <>
              {nextActionIds.length > 1 && (
                <p className="mt-1 text-sm text-muted-foreground">These don’t depend on each other — do them in any order.</p>
              )}
              <ul className="mt-3 space-y-2">
                {nextActionIds.map((id) => (
                  <li key={id}>
                    <Button
                      variant="outline"
                      className="h-auto min-h-11 w-full justify-between gap-3 py-2 text-left whitespace-normal"
                      onClick={() => onSelectStep(id)}
                    >
                      <span>
                        <span className="text-muted-foreground">Step {view.stepNumber.get(id)}.</span>{' '}
                        {view.nodeById.get(id)?.title}
                      </span>
                      <ArrowRight className="shrink-0" />
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {waitingOnAnswer.length > 0 && (
        <section className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-warning-foreground">
            <CircleHelp className="size-3.5" aria-hidden="true" /> Waiting for your answer
          </h2>
          <p className="mt-1.5">
            {waitingOnAnswer.length === 1 ? 'One step depends' : `${waitingOnAnswer.length} steps depend`} on a question you skipped.
          </p>
          <Button variant="outline" className="mt-3 h-11 w-full" onClick={onEditAnswers}>
            Answer skipped questions
          </Button>
        </section>
      )}

      <section>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Your answers</h2>
          <Button variant="link" size="sm" className="h-8 px-0" onClick={onEditAnswers}>
            Change
          </Button>
        </div>
        <dl className="mt-2 space-y-2.5 text-sm">
          {graph.questions.map((q) => (
            <div key={q.id}>
              <dt className="text-muted-foreground">{q.text}</dt>
              <dd className="font-medium">{formatAnswer(q, graph.state.answers[q.id])}</dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="text-xs text-muted-foreground">Tip: select any step on the map to see what it needs.</p>
    </div>
  );
}
