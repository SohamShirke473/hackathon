import { memo } from "react"
import { GripHorizontal } from "lucide-react"
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react"
import { cn } from "@/lib/utils.ts"
import type { StepStatus } from "@/features/plans/plan-view.ts"

export interface StepNodeData extends Record<string, unknown> {
  stepId: string
  number: number
  title: string
  status: StepStatus
  conditional: boolean
  selected: boolean
  dimmed: boolean
  sourceReview: boolean
  onSelect: (stepId: string) => void
}

export type StepFlowNode = Node<StepNodeData, "stepNode">

/**
 * Compact graph node: status-coloured numbered badge, title, status pill.
 * The number badge IS the primary status indicator (spec §12–15).
 */
export const StepNode = memo(function StepNode({
  data,
  targetPosition = Position.Top,
  sourcePosition = Position.Bottom,
}: NodeProps<StepFlowNode>) {
  const {
    status,
    number,
    title,
    conditional,
    selected,
    dimmed,
    onSelect,
    stepId,
    sourceReview,
  } = data
  const Icon = status.icon
  const label = `${sourceReview ? "Source" : "Step"} ${number}`
  const ariaLabel = `${label}, ${title}${conditional ? ", conditional" : ""}, ${sourceReview ? "Source extract" : status.label}`

  return (
    <>
      <Handle
        type="target"
        position={targetPosition}
        isConnectable={false}
        className="!pointer-events-none !h-1 !min-h-0 !w-1 !min-w-0 !border-0 !bg-transparent"
      />
      <div
        className={cn(
          "min-h-[148px] w-[260px] overflow-hidden rounded-xl border-2 bg-card text-card-foreground shadow-sm transition-all",
          status.border,
          selected && "shadow-md ring-2 ring-primary/50 ring-offset-1",
          dimmed && "opacity-60"
        )}
      >
        {/* Drag handle header */}
        <div
          className="step-drag-handle flex cursor-grab items-center justify-between border-b bg-muted/30 px-3 py-1.5 active:cursor-grabbing"
          title="Drag to reposition this card"
        >
          <span className="flex items-center gap-2">
            {/* Status-coloured numbered circle */}
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                status.solid
              )}
              aria-label={label}
            >
              {String(number).padStart(2, "0")}
            </span>
            <span className="text-[11px] font-medium text-muted-foreground">
              {sourceReview ? "Source" : "Step"}
            </span>
          </span>
          <GripHorizontal className="size-3.5 text-muted-foreground/60" aria-hidden="true" />
        </div>

        {/* Node body */}
        <button
          type="button"
          aria-label={ariaLabel}
          aria-pressed={selected}
          onClick={() => onSelect(stepId)}
          className={cn(
            "nodrag nopan flex min-h-[108px] w-full flex-col gap-2 p-3 text-left [overflow-wrap:anywhere] outline-none",
            "hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset",
            status.key === "notNeeded" && "bg-muted/50"
          )}
        >
          {/* Title */}
          <span className="line-clamp-3 text-sm leading-snug font-semibold">
            {sourceReview ? title.replace(/^Review source:\s*/i, "") : title}
          </span>

          {/* Status pill + conditional badge */}
          <span className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                status.badge
              )}
            >
              <Icon className="size-3" aria-hidden="true" />
              {sourceReview ? "Source extract" : status.label}
            </span>
            {conditional && status.key !== "notNeeded" && (
              <span className="rounded-full bg-optional/12 px-1.5 py-0.5 text-[11px] font-medium text-optional">
                If it applies
              </span>
            )}
          </span>
        </button>
      </div>
      <Handle
        type="source"
        position={sourcePosition}
        isConnectable={false}
        className="!pointer-events-none !h-1 !min-h-0 !w-1 !min-w-0 !border-0 !bg-transparent"
      />
    </>
  )
})
