import { useRef, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { useNavigate } from 'react-router';

import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { plansApi } from '@/lib/api/client.ts';
import { useCreatePlan } from '../hooks.ts';

const EXAMPLES = [
  'I want to build a house on my plot in Mumbai',
  'How do I register a new shop in Mumbai?',
  'How can I get my passport police verification done?',
  'I need a domicile certificate in Maharashtra',
];

export function NewPlanDialog({ triggerLabel = 'New plan' }: { triggerLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Same Idempotency-Key when retrying the same input; a new one when the input changes.
  const attempt = useRef<{ key: string; input: string } | null>(null);
  const createPlan = useCreatePlan();
  const navigate = useNavigate();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      setError('Describe what you need help with. For example: “I want to register a shop in Mumbai.”');
      return;
    }
    const fingerprint = JSON.stringify([q, title.trim()]);
    if (attempt.current?.input !== fingerprint) attempt.current = { key: crypto.randomUUID(), input: fingerprint };

    createPlan.mutate(
      { query: q, title: title.trim() || undefined, idempotencyKey: attempt.current.key },
      {
        onSuccess: (plan) => {
          setOpen(false);
          navigate(`/plans/${plan.id}`);
        },
        onError: (e) => setError(e.message || 'We couldn’t create the plan. Please try again.'),
      }
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery('');
          setTitle('');
          setError(null);
          attempt.current = null;
        }
      }}
    >
      <DialogTrigger render={<Button className="h-11 px-5 text-base" />}>
        <Plus /> {triggerLabel}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} noValidate className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="text-xl">Start a new plan</DialogTitle>
            <DialogDescription>
              {plansApi.isMock
                ? 'Tell us what you want to do. (Sample data mode: we’ll pick the closest sample procedure.)'
                : 'Tell us what you want to do. We’ll look up official sources and build your steps — this can take up to 2 minutes.'}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="plan-query">What do you need help with?</Label>
            <textarea
              id="plan-query"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError(null);
              }}
              rows={3}
              maxLength={8000}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby="plan-query-hint"
              className="min-h-24 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            />
            <p id="plan-query-hint" className="text-xs text-muted-foreground">
              Mention the city or state. Don’t include ID numbers or your home address.
            </p>
            <div className="flex flex-wrap gap-2" aria-label="Examples">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setQuery(example);
                    setError(null);
                  }}
                  className="min-h-9 rounded-full border bg-card px-3 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {example}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="plan-title">Plan name (optional)</Label>
            <Input
              id="plan-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={255}
              className="h-11 text-base"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="submit" className="h-11 w-full px-6 text-base sm:w-auto" disabled={createPlan.isPending}>
              {createPlan.isPending && <Loader2 className="animate-spin" />}
              Create plan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
