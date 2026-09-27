import { useState } from "react"
import { createRoot } from "react-dom/client"
import { StepDetails } from "../src/features/plans/components/StepDetails.tsx"
import { buildPlanView } from "../src/features/plans/plan-view.ts"
import type { Graph } from "../src/lib/api/types.ts"
import spec from "../../openapi.json"
import "../src/index.css"

if (!["localhost", "127.0.0.1"].includes(location.hostname)) throw new Error("Local QA only")
const samples = {
  formatted: "## Example evidence\n\nRead the **required documents** and [official instructions](https://example.com/instructions).\n\n- First supporting document\n- Second supporting document\n\n| Item | Note |\n| --- | --- |\n| Application | Confirm the applicable category |\n| Receipt | Keep a copy |",
  portal: "![](https://example.com/exit.jpg) You are being directed to an external website outside of BMC Website.\n\n[External Link](https://example.com/social)\n\nThe iView has timed out. It is now displaying expired content from the cache. Click Reload to retrieve updated content.",
  table: "| Document | Issuing office | Condition | Reference | Notes |\n| --- | --- | --- | --- | --- |\n| Example document | Example office | Only when applicable | [A long reference](https://example.com/" + "long-reference-".repeat(30) + ") | Check original |",
}
export function SourceDetailsPreview() {
  const [sample, setSample] = useState<keyof typeof samples>("formatted")
  const graph = structuredClone(spec.components.examples.Graph.value) as Graph
  const step = graph.nodes.find(node => node.kind === "step")!
  step.evidenceIds = [graph.evidence[0].id]
  graph.evidence[0] = { ...graph.evidence[0], sourceTitle: "Example source — synthetic rendering fixture", sourceUrl: "https://example.com/instructions", excerpt: samples[sample] }
  graph.evaluation.warnings.push({ code: "SOURCE_REVIEW_ONLY", message: "Synthetic rendering check", nodeIds: [], evidenceIds: [] })
  return <main className="mx-auto max-w-xl p-4">
    <h1 className="text-lg font-bold">Source detail rendering check</h1>
    <p className="my-3 text-sm">Synthetic content. No API calls. Uses the same detail panel as the main app.</p>
    <div className="mb-4 flex flex-wrap gap-2">{(Object.keys(samples) as Array<keyof typeof samples>).map(key => <button key={key} className="rounded border px-3 py-2" onClick={() => setSample(key)}>{key}</button>)}</div>
    <StepDetails graph={graph} view={buildPlanView(graph)} stepId={step.id} saving={false} onSelectStep={() => {}} onAnswerQuestion={() => {}} onUpdate={() => {}} />
  </main>
}
createRoot(document.getElementById("root")!).render(<SourceDetailsPreview />)
