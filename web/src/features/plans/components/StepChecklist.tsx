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

/** Same procedure as the graph, as an accessible list (design doc §7). */
export function StepChecklist({
  view,
  selectedStepId,
  saving,
  onSelectStep,
  onUpdate,
  sourceReview = false,
}: StepChecklistProps) {
  return (
    <ol className="space-y-3" aria-label={sourceReview ? "Research sources" : "Plan steps"}>
      {view.steps.map((step) => {
        const evaluated = view.evaluated.get(step.id)
        const status = stepStatus(evaluated)
        const Icon = status.icon
        const number = view.stepNumber.get(step.id)
        const recorded = view.recordedCompletionIds.has(step.id)
        const pending = recorded && !view.completion.get(step.id)?.completed
        const canToggle = recorded || canCompleteStep(step, view)
        const checkboxId = `check-${step.id}`

        return (
          <li
            key={step.id}
            className={cn(
              "flex items-center gap-3 rounded-xl border-2 bg-card pl-4 transition-colors",
              step.id === selectedStepId
                ? "border-primary"
                : "border-transparent ring-1 ring-border",
              status.key === "notNeeded" && "bg-muted/50"
            )}
          >
            {!sourceReview && (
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
                aria-label={pending ? `Clear recorded completion for step ${number}, ${step.title}` : `Mark step ${number}, ${step.title}, as ${status.key === "done" ? "not done" : "complete"}`}
                className="size-5"
              />
            )}
            <button
              type="button"
              onClick={() => onSelectStep(step.id)}
              aria-current={step.id === selectedStepId ? "true" : undefined}
              className="flex min-h-16 flex-1 items-center gap-3 rounded-r-xl py-3 pr-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block text-[15px] leading-snug font-semibold",
                    status.key === "done" &&
                      "text-muted-foreground line-through decoration-muted-foreground/50"
                  )}
                >
                  <span className="text-muted-foreground">{sourceReview ? `Source ${number} ·` : `${number}.`}</span>{" "}
                  {sourceReview ? step.title.replace(/^Review source:\s*/i, "") : step.title}
                </span>
                <span className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge className={cn("h-6 gap-1 px-2", status.badge)}>
                    <Icon aria-hidden="true" />{" "}
                    {sourceReview ? "Source extract" : status.label}
                  </Badge>
                  {step.conditionId && status.key !== "notNeeded" && (
                    <Badge className="h-6 bg-optional/12 px-2 text-optional">
                      Only if it applies
                    </Badge>
                  )}
                </span>
              </span>
              <ChevronRight
                className="size-5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </button>
          </li>
        )
      })}
    </ol>
  )
}
