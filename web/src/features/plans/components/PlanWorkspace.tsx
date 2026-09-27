import { useMemo, useState } from 'react';
import { AlertTriangle, ListChecks, Network, Pencil } from 'lucide-react';

import { Button } from '@/components/ui/button.tsx';
import { Progress } from '@/components/ui/progress.tsx';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs.tsx';
import type { Plan, StateOperation } from '@/lib/api/types.ts';
import { RoadmapGraph } from '@/features/graph/RoadmapGraph.tsx';
import { STATUS_LEGEND, buildPlanView } from '../plan-view.ts';
import { NextActions } from './NextActions.tsx';
import { PlanChat } from './PlanChat.tsx';
import { StepChecklist } from './StepChecklist.tsx';
import { StepDetails } from './StepDetails.tsx';
import { useMessages } from '../hooks.ts';

type ViewMode = 'map' | 'checklist';

interface PlanWorkspaceProps {
  plan: Plan;
  saving: boolean;
  /** Message from the last failed save, if any. */
  updateError: string | null;
  onUpdate: (operation: StateOperation) => void;
  onEditAnswers: (questionId?: string) => void;
}

/** Content grows with the page; the map keeps its own usable canvas size. */
export function PlanWorkspace({ plan, saving, updateError, onUpdate, onEditAnswers }: PlanWorkspaceProps) {
  const graph = plan.graphJson;
  const messages = useMessages(plan.id);
  const result = [...(messages.data?.data ?? [])].reverse().find(message =>
    message.role === 'assistant' && message.metadata?.evidenceIds?.some(id => graph.evidence.some(e => e.id === id))
  );
  const view = useMemo(() => buildPlanView(graph), [graph]);
  const [mode, setMode] = useState<ViewMode>('map');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  const { progress, warnings } = graph.evaluation;
  const NOTICE_CODES = ['SYNTHETIC_FIXTURE', 'RESEARCH_NOT_REVIEWED'];
  const alerts = warnings.filter((w) => !NOTICE_CODES.includes(w.code));
  const isSample = graph.dataMode === 'synthetic';
  const isResearch = graph.dataMode === 'research';
  const unresolvedQuestions = graph.questions.filter((q) => graph.state.answers[q.id] == null);

  const details = selectedStepId ? (
    <StepDetails
      key={selectedStepId}
      graph={graph}
      view={view}
      stepId={selectedStepId}
      saving={saving}
      onSelectStep={setSelectedStepId}
      onAnswerQuestion={(id) => onEditAnswers(id)}
      onUpdate={onUpdate}
      onClose={() => setSelectedStepId(null)}
    />
  ) : null;

  const nextActions = (
    <NextActions graph={graph} view={view} onSelectStep={setSelectedStepId} onEditAnswers={() => onEditAnswers()} />
  );

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 py-4 [overflow-wrap:anywhere]">
      {/* Roadmap header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{graph.procedure?.title}</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-[28px]">{plan.title}</h1>
          <div className="mt-3 flex max-w-md items-center gap-3">
            <Progress
              value={progress.percent ?? 0}
              aria-label="Plan progress"
              className="flex-1 [&_[data-slot=progress-track]]:h-2"
            />
            <span className="shrink-0 text-sm font-medium tabular-nums">
              {progress.completed} of {progress.total} steps done
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PlanChat planId={plan.id} graph={graph} />
          <Button variant="outline" className="h-11" onClick={() => onEditAnswers()}>
            <Pencil /> Change answers
          </Button>
          <Tabs value={mode} onValueChange={(v) => setMode(v as ViewMode)}>
            <TabsList className="h-11" aria-label="How to show the steps">
              <TabsTrigger value="map" className="px-3">
                <Network /> Map
              </TabsTrigger>
              <TabsTrigger value="checklist" className="px-3">
                <ListChecks /> Checklist
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </header>

      {result && (
        <details open className="rounded-lg border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">Research result</summary>
          <p className="mt-2 text-sm whitespace-pre-wrap">
            {result.parts.filter(part => part.type === 'text').map(part => part.text).join('\n')}
          </p>
        </details>
      )}

      {view.steps.length > 1 && ![...view.prerequisites.values()].some(ids => ids.length > 0) && (
        <p role="status" className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          Connections are not verified yet. These findings are shown separately because the saved research
          has not established which steps must come first.
        </p>
      )}

      {unresolvedQuestions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3" role="status">
          <p className="text-sm">
            Your graph is ready to view. {unresolvedQuestions.length}{' '}
            {unresolvedQuestions.length === 1 ? 'question remains' : 'questions remain'}; affected steps may need more
            information.
          </p>
          <Button variant="outline" onClick={() => onEditAnswers(unresolvedQuestions[0].id)}>
            Review questions
          </Button>
        </div>
      )}

      {alerts.map((w) => (
        <div
          key={w.code + w.nodeIds.join()}
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-foreground" aria-hidden="true" />
          <span>{w.message}</span>
        </div>
      ))}

      {updateError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm font-medium"
        >
          {updateError}
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label={mode === 'map' ? 'Steps map' : 'Steps checklist'} className="flex min-w-0 flex-col gap-2">
          {mode === 'map' ? (
            <>
              <div className="h-[65svh] min-h-[420px]">
                <RoadmapGraph
                  graph={graph}
                  view={view}
                  selectedStepId={selectedStepId}
                  onSelectStep={setSelectedStepId}
                />
              </div>
              <Legend />
            </>
          ) : (
            <div>
              <StepChecklist
                view={view}
                selectedStepId={selectedStepId}
                saving={saving}
                onSelectStep={setSelectedStepId}
                onUpdate={onUpdate}
              />
            </div>
          )}
        </section>

        {/* Details remain in page flow, beside the map or below it on small screens. */}
        <aside
          aria-label={selectedStepId ? 'Step details' : 'Next actions'}
          className="min-w-0 rounded-xl border bg-card p-4"
        >
          {details ?? nextActions}
        </aside>
      </div>

      {(isSample || isResearch) && (
        <p className="text-center text-xs text-muted-foreground">
          {isSample
            ? 'Sample data for development — not official guidance. Your progress is saved in this browser.'
            : 'Researched from the cited sources and not yet reviewed by an official. Always check the official website before you apply.'}
        </p>
      )}

    </div>
  );
}

function Legend() {
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-xs text-muted-foreground"
      aria-label="Legend"
    >
      {STATUS_LEGEND.map(({ key, label, icon: Icon, solid }) => (
        <li key={key} className="inline-flex items-center gap-1.5">
          <span className={`flex size-4 items-center justify-center rounded-full ${solid}`}>
            <Icon className="size-2.5" aria-hidden="true" />
          </span>
          {label}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <svg width="20" height="6" aria-hidden="true">
          <line x1="0" y1="3" x2="20" y2="3" stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" />
        </svg>
        Only if it applies
      </li>
    </ul>
  );
}
