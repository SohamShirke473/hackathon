import { ArrowRight, CircleHelp, PartyPopper } from "lucide-react"

import { Button } from "@/components/ui/button.tsx"
import type { Graph } from "@/lib/api/types.ts"
import { formatAnswer, type PlanView } from "../plan-view.ts"

interface NextActionsProps {
  graph: Graph
  view: PlanView
  onSelectStep: (stepId: string) => void
  onEditAnswers: () => void
}

/** Shown in the drawer when no step is selected: what to do now, and the answers used. */
export function NextActions({
  graph,
  view,
  onSelectStep,
  onEditAnswers,
}: NextActionsProps) {
  const { progress } = graph.evaluation
  const nextActionIds = graph.evaluation.nextActionIds.filter(
    (id) =>
      view.evaluated.get(id)?.readiness === "ready" &&
      view.evaluated.get(id)?.trafficLight === "READY"
  )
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
    <div className="flex flex-col gap-6">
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
            Keep your documents together — the office will check them when you
            apply.
          </p>
        </section>
      ) : (
        <section>
          <h2 className="text-xs font-bold tracking-wide text-primary uppercase">
            {nextActionIds.length > 1 ? "Ready to do" : "Next action"}
          </h2>
          {nextActionIds.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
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
            </p>
          ) : (
            <>
              {nextActionIds.length > 1 && (
                <p className="mt-1 text-sm text-muted-foreground">
                  These steps currently have no unmet recorded prerequisites.
                  Check each step’s sources before proceeding.
                </p>
              )}
              <ul className="mt-3 space-y-2">
                {nextActionIds.map((id) => (
                  <li key={id}>
                    <Button
                      variant="outline"
                      className="h-auto min-h-11 w-full justify-between gap-3 py-2 text-left whitespace-normal"
                      onClick={() => onSelectStep(id)}
                    >
                      <span>
                        <span className="text-muted-foreground">
                          Step {view.stepNumber.get(id)}.
                        </span>{" "}
                        {view.nodeById.get(id)?.title}
                      </span>
                      <ArrowRight className="shrink-0" />
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {waitingOnAnswer.length > 0 && (
        <section className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-warning-foreground uppercase">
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
            <h2 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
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
