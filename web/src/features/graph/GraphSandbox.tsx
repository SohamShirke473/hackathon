/**
 * Roadmap workspace: dependency graph on the left, selected-step details on the right.
 *
 * Lets a citizen:
 * 1. See what they can prepare now vs. what is blocked
 * 2. Tick steps done and watch downstream steps unlock
 * 3. Answer applicability questions (building height, trees on plot)
 * 4. Read the official sources behind each step
 */

import { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CircleHelp,
  Clock,
  ExternalLink,
  IndianRupee,
  Lock,
  MinusCircle,
  RotateCcw,
  Undo2,
} from 'lucide-react';

import { Button } from '@/components/ui/button.tsx';
import { SYNTHETIC_ROADMAP_FIXTURE } from './fixtures/synthetic-roadmap.ts';
import { evaluateRoadmap, type AnswerValue } from './adapters/evaluator-adapter.ts';
import { RoadmapGraph } from './RoadmapGraph.tsx';
import { getStepVisualState } from './step-state.ts';
import type { EvaluatedRoadmap, RoadmapStep, StepCondition } from './types.ts';

const DEFAULT_SELECTED_STEP = 'step-tree-noc';

const CONDITION_QUESTIONS: Record<string, string> = {
  treeImpactOnPlot: 'Will the proposed building footprint affect any existing trees on the plot?',
  buildingHeightMeters: 'How tall will the building be?',
};

export function GraphSandbox() {
  const [completedStepIds, setCompletedStepIds] = useState<Set<string>>(() => new Set());
  const [selectedStepId, setSelectedStepId] = useState<string>(DEFAULT_SELECTED_STEP);
  const [userAnswers, setUserAnswers] = useState<Record<string, AnswerValue | undefined>>({});

  const roadmap: EvaluatedRoadmap = useMemo(
    () => evaluateRoadmap(SYNTHETIC_ROADMAP_FIXTURE, { completedStepIds, userAnswers }),
    [completedStepIds, userAnswers]
  );

  const selectedStep = roadmap.steps.find((s) => s.id === selectedStepId) ?? roadmap.steps[0];

  const handleToggleStep = useCallback((stepId: string, isCompleted: boolean) => {
    setCompletedStepIds((prev) => {
      const next = new Set(prev);
      if (isCompleted) next.add(stepId);
      else next.delete(stepId);
      return next;
    });
  }, []);

  const handleAnswer = useCallback((field: string, answer: AnswerValue | undefined) => {
    setUserAnswers((current) => ({ ...current, [field]: answer }));
  }, []);

  const handleReset = () => {
    setCompletedStepIds(new Set());
    setUserAnswers({});
    setSelectedStepId(DEFAULT_SELECTED_STEP);
  };

  const { summary } = roadmap;

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 p-4 lg:h-[calc(100svh-3.5rem)]">
      {/* Title & progress */}
      <header className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{roadmap.jurisdictionName}</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight sm:text-xl">{roadmap.procedureTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="w-44">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-muted-foreground">Progress</span>
              <span className="font-semibold tabular-nums">
                {summary.completedSteps}/{summary.totalApplicableSteps} steps
              </span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={summary.progressPercentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500"
                style={{ width: `${summary.progressPercentage}%` }}
              />
            </div>
          </div>
          <Stat label="Ready now" value={summary.readySteps} className="text-emerald-700 dark:text-emerald-400" />
          <Stat label="Blocked" value={summary.blockedSteps} className="text-rose-700 dark:text-rose-400" />
          <Button variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw /> Start over
          </Button>
        </div>
      </header>

      {roadmap.warnings.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {roadmap.warnings.map((warning) => (
            <div
              key={warning}
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{warning}</span>
            </div>
          ))}
        </div>
      )}

      {/* Graph + details */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="h-[65svh] min-h-[440px] lg:h-full">
          <RoadmapGraph
            roadmap={roadmap}
            selectedStepId={selectedStep?.id}
            onSelectStep={setSelectedStepId}
            onToggleStepComplete={handleToggleStep}
          />
        </div>

        {selectedStep && (
          <StepDetails
            key={selectedStep.id}
            step={selectedStep}
            roadmap={roadmap}
            onSelectStep={setSelectedStepId}
            onToggleStep={handleToggleStep}
            onAnswer={handleAnswer}
          />
        )}
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Your checklist is for your own preparation only. It is not an official application or municipal approval.
      </p>
    </div>
  );
}

