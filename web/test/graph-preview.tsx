import { useState } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { PlanWorkspace } from "../src/features/plans/components/PlanWorkspace.tsx"
import { ThemeProvider } from "../src/components/theme-provider.tsx"
import { mockPlansApi } from "../src/lib/api/mock/mock-api.ts"
import { evaluateGraph } from "../src/lib/api/mock/evaluate.ts"
import { env } from "../src/env.ts"
import type { Graph, StateOperation } from "../src/lib/api/types.ts"
import "../src/index.css"
if (
  !env.VITE_USE_MOCK_API ||
  !["localhost", "127.0.0.1"].includes(location.hostname)
)
  throw new Error("Loopback synthetic QA only")
const base = await mockPlansApi.getPlan("a1b2c3d4-0000-4000-8000-000000000001")
const collection = structuredClone(base.graphJson)
collection.nodes = collection.nodes
  .filter((n) => n.kind === "step")
  .slice(0, 5)
  .map((n) => ({
    ...n,
    actionable: false,
    title: `Review source: ${n.title}`,
    conditionId: null,
  }))
collection.edges = []
collection.requirementGroups = []
collection.conditions = []
collection.questions = []
collection.state.completedStepIds = []
collection.evaluation = {
  ...collection.evaluation,
  nextActionIds: [],
  unresolvedQuestionIds: [],
  warnings: [
    {
      code: "SOURCE_REVIEW_ONLY",
      message:
        "Synthetic source collection: no verified procedure or dependencies.",
      nodeIds: [],
      evidenceIds: [],
    },
  ],
  progress: { total: 5, completed: 0, percent: 0, provisional: true },
  steps: collection.evaluation.steps
    .filter((s) => collection.nodes.some((n) => n.id === s.stepId))
    .map((s) => ({
      ...s,
      completed: false,
      trafficLight: "UNKNOWN",
      readiness: "needs_information",
      applicability: "applicable",
      unresolvedConditionIds: [],
      unmetGroups: [],
    })),
}
export function GraphPreview() {
  const [sourceMode, setSourceMode] = useState(false)
  const [graph, setGraph] = useState<Graph>(base.graphJson)
  const update = (operation: StateOperation) => {
    if (operation.type !== "set_step_completed") return
    const next = structuredClone(graph)
    next.state.completedStepIds = operation.completed
      ? [...new Set([...next.state.completedStepIds, operation.stepId])]
      : next.state.completedStepIds.filter((id) => id !== operation.stepId)
    next.evaluation = evaluateGraph(next, next.state)
    setGraph(next)
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b bg-muted p-3 text-sm">
        <strong>Synthetic interaction QA — not civic advice</strong>
        <button
          className="rounded border bg-card px-3 py-2"
          onClick={() => setSourceMode(false)}
        >
          Connected procedure
        </button>
        <button
          className="rounded border bg-card px-3 py-2"
          onClick={() => setSourceMode(true)}
        >
          Source collection
        </button>
      </div>
      <PlanWorkspace
        key={String(sourceMode)}
        plan={{
          ...base,
          title: sourceMode
            ? "Review the sources gathered so far"
            : "Your building approval roadmap",
          graphJson: sourceMode ? collection : graph,
        }}
        saving={false}
        updateError={null}
        onUpdate={update}
        onEditAnswers={() => {}}
      />
    </>
  )
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <ThemeProvider>
      <GraphPreview />
    </ThemeProvider>
  </QueryClientProvider>
)
