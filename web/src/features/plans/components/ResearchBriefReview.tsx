import { useState } from 'react';
import { ArrowRight, Loader2, Mic, MicOff, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button.tsx';
import { Label } from '@/components/ui/label.tsx';
import { useSpeechRecognition } from '@/hooks/use-speech-recognition.ts';
import type { Plan, PlanIntake } from '@/lib/api/types.ts';

export function ResearchBriefReview({
  plan,
  intake,
  saving,
  onEdit,
  onSaveContext,
  onBuild,
}: {
  plan: Plan;
  intake: PlanIntake;
  saving: boolean;
  onEdit: (index: number) => void;
  onSaveContext: (value: string) => Promise<unknown>;
  onBuild: () => Promise<unknown>;
}) {
  const { i18n } = useTranslation();
  const speechLocale =
    { en: 'en-US', hi: 'hi-IN', mr: 'mr-IN' }[i18n.language?.split('-')[0] ?? 'en'] ?? 'en-US';
  const [context, setContext] = useState(intake.additionalContext);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const busy = saving || submitting;
  const dirty = context !== intake.additionalContext;
  const recognition = useSpeechRecognition(speechLocale, (transcript) => setContext(transcript));
  const saveContext = async () => {
    if (dirty) await onSaveContext(context);
  };
  return (
    <form
      className="space-y-6"
      onSubmit={async (event) => {
        event.preventDefault();
        setError(null);
        setSubmitting(true);
        try {
          await saveContext();
          await onBuild();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setSubmitting(false);
        }
      }}
    >
      <div>
        <p className="text-sm text-muted-foreground">Before we research</p>
        <h1 className="mt-1 text-2xl font-semibold">Check your research summary</h1>
        <p className="mt-2 text-muted-foreground">We’ll use these details to find the steps that fit your situation.</p>
      </div>
      <section className="rounded-xl border bg-card p-4" aria-label="Research summary">
        <h2 className="text-sm font-semibold">Your request</h2>
        <p className="mt-1 break-words whitespace-pre-wrap">{plan.originalQuery ?? plan.title}</p>
        <dl className="mt-4 divide-y">
          {intake.questions.map((q, index) => {
            const a = intake.answers[q.id];
            const label =
              a?.status === 'answered'
                ? (typeof a.value === 'boolean'
                    ? (a.value ? 'Yes' : 'No')
                    : (q.options.find((o) => o.value === a.value)?.label ?? String(a.value)))
                : 'Not sure — keep this as unknown';
            return (
              <div key={q.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <dt className="text-sm text-muted-foreground">{q.text}</dt>
                  <dd className="mt-1 font-medium break-words">{label}</dd>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  aria-label={`Edit: ${q.text}`}
                  onClick={async () => {
                    setError(null);
                    setSubmitting(true);
                    try {
                      await saveContext();
                      onEdit(index);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                >
                  <Pencil className="size-4" /> Edit
                </Button>
              </div>
            );
          })}
        </dl>
      </section>
      <div className="space-y-2">
        <Label htmlFor="research-context">Anything to add or correct? (optional)</Label>
        <div className="relative">
          <textarea
            id="research-context"
            value={context}
            onChange={(e) => setContext(e.target.value)}
            maxLength={1000}
            rows={3}
            disabled={busy}
            className="min-h-24 w-full resize-y rounded-lg border bg-background px-3 py-2 pr-12 text-base focus-visible:outline-ring"
          />
          {recognition.supported && (
            <Button
              type="button"
              variant={recognition.listening ? 'default' : 'ghost'}
              size="icon"
              className="absolute top-1.5 right-1.5 size-9"
              disabled={busy}
              aria-pressed={recognition.listening}
              aria-label={recognition.listening ? 'Stop voice input' : 'Start voice input'}
              onClick={() => (recognition.listening ? recognition.stop() : recognition.start())}
            >
              {recognition.listening ? <MicOff className="animate-pulse" /> : <Mic />}
            </Button>
          )}
        </div>
        {recognition.error && (
          <p role="alert" className="text-sm text-destructive">
            Voice input failed ({recognition.error}).
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Keep it brief. Don’t include identity numbers, passwords or your home address.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={!dirty || busy}
          onClick={async () => {
            setError(null);
            setSubmitting(true);
            try {
              await saveContext();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setSubmitting(false);
            }
          }}
        >
          Save context
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Research will look for the steps, documents, dependencies, offices and published fees or timelines. Missing
        details will stay marked as unknown.
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-12 w-full text-base" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <ArrowRight />} Build my roadmap
      </Button>
    </form>
  );
}
