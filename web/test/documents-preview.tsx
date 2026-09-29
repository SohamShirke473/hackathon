import { useState } from "react"
import { createRoot } from "react-dom/client"
import { RequiredDocumentsView } from "../src/features/plans/components/RequiredDocumentsView.tsx"
import { buildPlanView } from "../src/features/plans/plan-view.ts"
import type { Graph, StateOperation } from "../src/lib/api/types.ts"
import spec from "../../openapi.json"
import "../src/index.css"

if (!["localhost", "127.0.0.1"].includes(location.hostname)) throw new Error("Local QA only")
const example = structuredClone(spec.components.examples.Graph.value) as Graph
const sampleStep = example.nodes.find(n => n.kind === "step")!
const sampleDocument = example.nodes.find(n => n.kind === "requirement" && n.requirementKind === "document")!
const fixture: Graph = {
  ...example, edges: [], conditions: [], questions: [],
  nodes: [
    ...["Prepare your application", "Attend your appointment", "Collect the result"].map((title, i) => ({ ...sampleStep, id: `step-${i}`, title, conditionId: null })),
    ...["Completed application form", "Identity document — option A", "Identity document — option B", "Copy for your records"].map((title, i) => ({ ...sampleDocument, id: `doc-${i}`, title, description: "Illustrative checklist item for UI testing, not an official requirement." })),
  ],
  requirementGroups: [
    { id: "form", targetStepId: "step-0", mode: "all", memberNodeIds: ["doc-0"], classification: "required", conditionId: null, evidenceIds: [] },
    { id: "identity", targetStepId: "step-0", mode: "any", memberNodeIds: ["doc-1", "doc-2"], classification: "required", conditionId: null, evidenceIds: [] },
    { id: "copy", targetStepId: "step-1", mode: "all", memberNodeIds: ["doc-3"], classification: "recommended", conditionId: null, evidenceIds: [] },
  ],
  state: { ...example.state, declaredRequirementIds: [], completedStepIds: [] },
  evaluation: { ...example.evaluation, steps: [], warnings: [] },
}

export function DocumentsPreview() {
  const [mode, setMode] = useState("populated")
  const [checked, setChecked] = useState<string[]>([])
  const [notice, setNotice] = useState("")
  const graph: Graph = { ...fixture, state: { ...fixture.state, declaredRequirementIds: checked },
    requirementGroups: mode === "populated" ? fixture.requirementGroups : [],
    evaluation: { ...fixture.evaluation, warnings: mode === "none" ? [{ code: "NO_DOCUMENTS_REQUIRED", message: "Synthetic citation", nodeIds: ["step-0", "step-1", "step-2"], evidenceIds: [] }] : [] },
  }
  const update = (operation: StateOperation) => {
    if (operation.type !== "set_requirement_available") throw new Error("Document checkbox must not complete a step")
    setChecked(current => operation.available ? [...new Set([...current, operation.requirementId])] : current.filter(id => id !== operation.requirementId))
  }
  return <main className="mx-auto max-w-4xl space-y-4 p-4">
    <h1 className="font-bold">Document checklist — synthetic preview, no API calls</h1>
    <div className="flex flex-wrap gap-2">{["populated", "missing", "none"].map(value => <button key={value} className="rounded border px-3 py-2" onClick={() => setMode(value)}>{value}</button>)}</div>
    <RequiredDocumentsView graph={graph} view={buildPlanView(graph)} saving={false} onUpdate={update} onReviewDocuments={id => setNotice(`Open Documents panel for ${id}`)} onAsk={setNotice} />
    <p role="status">{notice}</p>
  </main>
}
createRoot(document.getElementById("root")!).render(<DocumentsPreview />)
