import { Check, Circle, CircleAlert, Loader2 } from 'lucide-react';
import type { ResearchProgress } from '@/lib/api/types.ts';

const labels = {
  queued: 'Waiting', searching: 'Finding references', assessing: 'Comparing references',
  extracting: 'Reading selected sources', completed: 'Evidence gathered',
  partial: 'Finished with gaps', failed: 'Could not complete',
};

export function ResearchActivity({ research }: { research?: ResearchProgress }) {
  if (!research) return null;
  const finished = research.tasks.length > 0 && research.tasks.every(task => ['completed', 'partial', 'failed'].includes(task.status));
  const incomplete = research.tasks.some(task => ['partial', 'failed'].includes(task.status));
  return (
    <section className="mt-5 rounded-xl border bg-card p-4 text-sm" aria-label="Research activity">
      <p className="font-semibold">{finished ? incomplete ? 'Research finished with gaps' : 'Research gathered' : research.tasks.length > 1 ? 'Researching several questions in parallel' : 'Focused research'}</p>
      <ul className="mt-3 space-y-3" aria-live="polite">
        {research.tasks.map(task => {
          const done = ['completed', 'partial', 'failed'].includes(task.status);
          const Icon = ['partial', 'failed'].includes(task.status) ? CircleAlert : done ? Check : task.status === 'queued' ? Circle : Loader2;
          return (
            <li key={task.id} className="flex items-start gap-2">
              <Icon className={`mt-0.5 size-4 shrink-0 ${!done && task.status !== 'queued' ? 'animate-spin' : ''}`} aria-hidden="true" />
              <div><p>{task.title}</p><p className="text-xs text-muted-foreground">{labels[task.status]}</p></div>
            </li>
          );
        })}
      </ul>
      {research.notice && <p role="status" className="mt-3 text-muted-foreground">{research.notice}</p>}
      <details className="mt-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Research usage</summary>
        <p className="mt-2">{research.searches} searches · {research.modelCalls} AI calls · {Math.round(research.elapsedMs / 1000)}s elapsed</p>
        <p className="mt-1">Firecrawl: {research.firecrawlCreditsReserved} / {research.firecrawlCreditLimit} credits reserved; {research.firecrawlCreditsReported} reported.{research.firecrawlPaused ? ' Further extraction is paused.' : ''}</p>
        <p className="mt-1">Reservations include uncertain requests; they are not a billing receipt.</p>
      </details>
    </section>
  );
}
