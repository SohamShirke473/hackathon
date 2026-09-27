import { useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Progress } from '@/components/ui/progress.tsx';
import type { AnswerValue, IntakeAnswer, IntakeQuestion, Plan } from '@/lib/api/types.ts';
import { useBuildRoadmap, useMessages, usePrepareIntake, useUpdateIntake } from '../hooks.ts';
import { AnswerInput } from './Questionnaire.tsx';
import { ResearchBriefReview } from './ResearchBriefReview.tsx';

export function IntakeFlow({ plan }: { plan: Plan }) {
  const intake = plan.intake;
  const prepare = usePrepareIntake(plan.id);
  const update = useUpdateIntake(plan.id);
  const build = useBuildRoadmap(plan.id);
  const messages = useMessages(plan.id);
  const [index, setIndex] = useState<number | null>(() => {
    const first = intake?.questions.findIndex((q) => !Object.hasOwn(intake.answers, q.id)) ?? -1;
    return first < 0 ? null : first;
  });
  const all = messages.data?.data ?? [];
  const lastAnswer = all.length > 2 ? [...all].reverse().find((m) => m.role === 'assistant') : null;
  const question = index === null ? null : intake?.questions[index];
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      {!intake || ['failed', 'preparing'].includes(intake.status) ? (
        <div className="space-y-4">
          <h1 className="text-2xl font-semibold">A little context first</h1>
          <p className="text-muted-foreground">
            We’ll prepare a few questions about your request before looking for sources. Your plan is saved.
          </p>
          <Button className="h-11" disabled={prepare.isPending} onClick={() => prepare.mutate()}>
            {prepare.isPending && <Loader2 className="animate-spin" />} Prepare questions
          </Button>
          {prepare.isError && (
            <p role="alert" className="text-destructive">
              {prepare.error.message}
            </p>
          )}
        </div>
      ) : question ? (
        <IntakeQuestionForm
          key={question.id}
          question={question}
          answer={intake.answers[question.id]}
          index={index!}
          total={intake.questions.length}
          saving={update.isPending}
          onBack={() => setIndex(index! - 1)}
          onSave={async (answer) => {
            await update.mutateAsync({
              type: 'set_answer',
              questionId: question.id,
              answer,
            });
            setIndex(index! + 1 < intake.questions.length ? index! + 1 : null);
          }}
        />
      ) : (
        <>
          {lastAnswer && (
            <div role="status" className="mb-5 rounded-lg border bg-card p-4">
              <p className="text-sm font-semibold">Last research result</p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{lastAnswer.parts.map((p) => p.text).join('\n')}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                You can add context below and explicitly start another attempt.
              </p>
            </div>
          )}
          <ResearchBriefReview
            plan={plan}
            intake={intake}
            saving={update.isPending || build.isPending}
            onEdit={setIndex}
            onSaveContext={(value) => update.mutateAsync({ type: 'set_additional_context', value })}
            onBuild={() => build.mutateAsync()}
          />
        </>
      )}
    </div>
  );
}

function IntakeQuestionForm({
  question,
  answer,
  index,
  total,
  saving,
  onBack,
  onSave,
}: {
  question: IntakeQuestion;
  answer?: IntakeAnswer;
  index: number;
  total: number;
  saving: boolean;
  onBack: () => void;
  onSave: (answer: IntakeAnswer) => Promise<void>;
}) {
  const [value, setValue] = useState<AnswerValue>(answer?.status === 'answered' ? answer.value : null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const busy = saving || submitting;
  const save = async (next: IntakeAnswer) => {
    setError(null);
    setSubmitting(true);
    try {
      await onSave(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (value === null || (typeof value === 'string' && !value.trim())) {
          setError('Enter an answer or choose Not sure.');
          return;
        }
        void save({ status: 'answered', value });
      }}
    >
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>Before we research</span>
        <span>
          Question {index + 1} of {total}
        </span>
      </div>
      <Progress value={(index / total) * 100} aria-label="Questions answered" />
      <fieldset disabled={busy} className="space-y-5">
        <legend className="text-2xl font-semibold">{question.text}</legend>
        <p className="text-muted-foreground">{question.reason}</p>
        <AnswerInput
          question={question}
          value={value}
          onChange={(v) => {
            setValue(v);
            setError(null);
          }}
        />
      </fieldset>
      {answer?.status === 'unknown' && (
        <p className="text-sm text-muted-foreground">Saved as Not sure. You can keep it unknown or add an answer.</p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        <Button type="button" variant="ghost" disabled={index === 0 || busy} onClick={onBack}>
          <ArrowLeft /> Back
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void save({ status: 'unknown' })}>
            Not sure
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
            {index === total - 1 ? 'Review summary' : 'Continue'}
          </Button>
        </div>
      </div>
    </form>
  );
}
