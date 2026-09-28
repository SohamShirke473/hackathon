import { useCallback, useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ListChecks,
  MessageCircle,
  Network,
  PartyPopper,
  Info,
} from "lucide-react"
import { Button } from "@/components/ui/button.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import { Label } from "@/components/ui/label.tsx"
import { Progress } from "@/components/ui/progress.tsx"
import type { Graph, Plan, StateOperation } from "@/lib/api/types.ts"
import { RoadmapGraph } from "@/features/graph/RoadmapGraph.tsx"
import {
  GROUP_CLASSIFICATION_LABEL,
  STATUS_LEGEND,
  buildPlanView,
  documentGroupsFor,
  getNextActionIds,
  stepStatus,
  type PlanView,
} from "../plan-view.ts"
import { ChatMarkdown } from "./ChatMarkdown.tsx"
import { NextActions } from "./NextActions.tsx"
import { PlanChat } from "./PlanChat.tsx"
import { StepChecklist } from "./StepChecklist.tsx"
import { StepDetails } from "./StepDetails.tsx"
import { Link } from "react-router"
import { cn } from "@/lib/utils.ts"

type ViewMode = "map" | "checklist" | "documents"

interface PlanWorkspaceProps {
  plan: Plan
  saving: boolean
  /** Message from the last failed save, if any. */
  updateError: string | null
  onUpdate: (operation: StateOperation) => void
  onEditAnswers: (questionId?: string) => void
}

/** Content grows with the page; the map keeps its own usable canvas size. */
export function PlanWorkspace(props: PlanWorkspaceProps) {
  return <PlanWorkspaceContent key={props.plan.id} {...props} />
}

