import { useId, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ExternalLink, Loader2, Mic, MicOff } from 'lucide-react';

import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { Progress } from '@/components/ui/progress.tsx';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group.tsx';
import { cn } from '@/lib/utils.ts';
import type { AnswerValue, Evidence, Question } from '@/lib/api/types.ts';
import { useSpeechRecognition } from '@/hooks/use-speech-recognition.ts';
import { useTranslation } from 'react-i18next';

interface QuestionnaireProps {
  questions: Question[];
  answers: Record<string, AnswerValue>;
  /** Used to link each question's "why" to its source. */
  evidence: Evidence[];
  /** Label of the last button (e.g. "See my plan", "Continue research"). */
  finishLabel?: string;
  /** Open on this question (e.g. from a step that needs an answer). */
  startQuestionId?: string;
  saving: boolean;
  onSave: (questionId: string, value: AnswerValue) => Promise<unknown>;
  onDone: () => void;
  /** Shown when the user came from the workspace and can leave without finishing. */
  onCancel?: () => void;
}

/** One question per screen, each marked Required or Optional (design doc §2, §12). */
export function Questionnaire({
  questions,
  answers,
  evidence,
  finishLabel = 'See my plan',
  startQuestionId,
  saving,
  onSave,
  onDone,
  onCancel,
}: QuestionnaireProps) {
  const [index, setIndex] = useState(() => {
    if (startQuestionId)
      return Math.max(
        0,
        questions.findIndex((q) => q.id === startQuestionId)
      );
    const firstUnanswered = questions.findIndex((q) => answers[q.id] == null);
    return firstUnanswered === -1 ? 0 : firstUnanswered;
  });
  const [drafts, setDrafts] = useState<Record<string, AnswerValue>>(() => ({
    ...answers,
  }));
  const [error, setError] = useState<string | null>(null);

  const question = questions[index];
  if (!question) return null;

  const draft = drafts[question.id] ?? null;
  const isRequired = question.required !== false;
  const isLast = index === questions.length - 1;
  const hasAnswer = draft !== null && draft !== '';

  const goNext = () => {
    setError(null);
    if (isLast) onDone();
    else setIndex(index + 1);
  };

  const handleContinue = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!hasAnswer) {
      if (isRequired) {
        setError('Please choose an answer to continue.');
        return;
      }
      goNext();
      return;
    }
    if (draft !== (answers[question.id] ?? null)) {
      try {
        await onSave(question.id, draft);
      } catch (e) {
        setError((e as Error).message || 'We couldn’t save your answer. Please try again.');
        return;
      }
    }
    goNext();
  };

  const why = question.why.text;
  const source = question.evidenceIds.map((id) => evidence.find((e) => e.id === id)).find(Boolean);

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8 sm:py-12">
      <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
        <span>
          Question {index + 1} of {questions.length}
        </span>
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Back to my plan
          </Button>
        )}
      </div>
      <Progress
        value={((index + (hasAnswer ? 1 : 0)) / questions.length) * 100}
        aria-label="Questions answered"
        className="mt-3 [&_[data-slot=progress-track]]:h-2"
      />

      <form onSubmit={handleContinue} className="mt-8" noValidate>
        <fieldset className="space-y-6" aria-describedby={`${question.id}-hint`}>
          <div>
            {isRequired ? (
              <Badge variant="outline" className="h-6 px-2.5">
                Required
              </Badge>
            ) : (
              <Badge className="h-6 bg-optional/12 px-2.5 text-optional">Optional — you can skip this</Badge>
            )}
            <legend className="mt-3 text-2xl leading-snug font-semibold tracking-tight sm:text-[26px]">
              {question.text}
            </legend>
            {question.hint && (
              <p id={`${question.id}-hint`} className="mt-2 text-base text-muted-foreground">
                {question.hint}
              </p>
            )}
          </div>

          <AnswerInput
            question={question}
            value={draft}
            onChange={(value) => {
              setError(null);
              setDrafts((d) => ({ ...d, [question.id]: value }));
            }}
          />

          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}

          {why && (
            <details className="group rounded-lg border bg-card">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
                Why are we asking?
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="space-y-2 border-t px-4 py-3 text-sm">
                <p>{why}</p>
                {source && (
                  <a
                    href={source.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    {source.sourceTitle} <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </details>
          )}
        </fieldset>

        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            className="h-11"
            disabled={index === 0}
            onClick={() => {
              setError(null);
              setIndex(index - 1);
            }}
          >
            <ArrowLeft /> Back
          </Button>
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            {!isRequired && (
              <Button type="button" variant="outline" className="h-11 px-5" onClick={goNext} disabled={saving}>
                Skip for now
              </Button>
            )}
            <Button type="submit" className="h-11 px-6 text-base" disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {isLast ? finishLabel : 'Continue'}
              {!saving && <ArrowRight />}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function AnswerInput({
  question,
  value,
  onChange,
}: {
  question: Pick<Question, 'id' | 'text' | 'type' | 'options'>;
  value: AnswerValue;
  onChange: (value: AnswerValue) => void;
}) {
  const inputId = useId();
  const { i18n } = useTranslation();
  const speechLocale =
    { en: 'en-US', hi: 'hi-IN', mr: 'mr-IN' }[i18n.language?.split('-')[0] ?? 'en'] ?? 'en-US';
  const recognition = useSpeechRecognition(speechLocale, (transcript) => onChange(transcript));

  if (question.type === 'boolean' || question.type === 'choice') {
    const options =
      question.type === 'boolean'
        ? [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
          ]
        : question.options;
    const current = value === null ? '' : String(value);

    return (
      <RadioGroup
        value={current}
        onValueChange={(v) => {
          const next = v as string;
          onChange(question.type === 'boolean' ? next === 'true' : next);
        }}
        aria-label={question.text}
        className="gap-3"
      >
        {options.map((option, index) => {
          const id = `${inputId}-option-${index}`;
          const checked = current === option.value;
          return (
            <Label
              key={option.value}
              htmlFor={id}
              className={cn(
                'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 bg-card px-4 text-base font-medium transition-colors',
                checked ? 'border-primary bg-accent' : 'hover:bg-muted/60'
              )}
            >
              <RadioGroupItem id={id} value={option.value} aria-label={option.label} />
              {option.label}
            </Label>
          );
        })}
      </RadioGroup>
    );
  }

  const id = `${inputId}-input`;
  const isText = question.type === 'text';
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-sm">
        Your answer
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={question.type === 'number' ? 'number' : 'text'}
          maxLength={1000}
          inputMode={question.type === 'number' ? 'decimal' : undefined}
          value={value === null ? '' : String(value)}
          onChange={(e) =>
            onChange(e.target.value === '' ? null : question.type === 'number' ? Number(e.target.value) : e.target.value)
          }
          className={cn('h-12 text-base', isText && recognition.supported && 'pr-12')}
        />
        {isText && recognition.supported && (
          <Button
            type="button"
            variant={recognition.listening ? 'default' : 'ghost'}
            size="icon"
            className="absolute top-1/2 right-1.5 size-9 -translate-y-1/2"
            aria-pressed={recognition.listening}
            aria-label={recognition.listening ? 'Stop voice input' : 'Start voice input'}
            onClick={() => (recognition.listening ? recognition.stop() : recognition.start())}
          >
            {recognition.listening ? <MicOff className="animate-pulse" /> : <Mic />}
          </Button>
        )}
      </div>
      {isText && recognition.error && (
        <p role="alert" className="text-sm text-destructive">
          Voice input failed ({recognition.error}).
        </p>
      )}
    </div>
  );
}
