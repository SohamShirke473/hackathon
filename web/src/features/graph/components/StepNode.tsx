import { memo } from "react"
import { GripHorizontal, ArrowUpRight } from "lucide-react"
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

/** Compact, keyboard-focusable node: icon, number, short title, status (design doc §7–8). */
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
  const ariaLabel = `${sourceReview ? "Source" : "Step"} ${number}, ${title}${conditional ? ", conditional" : ""}, ${sourceReview ? "Source extract" : status.label}`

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
          "min-h-[156px] w-[260px] overflow-hidden rounded-xl border-2 bg-card text-card-foreground shadow-sm transition-shadow",
          status.border,
          selected && "shadow-md ring-3 ring-primary/60",
          dimmed && "opacity-45"
        )}
      >
        <div
          className="step-drag-handle flex cursor-grab items-center justify-between border-b bg-muted/35 px-3 py-1.5 text-[11px] font-medium text-muted-foreground active:cursor-grabbing"
          title="Drag to reposition this card"
        >
          <span>
            {sourceReview ? "Source" : "Step"} {number}
          </span>
          <GripHorizontal className="size-4" aria-hidden="true" />
        </div>
        <button
          type="button"
          aria-label={ariaLabel}
          aria-pressed={selected}
          onClick={() => onSelect(stepId)}
          className={cn(
            "nodrag nopan flex min-h-[118px] w-full items-start gap-3 p-3 text-left [overflow-wrap:anywhere] outline-none",
            "hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset",
            status.key === "notNeeded" && "bg-muted/60"
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full",
              status.solid
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-3 text-sm leading-snug font-semibold">
              {sourceReview ? title.replace(/^Review source:\s*/i, "") : title}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] font-medium",
                  status.badge
                )}
              >
                {sourceReview ? "Source extract" : status.label}
              </span>
              {conditional && status.key !== "notNeeded" && (
                <span className="rounded-full bg-optional/12 px-1.5 py-0.5 text-[11px] font-medium text-optional">
                  If it applies
                </span>
              )}
            </span>
            <span className="mt-2 flex items-center gap-1 text-[11px] text-primary">
              {sourceReview ? "Read source" : "View details"}{" "}
              <ArrowUpRight className="size-3" />
            </span>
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
