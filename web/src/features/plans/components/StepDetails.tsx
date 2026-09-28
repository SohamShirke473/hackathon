import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { plansApi } from "@/lib/api/client.ts"
import { planKeys } from "../hooks.ts"
import { StepRecovery } from "./StepRecovery.tsx"
import {
  AlertTriangle,
  ArrowRight,
  CircleHelp,
  ExternalLink,
  Undo2,
  X,
} from "lucide-react"

import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"
import { Label } from "@/components/ui/label.tsx"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs.tsx"
import { cn } from "@/lib/utils.ts"
import type { Graph, StateOperation } from "@/lib/api/types.ts"
import { ChatMarkdown } from "./ChatMarkdown.tsx"
import { SourceExcerpt } from "./SourceExcerpt.tsx"
import {
  GROUP_CLASSIFICATION_LABEL,
  SOURCE_TYPE_LABEL,
  documentGroupsFor,
  canCompleteStep,
  formatFee,
  formatTiming,
  questionForStep,
  stepStatus,
  type PlanView,
} from "../plan-view.ts"

interface StepDetailsProps {
  graph: Graph
  view: PlanView
  stepId: string
  saving: boolean
  onSelectStep: (stepId: string) => void
  onAnswerQuestion: (questionId: string) => void
  onUpdate: (operation: StateOperation) => void
  onClose?: () => void
  planId?: string
  revision?: number
  onAsk?: (issue: string) => void
}

