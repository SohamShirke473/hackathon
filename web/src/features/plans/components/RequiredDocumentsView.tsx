import { useId } from "react"
import { FileCheck2, FileQuestion } from "lucide-react"
import { Button } from "@/components/ui/button.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import { Label } from "@/components/ui/label.tsx"
import type { Graph, StateOperation } from "@/lib/api/types.ts"
import { cn } from "@/lib/utils.ts"
import { documentGroupsFor, type PlanView } from "../plan-view.ts"
import { ChatMarkdown } from "./ChatMarkdown.tsx"

interface RequiredDocumentsViewProps {
  graph: Graph
  view: PlanView
  saving: boolean
  onUpdate: (operation: StateOperation) => void
  onReviewDocuments: (stepId: string) => void
  onAsk: (question: string) => void
}

export function RequiredDocumentsView({ graph, view, saving, onUpdate, onReviewDocuments, onAsk }: RequiredDocumentsViewProps) {
  const checklistId = useId()
  const steps = view.steps.map(step => ({
    step,
    groups: documentGroupsFor(graph, view, step.id),
    noDocuments: graph.evaluation.warnings.some(w => w.code === "NO_DOCUMENTS_REQUIRED" && w.nodeIds.includes(step.id)),
  }))
  const withDocuments = steps.filter(entry => entry.groups.length > 0)
  const missing = steps.filter(entry => !entry.groups.length && !entry.noDocuments)
  const noneRequired = steps.filter(entry => !entry.groups.length && entry.noDocuments)
  const documentIds = new Set(withDocuments.flatMap(entry => entry.groups.flatMap(group => group.items.map(item => item.id))))
  const prepared = [...documentIds].filter(id => graph.state.declaredRequirementIds.includes(id)).length
  const sourceReview = graph.evaluation.warnings.some(w => w.code === "SOURCE_REVIEW_ONLY")
  const checklistUnknown = missing.length > 0 || sourceReview || steps.length === 0

  return <div className="min-w-0 overflow-hidden rounded-2xl border bg-card">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
      <div>
        <h3 className="flex items-center gap-2 text-base font-semibold"><FileCheck2 className="size-5 text-primary" aria-hidden="true" />Required documents</h3>
        <p className="mt-1 text-sm text-muted-foreground">Tick the documents you already have. Your checklist is saved with this plan.</p>
      </div>
      {documentIds.size > 0 && <span role="status" className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">{prepared} of {documentIds.size} listed documents prepared</span>}
    </div>

    {withDocuments.length > 0 ? <div className="divide-y">
      {withDocuments.map(({ step, groups }) => <section key={step.id} className="space-y-4 p-5" aria-label={`Documents for ${step.title}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-muted-foreground">Step {view.stepNumber.get(step.id)} · {step.title}</h4>
          <Button size="sm" variant="ghost" onClick={() => onReviewDocuments(step.id)}>Details & sources</Button>
        </div>
        {groups.map(({ group, items }) => <fieldset key={group.id} className="space-y-2">
          <legend className="mb-2 text-xs font-semibold text-muted-foreground">
            {group.classification === "recommended" ? "Recommended — not required" : group.classification === "informational" ? "For reference — not required" : "Required"}
            {" · "}{group.mode === "any" ? "Any one of these" : "All listed documents"}
          </legend>
          {items.map(item => {
            const id = `${checklistId}-${step.id}-${group.id}-${item.id}`
            const checked = graph.state.declaredRequirementIds.includes(item.id)
            return <div key={item.id} className={cn("flex items-start gap-3 rounded-xl border p-4", checked && "border-success/40 bg-success/5")}>
              <Checkbox id={id} aria-label={`I have ${item.title}`} checked={checked} disabled={saving}
                className="mt-0.5" onCheckedChange={value => onUpdate({ type: "set_requirement_available", requirementId: item.id, available: value === true })} />
              <div className="min-w-0 flex-1">
                <Label htmlFor={id} className="cursor-pointer text-sm font-semibold leading-snug">{item.title}</Label>
                {item.description && <div className="mt-1 text-sm text-muted-foreground"><ChatMarkdown text={item.description} /></div>}
              </div>
            </div>
          })}
        </fieldset>)}
      </section>)}
      <p className="px-5 py-3 text-xs text-muted-foreground">Ticking a document records that you have it; it does not verify it or complete a roadmap step. For alternatives, only one is needed.</p>
    </div> : <div className="space-y-3 p-6">
      <FileQuestion className="size-8 text-muted-foreground" aria-hidden="true" />
      <h4 className="font-semibold">{checklistUnknown ? "Document checklist not available yet" : "No documents listed for these steps"}</h4>
      <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
        {checklistUnknown
          ? "This plan has no saved document requirements yet. This does not mean no documents are needed. Check the saved sources for a step, or ask the assistant to research the checklist."
          : "The saved sources say no documents are required for the steps below. You can review their supporting sources."}
      </p>
      {checklistUnknown && <Button variant="outline" onClick={() => onAsk("Which documents are required for my plan? Please research the checklist, distinguish required documents from alternatives and recommendations, and cite official sources.")}>Ask about required documents</Button>}
    </div>}

    {missing.length > 0 && !sourceReview && <details className="border-t p-5">
      <summary className="cursor-pointer text-sm font-medium">Document requirements still unknown for {missing.length} {missing.length === 1 ? "step" : "steps"}</summary>
      <p className="mt-2 text-xs text-muted-foreground">Open a step’s Documents panel, then check its saved sources to recover any supported requirements.</p>
      <ul className="mt-3 space-y-2">{missing.map(({ step }) => <li key={step.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 p-3 text-sm">
        <span className="min-w-0">Step {view.stepNumber.get(step.id)} · {step.title}</span>
        <Button size="sm" variant="outline" onClick={() => onReviewDocuments(step.id)}>Check saved sources</Button>
      </li>)}</ul>
    </details>}

    {noneRequired.length > 0 && <details className="border-t p-5">
      <summary className="cursor-pointer text-sm font-medium">Sources say no documents are required for {noneRequired.length} {noneRequired.length === 1 ? "step" : "steps"}</summary>
      <ul className="mt-3 space-y-2">{noneRequired.map(({ step }) => <li key={step.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>Step {view.stepNumber.get(step.id)} · {step.title}</span>
        <Button size="sm" variant="ghost" onClick={() => onReviewDocuments(step.id)}>Review supporting source</Button>
      </li>)}</ul>
    </details>}
  </div>
}
