import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { ApiRequestError } from '@/lib/api/client.ts';
import { DraftPlan } from '@/features/plans/components/DraftPlan.tsx';
import { PlanWorkspace } from '@/features/plans/components/PlanWorkspace.tsx';
import { Questionnaire } from '@/features/plans/components/Questionnaire.tsx';
import { usePlan, useUpdatePlanState } from '@/features/plans/hooks.ts';
import { unansweredRequiredQuestions } from '@/features/plans/plan-view.ts';

type Mode = { kind: 'auto' } | { kind: 'questions'; startQuestionId?: string };

export function PlanPage() {
  const { planId = '' } = useParams();
  const plan = usePlan(planId);
  const update = useUpdatePlanState(planId);
  const [mode, setMode] = useState<Mode>({ kind: 'auto' });

  if (plan.isPending) {
    return (
      <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <Skeleton className="h-[60svh] w-full rounded-xl" />
      </div>
    );
  }

  if (plan.isError) {
    const notFound = plan.error instanceof ApiRequestError && plan.error.status === 404;
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">{notFound ? 'We couldn’t find this plan.' : 'We couldn’t load this plan.'}</h1>
        <p className="mt-2 text-muted-foreground">
          {notFound ? 'It may have been deleted.' : 'Check your connection and try again.'}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          {!notFound && (
            <Button variant="outline" className="h-11" onClick={() => plan.refetch()}>
              Try again
            </Button>
          )}
          <Button className="h-11" nativeButton={false} render={<Link to="/plans" />}>
            Back to my plans
          </Button>
        </div>
      </div>
    );
  }

  const graph = plan.data.graphJson;
  const mustAnswer = unansweredRequiredQuestions(graph).length > 0;
  const showQuestions = mode.kind === 'questions' || mustAnswer;

  return (
    <>
      <div className="mx-auto w-full max-w-[1600px] px-4 pt-3">
        <Link
          to="/plans"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to my plans
        </Link>
      </div>

      {plan.data.state === 'draft' ? (
        <DraftPlan plan={plan.data} />
      ) : showQuestions ? (
        <Questionnaire
          key={mode.kind === 'questions' ? (mode.startQuestionId ?? 'all') : 'required'}
          questions={graph.questions}
          answers={graph.state.answers}
          evidence={graph.evidence}
          startQuestionId={mode.kind === 'questions' ? mode.startQuestionId : undefined}
          saving={update.isPending}
          onSave={(questionId, value) => update.mutateAsync({ type: 'set_answer', questionId, value })}
          onDone={() => setMode({ kind: 'auto' })}
          onCancel={!mustAnswer ? () => setMode({ kind: 'auto' }) : undefined}
        />
      ) : (
        <PlanWorkspace
          plan={plan.data}
          saving={update.isPending}
          updateError={update.error?.message ?? null}
          onUpdate={(operation) => update.mutate(operation)}
          onEditAnswers={(questionId) => setMode({ kind: 'questions', startQuestionId: questionId })}
        />
      )}
    </>
  );
}