function PlanWorkspaceContent({
  plan,
  saving,
  updateError,
  onUpdate,
  onEditAnswers,
}: PlanWorkspaceProps) {
  const graph = plan.graphJson
  const view = useMemo(() => buildPlanView(graph), [graph])
  const [mode, setMode] = useState<ViewMode>("map")
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatPrompt, setChatPrompt] = useState("")
  const [verifiedTooltipOpen, setVerifiedTooltipOpen] = useState(false)
  const detailsRef = useRef<HTMLElement>(null)
  const selectStep = useCallback((id: string) => {
    setSelectedStepId(id)
    if (window.innerWidth < 1024)
      requestAnimationFrame(() =>
        detailsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        })
      )
  }, [])

  const { progress, warnings } = graph.evaluation
  const NOTICE_CODES = ["SYNTHETIC_FIXTURE", "RESEARCH_NOT_REVIEWED"]
  const alerts = warnings.filter((w) => !NOTICE_CODES.includes(w.code))
  const isSample = graph.dataMode === "synthetic"
  const isResearch = graph.dataMode === "research"
  const sourceReview = warnings.some((w) => w.code === "SOURCE_REVIEW_ONLY")
  const draft = warnings.some((w) => w.code === "DRAFT_PROCEDURE")
  const connectionCount = new Set(
    graph.edges
      .filter((e) => view.nodeById.get(e.sourceNodeId)?.kind === "step")
      .map((e) => `${e.sourceNodeId}->${e.targetStepId}`)
  ).size
  const unresolvedQuestions = graph.questions.filter(
    (q) => graph.state.answers[q.id] == null
  )

  // Compute status counts from the evaluator data
  const completedCount = progress.completed
  const needsVerificationCount = view.steps.filter(
    (s) => stepStatus(view.evaluated.get(s.id)).key === "unknown"
  ).length
  const readyCount = view.steps.filter(
    (s) => stepStatus(view.evaluated.get(s.id)).key === "ready"
  ).length

  const details = selectedStepId ? (
    <StepDetails
      key={selectedStepId}
      graph={graph}
      view={view}
      stepId={selectedStepId}
      saving={saving}
      onSelectStep={selectStep}
      onAnswerQuestion={(id) => onEditAnswers(id)}
      onUpdate={onUpdate}
      onClose={() => setSelectedStepId(null)}
      planId={plan.id}
      revision={plan.revision}
      onAsk={(issue) => {
        const step = view.nodeById.get(selectedStepId)
        setChatPrompt(`I'm stuck on step ${view.stepNumber.get(selectedStepId)}: ${step?.title ?? selectedStepId}. ${issue}\nPlease help with this step using the saved plan and cited sources. Do not change the roadmap.`)
        setChatOpen(true)
      }}
    />
  ) : null

  const nextActions = (
    <NextActions
      graph={graph}
      view={view}
      onSelectStep={selectStep}
      onEditAnswers={() => onEditAnswers()}
    />
  )
  const eyebrow = sourceReview
    ? "Your research · Source collection"
    : draft ? "Your research · Draft roadmap" : "Your research · Procedure roadmap"

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 pt-3 pb-24 [overflow-wrap:anywhere] sm:px-6">
      <PlanChat
        planId={plan.id}
        graph={graph}
        open={chatOpen}
        initialPrompt={chatPrompt}
        onOpenChange={(open) => { setChatOpen(open); if (!open) setChatPrompt("") }}
      />

      {/* Back link */}
      <div>
        <Link
          to="/plans"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Back to my plans
        </Link>
      </div>

      {/* Roadmap header */}
      <header className="flex flex-col gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-widest text-primary uppercase">
            {eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[26px]">
            {plan.title}
          </h1>
          {!sourceReview ? (
            <div className="mt-3 flex max-w-xl items-center gap-3">
              <Progress
                value={progress.percent ?? 0}
                aria-label="Plan progress"
                className="flex-1 [&_[data-slot=progress-track]]:h-1.5"
              />
              <span className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground">
                {progress.completed} of {progress.total} steps completed
              </span>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Sources are available to review. A reliable step-by-step procedure
              has not been established yet.
            </p>
          )}
        </div>
        {!sourceReview && (
          <div className="grid shrink-0 grid-cols-2 divide-x divide-border border-l sm:grid-cols-4">
            <HeaderMetric label="Total steps" value={view.steps.length} variant="neutral" />
            <HeaderMetric label="Completed" value={completedCount} variant="done" />
            <HeaderMetric label="Need verification" value={needsVerificationCount} variant="verify" />
            <HeaderMetric label="Ready to do" value={readyCount} variant="ready" />
          </div>
        )}
      </header>

      {/* "Next Up" section — driven by the same evaluator action list as the inspector */}
      {!sourceReview && <NextUpSection graph={graph} view={view} onSelectStep={selectStep} />}

      {/* Alerts strip (non-verified, missing connections, etc.) */}
      {(alerts.length > 0 || (view.steps.length > 1 && !connectionCount)) && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2.5 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
          <div>
            <p className="font-semibold">
              {sourceReview
                ? "Sources found. Procedure still unverified."
                : "Some details still need checking."}
            </p>
            <p className="text-muted-foreground">
              {draft
                ? "Your roadmap is ready to explore. Steps and their suggested order still need review."
                : !connectionCount
                  ? "No order is established between these cards."
                  : "Select a step to inspect its evidence."}
            </p>
          </div>
        </div>
      )}

      {/* Roadmap workspace */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section
          aria-label={mode === "map" ? "Steps map" : "Steps checklist"}
          className="flex min-w-0 flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-bold tracking-widest text-muted-foreground uppercase">
                {sourceReview ? "Research sources" : "Your roadmap"}
              </h2>
              {!sourceReview && (
                <VerifiedLabel
                  open={verifiedTooltipOpen}
                  onToggle={() => setVerifiedTooltipOpen((o) => !o)}
                  onClose={() => setVerifiedTooltipOpen(false)}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMode("map")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-all",
                  mode === "map"
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
                aria-pressed={mode === "map"}
              >
                <Network className="size-4" aria-hidden="true" /> Graph
              </button>
              <button
                type="button"
                onClick={() => setMode("checklist")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-all",
                  mode === "checklist"
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
                aria-pressed={mode === "checklist"}
              >
                <ListChecks className="size-4" aria-hidden="true" /> Tiles
              </button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMode("documents")}
                aria-pressed={mode === "documents"}
                className={cn(
                  mode === "documents" &&
                  "border-primary bg-primary text-primary-foreground shadow-sm"
                )}
              >
                Required Documents
              </Button>
            </div>
          </div>

          {mode === "map" ? (
            <>
              {!sourceReview && <Legend draft={draft} />}

              <div className="h-[min(65svh,640px)] min-h-[420px]">
                <RoadmapGraph
                  key={`${plan.id}:${plan.procedureVersionId}`}
                  graph={graph}
                  view={view}
                  selectedStepId={selectedStepId}
                  onSelectStep={selectStep}
                />
              </div>

              <p className="px-1 text-xs text-muted-foreground">
                Select a step for details. Drag its grip to reposition it,
                drag empty space to pan, and use + / − to zoom.
              </p>
            </>
          ) : mode === "checklist" ? (
            <StepChecklist
              view={view}
              selectedStepId={selectedStepId}
              saving={saving}
              onSelectStep={selectStep}
              onUpdate={onUpdate}
              sourceReview={sourceReview}
            />
          ) : (
            <RequiredDocumentsView
              graph={graph}
              view={view}
              selectedStepId={selectedStepId}
              onSelectStep={selectStep}
              saving={saving}
              onUpdate={onUpdate}
              onAsk={(issue) => {
                setChatPrompt(issue)
                setChatOpen(true)
              }}
            />
          )}
        </section>

        {/* Right-side step inspector */}
        <aside
          ref={detailsRef}
          aria-label={sourceReview ? "Source details" : selectedStepId ? "Step details" : "Next actions"}
          className="min-w-0 scroll-mt-28 rounded-2xl border bg-card p-5 shadow-sm lg:sticky lg:top-4"
        >
          {details ?? nextActions}
        </aside>
      </div>

      {/* Secondary notices stay below the roadmap workspace. */}
      {unresolvedQuestions.length > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3"
          role="status"
        >
          <p className="text-sm">
            Your graph is ready to view. {unresolvedQuestions.length}{" "}
            {unresolvedQuestions.length === 1
              ? "question remains"
              : "questions remain"}
            ; affected steps may need more information.
          </p>
          <Button
            variant="outline"
            onClick={() => onEditAnswers(unresolvedQuestions[0].id)}
          >
            Review questions
          </Button>
        </div>
      )}

      {updateError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm font-medium"
        >
          {updateError}
        </p>
      )}

      {(isSample || isResearch) && (
        <p className="text-center text-xs text-muted-foreground">
          {isSample
            ? "Sample data for development — not official guidance. Your progress is saved in this browser."
            : "Researched from the cited sources and not yet reviewed by an official. Always check the official website before you apply."}
        </p>
      )}

      {/* Sticky floating chat button */}
      <button
        type="button"
        onClick={() => setChatOpen(true)}
        className="fixed bottom-6 right-6 z-50 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-all hover:bg-primary/90 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        aria-label="Ask a question about your roadmap"
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        Ask a question
      </button>
    </div>
  )
}

