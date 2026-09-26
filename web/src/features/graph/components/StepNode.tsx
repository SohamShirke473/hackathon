import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { AlertTriangle, Check, CircleHelp, Clock, GitFork, Lock, Minus } from 'lucide-react';
import type { RoadmapStep } from '../types.ts';
import { getStepVisualState } from '../step-state.ts';

export interface StepNodeCustomData extends Record<string, unknown> {
  step: RoadmapStep;
  isSelected?: boolean;
  onToggleComplete?: (stepId: string, completed: boolean) => void;
}

export type StepFlowNode = Node<StepNodeCustomData, 'stepNode'>;

const stateIcons = {
  ready: Check,
  blocked: Lock,
  done: Check,
  needsInfo: CircleHelp,
  notRequired: Minus,
} as const;

export const StepNode = memo(function StepNode({
  data,
  targetPosition = Position.Top,
  sourcePosition = Position.Bottom,
}: NodeProps<StepFlowNode>) {
  const { step, onToggleComplete, isSelected } = data;
  const visual = getStepVisualState(step);
  const StateIcon = stateIcons[visual.key];

  // Blocked steps can't be ticked; a ticked step can always be unticked.
  const canToggle =
    Boolean(onToggleComplete) &&
    step.applicability === 'applicable' &&
    (step.isCompleted || step.readiness === 'ready');

  const handleToggle = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (canToggle) onToggleComplete?.(step.id, !step.isCompleted);
  };

  return (
    <div
      className={`group w-[260px] cursor-pointer rounded-xl border-l-4 border bg-card p-3 text-card-foreground shadow-sm transition-all hover:shadow-md ${visual.accentBorder} ${
        isSelected ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
      } ${visual.key === 'notRequired' ? 'opacity-60' : ''}`}
    >
      <Handle type="target" position={targetPosition} className="!h-2 !w-2 !min-h-0 !min-w-0 !border-0 !bg-transparent" isConnectable={false} />
      <Handle type="source" position={sourcePosition} className="!h-2 !w-2 !min-h-0 !min-w-0 !border-0 !bg-transparent" isConnectable={false} />

      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${visual.badge}`}>
          <StateIcon className="h-3 w-3" />
          {visual.label}
        </span>
        <div className="flex items-center gap-1">
          {step.isParallel && visual.key !== 'notRequired' && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300"
              title="Can be prepared at the same time as other steps"
            >
              <GitFork className="h-3 w-3" /> Parallel
            </span>
          )}
          {step.requirementGroupId && (
            <span
              className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300"
              title="Either of these documents is enough"
            >
              Either / or
            </span>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex items-start gap-2">
        <button
          type="button"
          onClick={handleToggle}
          disabled={!canToggle}
          aria-label={`${step.isCompleted ? 'Unmark' : 'Mark'} "${step.title}" as ${step.isCompleted ? 'not done' : 'done'}`}
          title={
            canToggle
              ? step.isCompleted
                ? 'Mark as not done'
                : 'Mark as done (your own checklist)'
              : step.applicability !== 'applicable'
                ? 'Answer the question in the side panel first'
                : 'Finish the prerequisites first'
          }
          className={`nodrag mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border-2 transition-colors ${
            step.isCompleted
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-muted-foreground/40 bg-background hover:border-primary'
          } disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-muted-foreground/40`}
        >
          {step.isCompleted && <Check className="h-3 w-3" strokeWidth={3} />}
        </button>
        <h3
          className={`line-clamp-2 text-[13px] font-semibold leading-snug ${
            step.isCompleted ? 'text-muted-foreground line-through decoration-muted-foreground/50' : ''
          }`}
        >
          {step.title}
        </h3>
      </div>

      <p className="mt-1 truncate pl-[26px] text-[11px] text-muted-foreground">{step.department}</p>

      <div className="mt-2.5 flex min-h-5 items-center justify-between gap-2 border-t pt-2 text-[11px] text-muted-foreground">
        {step.estimatedDuration ? (
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {step.estimatedDuration}
          </span>
        ) : (
          <span />
        )}
        {step.inconsistencyWarning ? (
          <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-3 w-3" /> Check prerequisites
          </span>
        ) : (
          step.readiness === 'blocked' &&
          step.unmetPrerequisiteIds.length > 0 && (
            <span>
              {step.unmetPrerequisiteIds.length} prerequisite
              {step.unmetPrerequisiteIds.length === 1 ? '' : 's'} left
            </span>
          )
        )}
      </div>
    </div>
  );
});