/** Details drawer: current step → blocker → next action → documents → sources (design doc §10, §15). */
export function StepDetails({
  graph,
  view,
  stepId,
  saving,
  onSelectStep,
  onAnswerQuestion,
  onUpdate,
  onClose,
  planId,
  revision,
  onAsk,
}: StepDetailsProps) {
  const [tab, setTab] = useState<string>("overview")
  const queryClient = useQueryClient()
  const [checkingDocuments, setCheckingDocuments] = useState(false)
  const [documentMessage, setDocumentMessage] = useState("")
  async function checkDocuments() {
    if (!planId || revision == null) return
    setCheckingDocuments(true); setDocumentMessage("")
    try {
      const result = await plansApi.refreshDocuments(planId, { expectedRevision: revision, stepId })
      queryClient.setQueryData(planKeys.detail(planId), result.plan)
      await queryClient.invalidateQueries({ queryKey: planKeys.list() })
      setDocumentMessage(result.message)
    } catch (e) {
      setDocumentMessage(e instanceof Error ? e.message : "Could not check saved sources. Please try again.")
      await queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) })
    } finally { setCheckingDocuments(false) }
  }
  const sourceReview = graph.evaluation.warnings.some(
    (w) => w.code === "SOURCE_REVIEW_ONLY"
  )
  const step = view.steps.find((s) => s.id === stepId)
  const evaluated = view.evaluated.get(stepId)
  if (!step) return null

  const status = stepStatus(evaluated)
  const StatusIcon = status.icon
  const documentGroups = documentGroupsFor(graph, view, stepId)
  const documentCount = documentGroups.reduce((n, g) => n + g.items.length, 0)
  const noDocuments = graph.evaluation.warnings.find(w => w.code === "NO_DOCUMENTS_REQUIRED" && w.nodeIds.includes(stepId))
  const evidence = [...new Set([...step.evidenceIds, ...documentGroups.flatMap(g => g.items.flatMap(i => i.evidenceIds)), ...(noDocuments?.evidenceIds ?? [])])]
    .map((id) => view.evidenceById.get(id))
    .filter((e) => e !== undefined)
  const completion = view.completion.get(stepId)
  const recorded = view.recordedCompletionIds.has(stepId)
  const missingSteps = (completion?.blockedGroups ?? [])
    .flatMap((g) => g.missingNodeIds)
    .filter(
      (id, i, all) =>
        view.nodeById.get(id)?.kind === "step" && all.indexOf(id) === i
    )
  const question = questionForStep(graph, evaluated)
  const parallelWith = graph.parallelGroups
    .filter((p) => p.stepIds.includes(stepId))
    .flatMap((p) => p.stepIds)
    .filter((id) => id !== stepId)
  const inconsistent =
    recorded && !completion?.completed
  const canComplete = canCompleteStep(step, view)

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-5 [overflow-wrap:anywhere]">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {sourceReview ? "Source" : "Step"} {view.stepNumber.get(stepId)}
          </p>
          <h2 className="mt-1 text-lg leading-snug font-semibold">
            {step.title}
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge className={cn("h-6 gap-1 px-2", status.badge)}>
              <StatusIcon aria-hidden="true" />{" "}
              {sourceReview ? "Source extract" : status.label}
            </Badge>
            {step.conditionId && status.key !== "notNeeded" && (
              <Badge className="h-6 bg-optional/12 px-2 text-optional">
                Only if it applies
              </Badge>
            )}
          </div>
        </div>
        {onClose && (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            onClick={onClose}
            aria-label="Close step details"
          >
            <X />
          </Button>
        )}
      </header>

      {/* Blocker / next action */}
      {inconsistent && (
        <Callout tone="warning" title="Check your progress">
          Your earlier completion is saved, but this step will count as done
          only after its prerequisites and applicability are satisfied.
        </Callout>
      )}
      {!sourceReview && !!completion?.blockedGroups.length && (
        <Callout tone="blocked" title="Complete prerequisites first">
          {completion.blockedGroups.map(group => (
            <p key={group.id} className="mt-1">
              {group.mode === "any" ? "Complete or provide one of: " : "Complete or provide: "}
              {group.missingNodeIds.map(id => view.nodeById.get(id)?.kind === "step"
                ? `Step ${view.stepNumber.get(id)} — ${view.nodeById.get(id)?.title}`
                : view.nodeById.get(id)?.title ?? id).join("; ")}.
            </p>
          ))}
          <div className="mt-3 flex flex-col gap-2">
            {missingSteps.map((id) => (
              <Button
                key={id}
                variant="outline"
                className="h-11 justify-between"
                onClick={() => onSelectStep(id)}
              >
                View prerequisite: Step {view.stepNumber.get(id)}
                <ArrowRight />
              </Button>
            ))}
          </div>
        </Callout>
      )}
      {sourceReview && (
        <Callout tone="muted" title="Read the source">
          This is an extracted page, not a verified procedure step. Read its
          evidence below or open the original. Reviewing it does not certify a
          rule or count as completing an application step.
        </Callout>
      )}
      {!sourceReview && (status.key === "unknown" || (evaluated?.completed && evaluated.trafficLight === "UNKNOWN")) && (
        <Callout
          tone="warning"
          title={question ? "Answer needed" : "Needs verification"}
        >
          <p>
            {question
              ? question.text
              : "The available sources do not fully verify this step or its requirements. Review the cited evidence and unresolved details."}
          </p>
          {question && (
            <Button
              className="mt-3 h-11 w-full"
              onClick={() => onAnswerQuestion(question.id)}
            >
              Answer this question <ArrowRight />
            </Button>
          )}
          {!question && (
            <Button
              variant="outline"
              className="mt-3 w-full"
              onClick={() => setTab("sources")}
            >
              Check supporting sources
            </Button>
          )}
        </Callout>
      )}
      {status.key === "notNeeded" && (
        <Callout tone="muted" title="Not needed">
          Based on your answers, you can skip this step.
        </Callout>
      )}
      {!sourceReview && status.key === "prepare" && (
        <Callout tone="primary" title="Complete prerequisites first">
          <p>
            An earlier step can be started now. Review the prerequisites
            before marking this task complete.
          </p>
          {(evaluated?.preparationActionIds ?? []).map((id) => (
            <Button
              key={id}
              variant="outline"
              className="mt-3 h-auto min-h-11 w-full whitespace-normal"
              onClick={() => onSelectStep(id)}
            >
              View step {view.stepNumber.get(id)}:{" "}
              {view.nodeById.get(id)?.title}
            </Button>
          ))}
        </Callout>
      )}
      {!sourceReview && status.key === "ready" && (
        <Callout tone="primary" title="Ready to do">
          {evaluated?.statusReason.text ?? "You can start this step now."}
        </Callout>
      )}

      {/* Primary action */}
      {!sourceReview && recorded ? (
        <Button
          variant="outline"
          className="h-11 w-full"
          disabled={saving}
          onClick={() =>
            onUpdate({ type: "set_step_completed", stepId, completed: false })
          }
        >
          <Undo2 /> {inconsistent ? "Clear recorded completion" : "Mark as not done"}
        </Button>
      ) : !sourceReview && status.key !== "notNeeded" ? (
        <Button
          className="h-11 w-full text-base"
          disabled={!canComplete || saving}
          onClick={() =>
            onUpdate({ type: "set_step_completed", stepId, completed: true })
          }
        >
          Mark step complete
        </Button>
      ) : null}
      {!sourceReview && status.key !== "done" && status.key !== "notNeeded" && (
        <p className="-mt-3 text-xs text-muted-foreground">
          {canComplete
            ? "Records that you completed this task; it does not verify the official requirements."
            : question
              ? "Answer the outstanding question to check whether this step applies."
              : completion?.blockedGroups.length
                ? "Complete the prerequisites listed above before marking this step complete."
                : "Confirm whether this step applies before recording completion."}
        </p>
      )}
      {!sourceReview && status.key === "done" && (
        <p className="-mt-3 text-xs text-muted-foreground">
          Marked complete by you. Source checks and prerequisite checks are separate.
        </p>
      )}

      {!sourceReview && planId && revision != null && onAsk && <StepRecovery
        planId={planId} revision={revision} stepId={stepId} onAsk={onAsk} onDocuments={() => setTab("documents")} />}
      <Tabs
        value={sourceReview ? "sources" : tab}
        onValueChange={(v) => setTab(v as string)}
      >
        <TabsList className="h-10 w-full">
          {!sourceReview && (
            <TabsTrigger value="overview">Overview</TabsTrigger>
          )}
          {!sourceReview && (
            <TabsTrigger value="documents">
              Documents{documentCount > 0 ? ` (${documentCount})` : ""}
            </TabsTrigger>
          )}
          <TabsTrigger value="sources">Sources</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-4 text-sm">
          <ChatMarkdown text={step.description} />
          <dl className="space-y-3">
            <Fact label="Where">
              {step.office?.name ?? step.department?.name ?? (
                <Unknown>Not available</Unknown>
              )}
            </Fact>
            {step.office?.address && (
              <Fact label="Address">{step.office.address}</Fact>
            )}
            {step.visitDetails?.counter && (
              <Fact label="Counter / desk">{step.visitDetails.counter}</Fact>
            )}
            {step.visitDetails?.askFor && (
              <Fact label="What to ask for">{step.visitDetails.askFor}</Fact>
            )}
            <Fact label="Fee">
              {step.fee.status === "published" ||
              step.fee.amountKind === "variable" ? (
                formatFee(step.fee)
              ) : (
                <Unknown>Not published</Unknown>
              )}
            </Fact>
            <Fact label="How long it takes">
              {(step.timingWindows ?? []).map(formatTiming).filter(Boolean)
                .length > 0 ? (
                (step.timingWindows ?? [])
                  .map(formatTiming)
                  .filter(Boolean)
                  .map((t) => (
                    <span key={t} className="block">
                      {t}
                    </span>
                  ))
              ) : (
                <Unknown>Not published</Unknown>
              )}
            </Fact>
            {parallelWith.length > 0 && (
              <Fact label="Can be done at the same time as">
                {parallelWith.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectStep(id)}
                    className="block text-left font-medium text-primary hover:underline"
                  >
                    Step {view.stepNumber.get(id)}:{" "}
                    {view.nodeById.get(id)?.title}
                  </button>
                ))}
              </Fact>
            )}
          </dl>
          {step.applicationUrl && (
            <a
              href={step.applicationUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border font-medium transition-colors hover:bg-muted"
            >
              Open the official website{" "}
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          )}
        </TabsContent>

        <TabsContent value="documents" className="mt-4 space-y-5 text-sm">
          {documentGroups.length === 0 ? (
            <div className="space-y-3">
              <p className="text-muted-foreground">{noDocuments
                ? "The cited source says no documents are required for this step."
                : "A document checklist has not been extracted for this step yet. This does not mean that no documents are needed."}</p>
              {noDocuments && <Button variant="outline" onClick={() => setTab("sources")}>View supporting source</Button>}
              {!noDocuments && planId && revision != null && <Button variant="outline" disabled={saving || checkingDocuments}
                onClick={() => void checkDocuments()}>{checkingDocuments ? "Checking saved sources…" : "Check saved sources for documents"}</Button>}
              {!noDocuments && onAsk && <Button variant="outline" onClick={() => onAsk("Which documents are required for this step? Please research missing details and cite official sources.")}>Ask about missing documents</Button>}
            </div>
          ) : (
            documentGroups.map(({ group, items }) => (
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
                  const checked = graph.state.declaredRequirementIds.includes(
                    item.id
                  )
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
                        <span className="block font-medium">{item.title}</span>
                        <div className="text-muted-foreground">
                          <ChatMarkdown text={item.description} />
                        </div>
                      </div>
                    </Label>
                  )
                })}
              </fieldset>
            ))
          )}
          {documentMessage && <p role="status" className="text-muted-foreground">{documentMessage}</p>}
          {documentGroups.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Ticking a document only records that you have it. It does not
              verify it.
            </p>
          )}
        </TabsContent>

        <TabsContent value="sources" className="mt-4 space-y-3 text-sm">
          {evidence.length === 0 ? (
            <p className="text-muted-foreground">
              No sources attached to this step.
            </p>
          ) : (
            evidence.map((ev) => {
              const type = SOURCE_TYPE_LABEL[ev.sourceType]
              return (
                <article key={ev.id} className="min-w-0 rounded-lg border bg-card p-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge
                      className={cn(
                        "h-5 tracking-wide uppercase",
                        type.className
                      )}
                    >
                      {type.label}
                    </Badge>
                    <Badge variant="outline" className="h-5">
                      {ev.reviewStatus === "reviewed"
                        ? "Reviewed"
                        : "Not reviewed yet"}
                    </Badge>
                  </div>
                  <h3 className="mt-2 leading-snug font-medium">
                    {ev.sourceTitle}
                  </h3>
                  {ev.section && (
                    <p className="text-xs text-muted-foreground">
                      {ev.section}
                    </p>
                  )}
                  <SourceExcerpt text={ev.excerpt} />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Retrieved{" "}
                      {new Date(ev.fetchedAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <a
                      href={ev.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-8 items-center gap-1 font-medium text-primary hover:underline"
                    >
                      Open source{" "}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              )
            })
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function Fact({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  )
}

function Unknown({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-normal text-muted-foreground italic">{children}</span>
  )
}

const CALLOUT_TONES = {
  blocked: {
    box: "border-destructive/30 bg-destructive/5",
    title: "text-destructive",
    icon: AlertTriangle,
  },
  warning: {
    box: "border-warning/50 bg-warning/10",
    title: "text-warning-foreground",
    icon: CircleHelp,
  },
  primary: {
    box: "border-primary/25 bg-accent",
    title: "text-primary",
    icon: ArrowRight,
  },
  muted: { box: "bg-muted/60", title: "text-muted-foreground", icon: null },
} as const

function Callout({
  tone,
  title,
  children,
}: {
  tone: keyof typeof CALLOUT_TONES
  title: string
  children: React.ReactNode
}) {
  const t = CALLOUT_TONES[tone]
  const Icon = t.icon
  return (
    <section className={cn("rounded-lg border p-3 text-sm", t.box)}>
      <h3
        className={cn(
          "flex items-center gap-1.5 text-xs font-bold tracking-wide uppercase",
          t.title
        )}
      >
        {Icon && <Icon className="size-3.5" aria-hidden="true" />}
        {title}
      </h3>
      <div className="mt-1.5 leading-relaxed">{children}</div>
    </section>
  )
}
