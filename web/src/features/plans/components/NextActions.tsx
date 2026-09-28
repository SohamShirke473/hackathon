import { ArrowRight, CircleHelp, PartyPopper } from "lucide-react"

import { Button } from "@/components/ui/button.tsx"
import type { Graph } from "@/lib/api/types.ts"
import { cn } from "@/lib/utils.ts"
import { formatAnswer, getNextActionIds, stepStatus, type PlanView } from "../plan-view.ts"

interface NextActionsProps {
  graph: Graph
  view: PlanView
  onSelectStep: (stepId: string) => void
  onEditAnswers: () => void
}

/** Shown in the right inspector panel when no step is selected. */
export function NextActions({
  graph,
  view,
  onSelectStep,
  onEditAnswers,
}: NextActionsProps) {
  const { progress } = graph.evaluation
  const nextActionIds = getNextActionIds(graph, view)
  const allDone =
    progress.total > 0 &&
    progress.completed === progress.total &&
    !progress.provisional
  const sourceReview = graph.evaluation.warnings.some(
    (w) => w.code === "SOURCE_REVIEW_ONLY"
  )
  const waitingOnAnswer = view.steps.filter(
    (s) => (view.evaluated.get(s.id)?.unresolvedConditionIds.length ?? 0) > 0
  )

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div>
        <p className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
          Step inspector
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {sourceReview
            ? "Select a source to read its extract and open the original."
            : "Select any step on the left to see its requirements, documents and sources."}
        </p>
      </div>

      {sourceReview ? (
        <section className="rounded-xl border bg-muted/30 p-4">
          <h2 className="font-semibold">Start with the saved sources</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Research found pages, but could not establish reliable procedure
            steps or their order. Select a source to read its extract and open
            the original.
          </p>
          {view.steps[0] && (
            <Button
              className="mt-4 w-full"
              onClick={() => onSelectStep(view.steps[0].id)}
            >
              Read first source <ArrowRight />
            </Button>
          )}
        </section>
      ) : allDone ? (
        <section className="rounded-lg border border-success/40 bg-success/5 p-4">
          <PartyPopper className="size-6 text-success" aria-hidden="true" />
          <h2 className="mt-2 text-base font-semibold">All steps are done</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Keep your documents together — the office will check them when you apply.
          </p>
        </section>
      ) : nextActionIds.length > 0 ? (
        <section>
          <p className="text-[11px] font-bold tracking-widest text-primary uppercase">
            {nextActionIds.length > 1 ? "Ready to do" : "Next action"}
          </p>
          {nextActionIds.length > 1 && (
            <p className="mt-1 text-sm text-muted-foreground">
              These steps have no unmet prerequisites. Check each step's sources before proceeding.
            </p>
          )}
          <ul className="mt-3 space-y-2">
            {nextActionIds.map((id) => {
              const evaluated = view.evaluated.get(id)
              const status = stepStatus(evaluated)
              const number = view.stepNumber.get(id)
              return (
                <li key={id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-xl border-2 border-transparent bg-primary/5 ring-1 ring-primary/20 p-3 text-left transition-all hover:bg-primary/8 hover:ring-primary/40"
                    onClick={() => onSelectStep(id)}
                  >
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                        status.solid
                      )}
                    >
                      {String(number ?? "").padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug">
                        {view.nodeById.get(id)?.title}
                      </span>
                      <span
                        className={cn(
                          "mt-1 inline-block rounded-full px-1.5 py-0.5 text-[11px] font-medium",
                          status.badge
                        )}
                      >
                        {status.label}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ) : (
        <section className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
          {graph.evaluation.warnings.some((w) =>
            [
              "MISSING_EVIDENCE",
              "CITATIONS_DROPPED",
              "SOURCE_REVIEW_ONLY",
              "DRAFT_PROCEDURE",
            ].includes(w.code)
          )
            ? "Review the draft steps and their sources. The available evidence does not yet confirm which actions are ready to do. You can still record your own progress."
            : "Nothing can be started right now. Check the blocked steps or answer the remaining questions."}
        </section>
      )}

      {waitingOnAnswer.length > 0 && (
        <section className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
          <h2 className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-warning-foreground uppercase">
            <CircleHelp className="size-3.5" aria-hidden="true" /> Waiting for
            your answer
          </h2>
          <p className="mt-1.5">
            {waitingOnAnswer.length === 1
              ? "One step depends"
              : `${waitingOnAnswer.length} steps depend`}{" "}
            on a question you skipped.
          </p>
          <Button
            variant="outline"
            className="mt-3 h-11 w-full"
            onClick={onEditAnswers}
          >
            Answer skipped questions
          </Button>
        </section>
      )}

      {graph.questions.length > 0 && (
        <section>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
              Your answers
            </h2>
            <Button
              variant="link"
              size="sm"
              className="h-8 px-0"
              onClick={onEditAnswers}
            >
              Change
            </Button>
          </div>
          <dl className="mt-2 space-y-2.5 text-sm">
            {graph.questions.map((q) => (
              <div key={q.id}>
                <dt className="text-muted-foreground">{q.text}</dt>
                <dd className="font-medium">
                  {formatAnswer(q, graph.state.answers[q.id])}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <p className="rounded-lg border border-dashed p-3 text-xs leading-relaxed text-muted-foreground">
        {sourceReview
          ? "Select a source to inspect its evidence. Sources cannot be marked as completed application steps."
          : "Select a card for documents, sources and completion controls. Moving cards changes only their display, not the procedure."}
      </p>
    </div>
  )
}
