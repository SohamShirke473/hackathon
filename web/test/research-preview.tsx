import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ResearchActivity } from '../src/features/plans/components/ResearchActivity.tsx';
import type { ResearchProgress } from '../src/lib/api/types.ts';
import '../src/index.css';

if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw new Error('Local UI preview only');
const base: ResearchProgress = {
  tasks: [
    { id: 'process', title: 'Process and prerequisites', status: 'extracting' },
    { id: 'documents', title: 'Documents and eligibility', status: 'assessing' },
    { id: 'fees', title: 'Fees, timelines and exceptions', status: 'searching' },
  ], searches: 3, modelCalls: 4, firecrawlCreditsReserved: 1, firecrawlCreditsReported: 1,
  firecrawlCreditLimit: 3, firecrawlPaused: false, notice: null, elapsedMs: 18000,
};
export function Preview() {
  const [mode, setMode] = useState('parallel');
  const research: ResearchProgress = mode === 'parallel' ? base : {
    ...base, firecrawlCreditsReserved: 3, firecrawlPaused: true,
    notice: 'Firecrawl credit limit reached; continuing with saved and Exa evidence.',
    tasks: base.tasks.map((task, i) => ({ ...task, status: mode === 'complete' ? i === 2 ? 'partial' : 'completed' : task.status })),
  };
  return <main className="mx-auto max-w-2xl p-5 sm:p-10">
    <p className="text-sm text-muted-foreground">Synthetic UI preview · no API calls or credits</p>
    <h1 className="mt-2 text-2xl font-bold">Parallel research activity</h1>
    <p className="mt-3 text-sm">The real app uses this component while agents compare Exa references and read selected pages. The states below are illustrative.</p>
    <div className="mt-5 flex flex-wrap gap-2">{[
      ['parallel', 'Parallel research'], ['paused', 'Credit cap reached'], ['complete', 'Completed with gaps'],
    ].map(([value, title]) => <button key={value} className="rounded-lg border px-3 py-2 text-sm" onClick={() => setMode(value)}>{title}</button>)}</div>
    <ResearchActivity research={research} />
    <p className="mt-6 text-sm"><a className="underline" href="/">Open the live app</a> to sign in and run actual research.</p>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Preview />);