// ── Header metrics ─────────────────────────────────────────────────────────

type MetricVariant = "neutral" | "done" | "verify" | "ready"

const METRIC_STYLES: Record<MetricVariant, string> = {
  neutral: "text-muted-foreground",
  done: "text-success",
  verify: "text-warning-foreground",
  ready: "text-primary",
}

function RequiredDocumentsView({
  graph,
  view,
  selectedStepId,
  onSelectStep,
  saving,
  onUpdate,
  onAsk,
}: {
  graph: Graph
  view: PlanView
  selectedStepId: string | null
  onSelectStep: (id: string) => void
  saving: boolean
  onUpdate: (operation: StateOperation) => void
  onAsk?: (issue: string) => void
}) {
  const steps = view.steps

  return (
    <div className="rounded-2xl border bg-card">
      <div className="border-b px-5 py-4">
        <h3 className="text-base font-semibold">
          Required documents
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Documents identified for the steps in your roadmap.
          Select a step to view its checklist.
        </p>
      </div>

      <div className="divide-y">
        {steps.map((step) => {
          const documentGroups = documentGroupsFor(graph, view, step.id)
          const documentCount = documentGroups.reduce(
            (count, group) => count + group.items.length,
            0
          )

          const selected = selectedStepId === step.id
          const evaluated = view.evaluated.get(step.id)
          const status = stepStatus(evaluated)
          const number = view.stepNumber.get(step.id)

          return (
            <button
              key={step.id}
              type="button"
              onClick={() => onSelectStep(step.id)}
              className={cn(
                "flex w-full items-center gap-4 px-5 py-4 text-left transition-colors",
                "hover:bg-muted/40",
                selected && "bg-primary/5"
              )}
            >
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  status.solid
                )}
              >
                {String(number ?? "").padStart(2, "0")}
              </span>

              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {step.title}
                </p>

                <p className="mt-0.5 text-xs text-muted-foreground">
                  {documentCount > 0
                    ? `${documentCount} ${documentCount === 1 ? "document" : "documents"
                    }`
                    : "No document checklist extracted"}
                </p>
              </div>

              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium",
                  status.badge
                )}
              >
                {status.label}
              </span>
            </button>
          )
        })}
      </div>

      {selectedStepId && (
        <DocumentChecklistPanel
          graph={graph}
          view={view}
          stepId={selectedStepId}
          saving={saving}
          onUpdate={onUpdate}
          onAsk={onAsk}
        />
      )}
    </div>
  )
}

