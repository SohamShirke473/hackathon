import { useMemo, useState } from 'react';
import { AlertTriangle, ListChecks, Network, Pencil } from 'lucide-react';

import { Button } from '@/components/ui/button.tsx';
import { Progress } from '@/components/ui/progress.tsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet.tsx';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs.tsx';
import { useMediaQuery } from '@/hooks/use-media-query.ts';
import type { Plan, StateOperation } from '@/lib/api/types.ts';
import { RoadmapGraph } from '@/features/graph/RoadmapGraph.tsx';
import { STATUS_LEGEND, buildPlanView } from '../plan-view.ts';
import { NextActions } from './NextActions.tsx';
import { PlanChat } from './PlanChat.tsx';
import { StepChecklist } from './StepChecklist.tsx';
import { StepDetails } from './StepDetails.tsx';

type ViewMode = 'map' | 'checklist';

interface PlanWorkspaceProps {
  plan: Plan;
  saving: boolean;
  /** Message from the last failed save, if any. */
  updateError: string | null;
  onUpdate: (operation: StateOperation) => void;
  onEditAnswers: (questionId?: string) => void;
}

/** Graph on the left (dominant), details drawer on the right (design doc §3). */
export function PlanWorkspace({ plan, saving, updateError, onUpdate, onEditAnswers }: PlanWorkspaceProps) {
  const graph = plan.graphJson;
  const view = useMemo(() => buildPlanView(graph), [graph]);
  const [mode, setMode] = useState<ViewMode>('map');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  const { progress, warnings } = graph.evaluation;
  const NOTICE_CODES = ['SYNTHETIC_FIXTURE', 'RESEARCH_NOT_REVIEWED'];
  const alerts = warnings.filter((w) => !NOTICE_CODES.includes(w.code));
  const isSample = graph.dataMode === 'synthetic';
  const isResearch = graph.dataMode === 'research';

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
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 py-4 lg:h-[calc(100svh-3.5rem)]">
      {/* Roadmap header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{graph.procedure?.title}</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-[28px]">{plan.title}</h1>
          <div className="mt-3 flex max-w-md items-center gap-3">
            <Progress value={progress.percent ?? 0} aria-label="Plan progress" className="flex-1 [&_[data-slot=progress-track]]:h-2" />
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
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm font-medium">
          {updateError}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-label={mode === 'map' ? 'Steps map' : 'Steps checklist'} className="flex min-h-0 flex-col gap-2">
          {mode === 'map' ? (
            <>
              <div className="h-[60svh] min-h-[420px] lg:h-auto lg:min-h-0 lg:flex-1">
                <RoadmapGraph graph={graph} view={view} selectedStepId={selectedStepId} onSelectStep={setSelectedStepId} />
              </div>
              <Legend />
            </>
          ) : (
            <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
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

        {/* Right drawer on desktop; next actions below the map on mobile */}
        <aside
          aria-label={selectedStepId ? 'Step details' : 'Next actions'}
          className="rounded-xl border bg-card p-4 lg:min-h-0 lg:overflow-y-auto"
        >
          {isDesktop && details ? details : nextActions}
        </aside>
      </div>

      {(isSample || isResearch) && (
        <p className="text-center text-xs text-muted-foreground">
          {isSample
            ? 'Sample data for development — not official guidance. Your progress is saved in this browser.'
            : 'Researched from the cited sources and not yet reviewed by an official. Always check the official website before you apply.'}
        </p>
      )}

      {/* Mobile: step details as a bottom sheet */}
      {!isDesktop && (
        <Sheet open={selectedStepId !== null} onOpenChange={(open) => !open && setSelectedStepId(null)}>
          <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto rounded-t-2xl p-4" showCloseButton={false}>
            <SheetTitle className="sr-only">Step details</SheetTitle>
            <SheetDescription className="sr-only">What this step needs and how to complete it.</SheetDescription>
            {details}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-xs text-muted-foreground" aria-label="Legend">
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
