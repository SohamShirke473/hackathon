import { ChevronRight } from "lucide-react"

import { Badge } from "@/components/ui/badge.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import { cn } from "@/lib/utils.ts"
import type { StateOperation } from "@/lib/api/types.ts"
import { canCompleteStep, stepStatus, type PlanView } from "../plan-view.ts"

interface StepChecklistProps {
  view: PlanView
  selectedStepId: string | null
  saving: boolean
  onSelectStep: (stepId: string) => void
  onUpdate: (operation: StateOperation) => void
  sourceReview?: boolean
}

/** Status-coloured tile list (design spec §9–11). */
export function StepChecklist({
  view,
  selectedStepId,
  saving,
  onSelectStep,
  onUpdate,
  sourceReview = false,
}: StepChecklistProps) {
  return (
    <ol className="flex flex-col gap-2" aria-label={sourceReview ? "Research sources" : "Plan steps"}>
      {view.steps.map((step) => {
        const evaluated = view.evaluated.get(step.id)
        const status = stepStatus(evaluated)
        const Icon = status.icon
        const number = view.stepNumber.get(step.id)
        const recorded = view.recordedCompletionIds.has(step.id)
        const pending = recorded && !view.completion.get(step.id)?.completed
        const canToggle = recorded || canCompleteStep(step, view)
        const checkboxId = `check-${step.id}`
        const isSelected = step.id === selectedStepId
        const isNotNeeded = status.key === "notNeeded"

        // Row background tinted by status when selected or always subtle
        const rowBg = isNotNeeded
          ? "bg-muted/40"
          : status.key === "done"
          ? "bg-success/4"
          : status.key === "unknown"
          ? "bg-warning/4"
          : status.key === "ready"
          ? "bg-primary/4"
          : status.key === "blocked"
          ? "bg-destructive/4"
          : "bg-card"

        return (
          <li
            key={step.id}
            className={cn(
              "flex items-center gap-0 rounded-xl border-2 transition-all",
              isSelected ? "border-primary shadow-sm" : cn("border-transparent ring-1 ring-border hover:ring-border/80"),
              rowBg
            )}
          >
            {/* Checkbox */}
            {!sourceReview && (
              <div className="flex items-center px-3">
                <Checkbox
                  id={checkboxId}
                  checked={status.key === "done"}
                  indeterminate={pending}
                  disabled={!canToggle || saving}
                  onCheckedChange={(value) =>
                    onUpdate({
                      type: "set_step_completed",
                      stepId: step.id,
                      completed: pending ? false : value === true,
                    })
                  }
                  aria-label={
                    pending
                      ? `Clear recorded completion for step ${number}, ${step.title}`
                      : `Mark step ${number}, ${step.title}, as ${status.key === "done" ? "not done" : "complete"}`
                  }
                  className="size-5"
                />
              </div>
            )}

            {/* Row button: number badge + content + chevron */}
            <button
              type="button"
              onClick={() => onSelectStep(step.id)}
              aria-current={isSelected ? "true" : undefined}
              className={cn(
                "flex min-h-[60px] flex-1 items-center gap-3 rounded-r-xl py-3 pr-3 text-left outline-none",
                "focus-visible:ring-3 focus-visible:ring-ring/50",
                sourceReview && "pl-3"
              )}
            >
              {/* Status-coloured circular number badge */}
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                  status.solid
                )}
                aria-hidden="true"
              >
                {String(number ?? "").padStart(2, "0")}
              </span>

              {/* Title + badges */}
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block text-sm font-semibold leading-snug",
                    isNotNeeded && "text-muted-foreground line-through decoration-muted-foreground/40",
                    status.key === "done" && "text-muted-foreground line-through decoration-muted-foreground/50"
                  )}
                >
                  {sourceReview ? step.title.replace(/^Review source:\s*/i, "") : step.title}
                </span>

                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Badge className={cn("h-5 gap-1 px-2 text-[11px]", status.badge)}>
                    <Icon className="size-3" aria-hidden="true" />
                    {sourceReview ? "Source extract" : status.label}
                  </Badge>
                  {step.conditionId && status.key !== "notNeeded" && (
                    <Badge className="h-5 bg-optional/12 px-2 text-[11px] text-optional">
                      Only if it applies
                    </Badge>
                  )}
                </span>
              </span>

              <ChevronRight
                className={cn(
                  "size-4 shrink-0 transition-colors",
                  isSelected ? "text-primary" : "text-muted-foreground"
                )}
                aria-hidden="true"
              />
            </button>
          </li>
        )
      })}
    </ol>
  )
}