function DocumentChecklistPanel({
  graph,
  view,
  stepId,
  saving,
  onUpdate,
  onAsk,
}: {
  graph: Graph
  view: PlanView
  stepId: string
  saving: boolean
  onUpdate: (operation: StateOperation) => void
  onAsk?: (issue: string) => void
}) {
  const documentGroups = documentGroupsFor(graph, view, stepId)

  const noDocuments = graph.evaluation.warnings.find(
    (w) =>
      w.code === "NO_DOCUMENTS_REQUIRED" &&
      w.nodeIds.includes(stepId)
  )

  if (documentGroups.length === 0) {
    return (
      <div className="border-t p-5">
        <p className="text-sm text-muted-foreground">
          {noDocuments
            ? "The cited source says no documents are required for this step."
            : "A document checklist has not been extracted for this step yet. This does not mean that no documents are needed."}
        </p>

        {!noDocuments && onAsk && (
          <Button
            variant="outline"
            className="mt-4"
            onClick={() =>
              onAsk(
                "Which documents are required for this step? Please research missing details and cite official sources."
              )
            }
          >
            Ask about missing documents
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="border-t p-5">
      <div className="space-y-6">
        {documentGroups.map(({ group, items }) => (
          <fieldset key={group.id} className="space-y-2">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {group.classification &&
                GROUP_CLASSIFICATION_LABEL[group.classification]
                ? GROUP_CLASSIFICATION_LABEL[group.classification]
                : group.mode === "any"
                  ? "Any one of these is enough"
                  : "You need all of these"}
            </legend>

            {items.map((item) => {
              const id = `doc-${stepId}-${item.id}`

              const checked =
                graph.state.declaredRequirementIds.includes(item.id)

              return (
                <Label
                  key={item.id}
                  htmlFor={id}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal",
                    checked && "border-success/40 bg-success/5"
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={checked}
                    disabled={saving}
                    onCheckedChange={(value) =>
                      onUpdate({
                        type: "set_requirement_available",
                        requirementId: item.id,
                        available: value === true,
                      })
                    }
                    className="mt-0.5"
                  />

                  <div className="min-w-0">
                    <span className="block font-medium">
                      {item.title}
                    </span>

                    <div className="text-muted-foreground">
                      <ChatMarkdown text={item.description} />
                    </div>
                  </div>
                </Label>
              )
            })}
          </fieldset>
        ))}

        <p className="text-xs text-muted-foreground">
          Ticking a document only records that you have it. It does not
          verify it.
        </p>
      </div>
    </div>
  )
}

function HeaderMetric({
  label,
  value,
  variant,
}: {
  label: string
  value: number
  variant: MetricVariant
}) {
  const color = METRIC_STYLES[variant]
  return (
    <div className="flex min-w-[92px] flex-col gap-0.5 px-4 py-1 first:pl-4 last:pr-0">
      <span
        className={cn(
          "text-xl font-bold tabular-nums",
          color
        )}
      >
        {value}
      </span>
      <p className="text-xs font-medium leading-tight text-muted-foreground">{label}</p>
    </div>
  )
}

// ── "Not officially verified" pill + tooltip ───────────────────────────────

function VerifiedLabel({
  open,
  onToggle,
  onClose,
}: {
  open: boolean
  onToggle: () => void
  onClose: () => void
}) {
  return (
    <div className="relative inline-flex">
      <button
        type="button"
        onClick={onToggle}
        onBlur={(e) => {
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) {
            onClose()
          }
        }}
        className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/8 px-2 py-0.5 text-[11px] font-medium text-warning-foreground transition-colors hover:bg-warning/15"
        aria-expanded={open}
        aria-haspopup="true"
      >
        <Info className="size-3" aria-hidden="true" />
        Not officially verified
      </button>
      {open && (
        <div
          role="tooltip"
          className="absolute left-0 top-full z-50 mt-2 w-[360px] max-w-[calc(100vw-2rem)] rounded-xl border bg-card p-4 text-sm shadow-md"
        >
          <p className="font-semibold">Research &amp; evidence</p>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">
            This roadmap is based on information from official sources and has
            not been reviewed by an official. Always verify details on the
            official website before you apply.
          </p>
        </div>
      )}
    </div>
  )
}

// ── Next Up section ────────────────────────────────────────────────────────

function NextUpSection({
  graph,
  view,
  onSelectStep,
}: {
  graph: Graph
  view: PlanView
  onSelectStep: (id: string) => void
}) {
  const { progress } = graph.evaluation
  const allDone =
    progress.total > 0 &&
    progress.completed === progress.total &&
    !progress.provisional

  const nextActionIds = getNextActionIds(graph, view)

  if (allDone) {
    return (
      <section className="flex items-center gap-3 rounded-xl border border-success/40 bg-success/5 px-4 py-3">
        <PartyPopper className="size-5 shrink-0 text-success" aria-hidden="true" />
        <div>
          <p className="font-semibold text-success">All steps are done</p>
          <p className="text-sm text-muted-foreground">
            Keep your documents together — the office will check them when you apply.
          </p>
        </div>
      </section>
    )
  }

  if (nextActionIds.length === 0) return null

  const [primaryId, ...alsoIds] = nextActionIds

  return (
    <section className="rounded-xl border border-primary/20 bg-primary/5 p-4">
      <div className="mb-3">
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-widest text-primary uppercase">
          <span aria-hidden="true">✨</span> Next up
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Based on your progress and step dependencies
        </p>
      </div>

      <NextUpCard id={primaryId} view={view} onSelect={onSelectStep} />

      {alsoIds.length > 0 && (
        <div className="mt-3">
          <p className="mb-2 text-xs font-semibold text-muted-foreground">
            You can also do independently:
          </p>
          <div className="flex flex-col gap-2">
            {alsoIds.map((id) => (
              <NextUpCard key={id} id={id} view={view} onSelect={onSelectStep} compact />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function NextUpCard({
  id,
  view,
  onSelect,
  compact = false,
}: {
  id: string
  view: PlanView
  onSelect: (id: string) => void
  compact?: boolean
}) {
  const step = view.nodeById.get(id)
  const evaluated = view.evaluated.get(id)
  const status = stepStatus(evaluated)
  const number = view.stepNumber.get(id)

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card p-3 sm:flex-row sm:items-center",
        compact ? "py-2" : "py-3"
      )}
    >
      {/* Numbered status badge */}
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
          status.solid
        )}
        aria-label={`Step ${number}`}
      >
        {String(number ?? "").padStart(2, "0")}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("font-semibold leading-snug", compact ? "text-sm" : "text-[15px]")}>
          {step?.title}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-medium",
            status.badge
          )}
        >
          {status.label}
        </span>
        <Button
          size="sm"
          variant="default"
          className="shrink-0 gap-1"
          onClick={() => onSelect(id)}
        >
          Open step <ArrowRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}

// ── Legend ────────────────────────────────────────────────────────────────

function Legend({ draft = false }: { draft?: boolean }) {
  return (
    <ul
      className="sticky top-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border-b bg-card/95 px-1 py-2 text-xs text-muted-foreground backdrop-blur-sm"
      aria-label="Legend"
    >
      {STATUS_LEGEND.map(({ key, label, icon: Icon, solid }) => (
        <li key={key} className="inline-flex items-center gap-1.5">
          <span
            className={`flex size-4 items-center justify-center rounded-full ${solid}`}
          >
            <Icon className="size-2.5" aria-hidden="true" />
          </span>
          {label}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <span aria-hidden="true">→</span>{" "}
        {draft ? "Suggested next step" : "Prerequisite to next action"}
      </li>
      <li className="inline-flex items-center gap-1.5">
        <svg width="20" height="6" aria-hidden="true">
          <line
            x1="0"
            y1="3"
            x2="20"
            y2="3"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
        </svg>
        Only if it applies
      </li>
    </ul>
  )
}
