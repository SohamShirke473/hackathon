import { useCallback, useMemo, useRef, useState } from "react"
import { AlertTriangle, ListChecks, Network } from "lucide-react"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/components/ui/button.tsx"
import { Progress } from "@/components/ui/progress.tsx"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"
import type { Plan, StateOperation } from "@/lib/api/types.ts"
import { RoadmapGraph } from "@/features/graph/RoadmapGraph.tsx"
import { STATUS_LEGEND, buildPlanView } from "../plan-view.ts"
import { NextActions } from "./NextActions.tsx"
import { PlanChat } from "./PlanChat.tsx"
import { StepChecklist } from "./StepChecklist.tsx"
import { StepDetails } from "./StepDetails.tsx"
import { useMessages } from "../hooks.ts"
import { ChatMarkdown } from "./ChatMarkdown.tsx"
import { ResearchActivity } from "./ResearchActivity.tsx"
import { plansApi } from "@/lib/api/client.ts"

type ViewMode = "map" | "checklist"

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
  const messages = useMessages(plan.id)
  const result = [...(messages.data?.data ?? [])].reverse().find(
    (message) =>
      // Streaming follow-ups use the run ID as their message ID; keep the research summary separate.
      message.role === "assistant" &&
      message.id !== message.metadata?.runId &&
      message.metadata?.evidenceIds?.some((id) =>
        graph.evidence.some((e) => e.id === id)
      )
  )
  const view = useMemo(() => buildPlanView(graph), [graph])
  const researchRunId = result?.metadata?.runId
  const researchRun = useQuery({
    queryKey: ["research-summary", plan.id, researchRunId],
    queryFn: () => plansApi.getRun(plan.id, researchRunId!),
    enabled: !!researchRunId,
    retry: false,
  })
  const [mode, setMode] = useState<ViewMode>("map")
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatPrompt, setChatPrompt] = useState("")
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
  const sourceCount = new Set(graph.evidence.map((e) => e.sourceUrl)).size
  const unresolvedQuestions = graph.questions.filter(
    (q) => graph.state.answers[q.id] == null
  )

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
        setChatPrompt(`I’m stuck on step ${view.stepNumber.get(selectedStepId)}: ${step?.title ?? selectedStepId}. ${issue}\nPlease help with this step using the saved plan and cited sources. Do not change the roadmap.`)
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

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 pt-3 pb-24 [overflow-wrap:anywhere] sm:px-6">
      <PlanChat planId={plan.id} graph={graph} open={chatOpen} initialPrompt={chatPrompt}
        onOpenChange={open => { setChatOpen(open); if (!open) setChatPrompt("") }} />
      {/* Roadmap header */}
      <header className="flex flex-col gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            {sourceReview
              ? "Your research · Source collection"
              : draft ? "Your research · Draft roadmap" : "Your research · Procedure roadmap"}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight sm:text-[28px]">
            {plan.title}
          </h1>
          {!sourceReview ? (
            <div className="mt-3 flex max-w-md items-center gap-3">
              <Progress
                value={progress.percent ?? 0}
                aria-label="Plan progress"
                className="flex-1 [&_[data-slot=progress-track]]:h-2"
              />
              <span className="shrink-0 text-sm font-medium tabular-nums">
                {progress.completed} of {progress.total} steps done
              </span>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Sources are available to review. A reliable step-by-step procedure
              has not been established yet.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={mode} onValueChange={(v) => setMode(v as ViewMode)}>
            <TabsList className="h-11" aria-label="How to show the steps">
              <TabsTrigger value="map" className="px-3">
                <Network /> Graph
              </TabsTrigger>
              <TabsTrigger value="checklist" className="px-3">
                <ListChecks /> Tiles
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-3">
        <Metric
          label={sourceReview ? "Source cards" : "Procedure steps"}
          value={view.steps.length}
        />
        <Metric label={draft ? "Suggested connections" : "Recorded connections"} value={connectionCount} />
        <Metric label="Unique sources" value={sourceCount} />
      </div>

      {result && (
        <details className="rounded-xl border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Read research summary
          </summary>
          <ChatMarkdown
            text={result.parts
              .filter((part) => part.type === "text")
              .map((part) => part.text)
              .join("\n")}
          />
        </details>
      )}
      {researchRun.data?.progress.research && (
        <details className="rounded-xl border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">How this answer was researched</summary>
          <ResearchActivity research={researchRun.data.progress.research} />
        </details>
      )}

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

      {(alerts.length > 0 || (view.steps.length > 1 && !connectionCount)) && (
        <section className="rounded-xl border border-warning/40 bg-warning/5 px-4 py-3">
          <div className="flex items-start gap-2 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
            <div>
              <p className="font-semibold">
                {sourceReview
                  ? "Sources found. Procedure still unverified."
                  : "Some details still need checking."}
              </p>
              <p className="mt-1 text-muted-foreground">
                {draft ? "Your roadmap is ready to explore. Steps and their suggested order still need review."
                  : !connectionCount
                  ? "No order is established between these cards. Arrows appear only when the saved evidence supports a dependency."
                  : "Select a step to inspect its evidence and any remaining requirements."}
              </p>
            </div>
          </div>
          {alerts.length > 0 && (
            <details className="mt-2 pl-6 text-sm">
              <summary className="cursor-pointer text-muted-foreground">
                Research notes ({alerts.length})
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
                {alerts.map((w) => (
                  <li key={w.code + w.nodeIds.join()}>{w.message}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {updateError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm font-medium"
        >
          {updateError}
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section
          aria-label={mode === "map" ? "Steps map" : "Steps checklist"}
          className="flex min-w-0 flex-col gap-2"
        >
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 className="font-semibold">
              {sourceReview ? "Research sources" : "Your step-by-step roadmap"}
            </h2>
            <span className="text-xs text-muted-foreground">
              Select a card to inspect
            </span>
          </div>
          {!sourceReview && (
            <div className="mb-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
              <p className="text-xs font-semibold tracking-wide text-primary uppercase">Start · Your goal</p>
              <p className="mt-1 font-semibold">{plan.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {draft ? "Follow the suggested flow and select any step for details. You can track your progress while checking the procedure."
                  : "Follow the arrows from prerequisites to the actions they unlock. Numbers help you find steps; they do not add requirements. Unconnected steps have no confirmed order."}
              </p>
            </div>
          )}
          {mode === "map" ? (
            <>
              <div className="h-[min(65svh,640px)] min-h-[420px]">
                <RoadmapGraph
                  key={`${plan.id}:${plan.procedureVersionId}`}
                  graph={graph}
                  view={view}
                  selectedStepId={selectedStepId}
                  onSelectStep={selectStep}
                />
              </div>
              {!sourceReview && <Legend draft={draft} />}
              <p className="px-1 text-xs text-muted-foreground">
                Select a step for details. Drag its grip to reposition it, drag empty space to pan, and use + / − to zoom.
              </p>
            </>
          ) : (
            <div>
              <StepChecklist
                view={view}
                selectedStepId={selectedStepId}
                saving={saving}
                onSelectStep={selectStep}
                onUpdate={onUpdate}
                sourceReview={sourceReview}
              />
            </div>
          )}
        </section>

        {/* Details remain in page flow, beside the map or below it on small screens. */}
        <aside
          ref={detailsRef}
          aria-label={sourceReview ? "Source details" : selectedStepId ? "Step details" : "Next actions"}
          className="min-w-0 scroll-mt-28 rounded-2xl border bg-card p-5 shadow-sm"
        >
          {details ?? nextActions}
        </aside>
      </div>

      {(isSample || isResearch) && (
        <p className="text-center text-xs text-muted-foreground">
          {isSample
            ? "Sample data for development — not official guidance. Your progress is saved in this browser."
            : "Researched from the cited sources and not yet reviewed by an official. Always check the official website before you apply."}
        </p>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  )
}

function Legend({ draft = false }: { draft?: boolean }) {
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-xs text-muted-foreground"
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
        <span aria-hidden="true">→</span> {draft ? "Suggested next step" : "Prerequisite to next action"}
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