function Stat({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold tabular-nums leading-tight ${className}`}>{value}</div>
    </div>
  );
}

interface StepDetailsProps {
  step: RoadmapStep;
  roadmap: EvaluatedRoadmap;
  onSelectStep: (stepId: string) => void;
  onToggleStep: (stepId: string, isCompleted: boolean) => void;
  onAnswer: (field: string, answer: AnswerValue | undefined) => void;
}

function StepDetails({ step, roadmap, onSelectStep, onToggleStep, onAnswer }: StepDetailsProps) {
  const visual = getStepVisualState(step);
  const evidence = step.evidenceIds.map((id) => roadmap.evidenceMap[id]).filter(Boolean);
  const canMarkDone = step.applicability === 'applicable' && (step.isCompleted || step.readiness === 'ready');

  return (
    <aside className="flex flex-col gap-4 overflow-y-auto rounded-xl border bg-card p-4 lg:max-h-full">
      <div>
        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${visual.badge}`}>
          {visual.label}
        </span>
        <h2 className="mt-2 text-base font-semibold leading-snug">{step.title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{step.department}</p>
        <p className="mt-3 text-sm leading-relaxed text-foreground/90">{step.description}</p>

        {(step.estimatedDuration || step.estimatedFee) && (
          <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {step.estimatedDuration && (
              <div className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                <dt className="sr-only">Time</dt>
                <dd>{step.estimatedDuration}</dd>
              </div>
            )}
            {step.estimatedFee && (
              <div className="inline-flex items-center gap-1">
                <IndianRupee className="h-3.5 w-3.5" />
                <dt className="sr-only">Fee</dt>
                <dd>{step.estimatedFee.replace(/^₹/, '')}</dd>
              </div>
            )}
          </dl>
        )}
      </div>

      {step.condition && <ConditionQuestion condition={step.condition} onAnswer={onAnswer} />}

      <StatusExplanation step={step} roadmap={roadmap} onSelectStep={onSelectStep} />

      {step.applicability === 'applicable' && (
        <Button
          variant={step.isCompleted ? 'outline' : 'default'}
          size="lg"
          disabled={!canMarkDone}
          onClick={() => onToggleStep(step.id, !step.isCompleted)}
          className="w-full"
        >
          {step.isCompleted ? (
            <>
              <Undo2 /> Mark as not done
            </>
          ) : (
            <>
              <CheckCircle2 /> {canMarkDone ? 'Mark as done' : 'Finish prerequisites first'}
            </>
          )}
        </Button>
      )}

      <section>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <BookOpen className="h-4 w-4 text-muted-foreground" /> Official sources
        </h3>
        {evidence.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No sources attached to this step yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {evidence.map((ev) => (
              <li key={ev.id} className="rounded-lg border bg-background p-3">
                <p className="text-xs font-semibold leading-snug">{ev.sourceTitle}</p>
                <blockquote className="mt-2 border-l-2 border-primary/40 pl-2.5 text-xs leading-relaxed text-muted-foreground">
                  {ev.excerpt}
                </blockquote>
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{ev.pageNumber ? `Page ${ev.pageNumber}` : 'Page not listed'}</span>
                  <a
                    href={ev.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    Open source <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {step.officialPortalUrl && (
        <a
          href={step.officialPortalUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
        >
          Go to the official portal <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </aside>
  );
}

function StatusExplanation({
  step,
  roadmap,
  onSelectStep,
}: {
  step: RoadmapStep;
  roadmap: EvaluatedRoadmap;
  onSelectStep: (stepId: string) => void;
}) {
  if (step.applicability === 'unknown_condition') {
    return (
      <Callout icon={CircleHelp} tone="amber" title="We need one answer from you">
        Answer the question above to find out whether this step applies to your project.
      </Callout>
    );
  }
  if (step.applicability === 'not_applicable') {
    return (
      <Callout icon={MinusCircle} tone="muted" title="Not required for your project">
        Based on your answer, you can skip this step.
      </Callout>
    );
  }
  if (step.readiness === 'blocked') {
    return (
      <Callout icon={Lock} tone="rose" title="Finish these first">
        <ul className="mt-1.5 space-y-1">
          {step.unmetPrerequisiteIds.map((id) => {
            const prereqStep = roadmap.steps.find((s) => s.id === id);
            if (prereqStep) {
              return (
                <li key={id}>
                  <PrereqLink title={prereqStep.title} onClick={() => onSelectStep(id)} />
                </li>
              );
            }
            const group = roadmap.requirementGroups.find((g) => g.id === id);
            return (
              <li key={id}>
                <span className="font-medium text-foreground">{group?.title ?? id}</span>
                {group && <span className="text-muted-foreground"> — any one of:</span>}
                {group && (
                  <ul className="mt-1 space-y-1 pl-3">
                    {group.stepIds.map((sid) => (
                      <li key={sid}>
                        <PrereqLink
                          title={roadmap.steps.find((s) => s.id === sid)?.title ?? sid}
                          onClick={() => onSelectStep(sid)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </Callout>
    );
  }
  if (step.isCompleted) {
    return (
      <Callout icon={CheckCircle2} tone="primary" title="Marked done by you">
        Nice work. Steps that depend on this one are now closer to ready.
      </Callout>
    );
  }
  return (
    <Callout icon={CheckCircle2} tone="emerald" title="Ready to prepare">
      Everything this step depends on is done, so you can start on it now.
    </Callout>
  );
}

function PrereqLink({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-start gap-1 text-left font-medium text-primary hover:underline"
    >
      <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {title}
    </button>
  );
}

const CALLOUT_TONES = {
  amber: 'border-amber-500/30 bg-amber-500/10 [&_.callout-icon]:text-amber-600 dark:[&_.callout-icon]:text-amber-400',
  rose: 'border-rose-500/30 bg-rose-500/10 [&_.callout-icon]:text-rose-600 dark:[&_.callout-icon]:text-rose-400',
  emerald: 'border-emerald-500/30 bg-emerald-500/10 [&_.callout-icon]:text-emerald-600 dark:[&_.callout-icon]:text-emerald-400',
  primary: 'border-primary/30 bg-primary/10 [&_.callout-icon]:text-primary',
  muted: 'border-border bg-muted/50 [&_.callout-icon]:text-muted-foreground',
} as const;

function Callout({
  icon: Icon,
  tone,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone: keyof typeof CALLOUT_TONES;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-lg border p-3 text-sm ${CALLOUT_TONES[tone]}`}>
      <div className="flex items-center gap-2 font-semibold">
        <Icon className="callout-icon h-4 w-4 shrink-0" />
        {title}
      </div>
      <div className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

function ConditionQuestion({
  condition,
  onAnswer,
}: {
  condition: StepCondition;
  onAnswer: (field: string, answer: AnswerValue | undefined) => void;
}) {
  const question = CONDITION_QUESTIONS[condition.field] ?? condition.label;
  const isNumeric = typeof condition.expectedValue === 'number';

  return (
    <section className="rounded-lg border bg-background p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Does this apply to you?</h3>
      <p className="mt-1.5 text-sm font-medium leading-relaxed">{question}</p>

      {isNumeric ? (
        <NumericAnswer condition={condition} onAnswer={onAnswer} />
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label={question}>
          {(
            [
              ['Yes', true],
              ['No', false],
              ['Not sure', undefined],
            ] as const
          ).map(([label, answer]) => {
            const isSelected = condition.userAnswer === answer;
            return (
              <Button
                key={label}
                variant={isSelected ? 'default' : 'outline'}
                size="sm"
                aria-pressed={isSelected}
                onClick={() => onAnswer(condition.field, answer)}
              >
                {label}
              </Button>
            );
          })}
        </div>
      )}

      <p className="mt-2 text-[11px] text-muted-foreground">Your answer only changes this guide, nothing is submitted.</p>
    </section>
  );
}

function NumericAnswer({
  condition,
  onAnswer,
}: {
  condition: StepCondition;
  onAnswer: (field: string, answer: AnswerValue | undefined) => void;
}) {
  const inputId = `answer-${condition.field}`;
  const value = condition.userAnswer === undefined ? '' : String(condition.userAnswer);

  return (
    <div className="mt-3">
      <label htmlFor={inputId} className="sr-only">
        {condition.label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={inputId}
          type="number"
          inputMode="decimal"
          min={0}
          value={value}
          placeholder="e.g. 24"
          onChange={(e) => onAnswer(condition.field, e.target.value === '' ? undefined : Number(e.target.value))}
          className="h-9 w-28 rounded-lg border border-input bg-background px-3 text-sm tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <span className="text-sm text-muted-foreground">metres</span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Required when the building is taller than {String(condition.expectedValue)} m.
      </p>
    </div>
  );
}

export default GraphSandbox;
