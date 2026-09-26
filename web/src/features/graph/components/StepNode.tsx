import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { cn } from '@/lib/utils.ts';
import type { StepStatus } from '@/features/plans/plan-view.ts';

export interface StepNodeData extends Record<string, unknown> {
  stepId: string;
  number: number;
  title: string;
  status: StepStatus;
  conditional: boolean;
  selected: boolean;
  dimmed: boolean;
  onSelect: (stepId: string) => void;
}

export type StepFlowNode = Node<StepNodeData, 'stepNode'>;

/** Compact, keyboard-focusable node: icon, number, short title, status (design doc §7–8). */
export const StepNode = memo(function StepNode({
  data,
  targetPosition = Position.Top,
  sourcePosition = Position.Bottom,
}: NodeProps<StepFlowNode>) {
  const { status, number, title, conditional, selected, dimmed, onSelect, stepId } = data;
  const Icon = status.icon;
  const ariaLabel = `Step ${number}, ${title}${conditional ? ', conditional' : ''}, ${status.label}`;

  return (
    <>
      <Handle type="target" position={targetPosition} isConnectable={false} className="!pointer-events-none !h-1 !w-1 !min-h-0 !min-w-0 !border-0 !bg-transparent" />
      <button
        type="button"
        aria-label={ariaLabel}
        aria-pressed={selected}
        onClick={() => onSelect(stepId)}
        className={cn(
          'nodrag nopan flex w-[240px] items-start gap-3 rounded-xl border-2 bg-card p-3 text-left text-card-foreground shadow-xs transition-[opacity,box-shadow] duration-150 outline-none',
          'hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/60',
          status.border,
          selected && 'ring-3 ring-primary/70',
          dimmed && 'opacity-35',
          status.key === 'notNeeded' && 'bg-muted/60'
        )}
      >
        <span className={cn('mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full', status.solid)}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold leading-snug">
            <span className="text-muted-foreground">{number}.</span> {title}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className={cn('rounded-full px-1.5 py-0.5 text-[11px] font-medium', status.badge)}>{status.label}</span>
            {conditional && status.key !== 'notNeeded' && (
              <span className="rounded-full bg-optional/12 px-1.5 py-0.5 text-[11px] font-medium text-optional">If it applies</span>
            )}
          </span>
        </span>
      </button>
      <Handle type="source" position={sourcePosition} isConnectable={false} className="!pointer-events-none !h-1 !w-1 !min-h-0 !min-w-0 !border-0 !bg-transparent" />
    </>
  );
});
