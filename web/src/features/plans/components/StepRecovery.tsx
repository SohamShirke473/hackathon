import { useState } from "react"
import { ChevronDown, MessageCircle, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button.tsx"
import { plansApi } from "@/lib/api/client.ts"
import type { Recovery, RecoveryInput } from "@/lib/api/types.ts"
import { ChatMarkdown } from "./ChatMarkdown.tsx"
import { cn } from "@/lib/utils.ts"

const issues: Array<[RecoveryInput["issue"], string]> = [
  ["missing_document", "I’m missing a document"],
  ["unclear_step", "The instructions are unclear"],
  ["unknown_destination", "I don’t know where to go"],
  ["website_problem", "The website is not working"],
  ["unknown_next_action", "I don’t know what to do next"],
  ["other", "Something else"],
]

export function StepRecovery({
  planId,
  revision,
  stepId,
  onAsk,
  onDocuments,
}: {
  planId: string
  revision: number
  stepId: string
  onAsk: (issue: string) => void
  onDocuments: () => void
}) {
  const [open, setOpen] = useState(false)
  const [issue, setIssue] =
    useState<RecoveryInput["issue"]>("unclear_step")
  const [result, setResult] = useState<Recovery | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function help() {
    setBusy(true)
    setError("")
    setResult(null)

    try {
      setResult(
        await plansApi.getRecovery(planId, {
          expectedRevision: revision,
          stepId,
          issue,
        }),
      )
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not load help. Please try again.",
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className={cn(
        "rounded-xl border bg-card overflow-hidden",
        open ? "border-primary/20" : "border-border",
      )}
      aria-label="Step help"
    >
      {/* Compact trigger */}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
        aria-expanded={open}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MessageCircle className="size-4" aria-hidden="true" />
          </span>

          <div className="min-w-0">
            <p className="text-sm font-semibold">
              Having trouble with this step?
            </p>
            <p className="text-xs text-muted-foreground">
              Get help or ask the assistant
            </p>
          </div>
        </div>

        <span className="flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium">
          {open ? "Close" : "I’m stuck"}
          <ChevronDown
            className={cn(
              "size-3.5 transition-transform",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      {/* Expanded help area */}
      {open && (
        <div className="border-t bg-muted/20 p-4 space-y-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground">
              What are you stuck on?
            </label>

            <select
              className="mt-2 block min-h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
              value={issue}
              disabled={busy}
              onChange={(e) => {
                setIssue(e.target.value as RecoveryInput["issue"])
                setResult(null)
                setError("")
              }}
            >
              {issues.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              disabled={busy}
              onClick={() => void help()}
              className="flex-1"
            >
              {busy ? "Loading guidance…" : "Show guidance"}
            </Button>

            <Button
              variant="outline"
              onClick={() =>
                onAsk(
                  issues.find(([value]) => value === issue)?.[1] ??
                  "I need help with this step.",
                )
              }
              className="flex-1 gap-2"
            >
              <MessageCircle className="size-4" />
              Ask assistant
            </Button>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </p>
          )}

          {result && (
            <div className="space-y-3 rounded-lg border bg-card p-3">
              <div className="space-y-2">
                {result.known.map((text, i) => (
                  <ChatMarkdown key={i} text={text} />
                ))}

                {result.unknown.map((text, i) => (
                  <p
                    key={i}
                    className="text-sm text-muted-foreground"
                  >
                    {text}
                  </p>
                ))}
              </div>

              {result.actions.filter(
                (action) => action.type === "view_source" && action.url,
              ).length > 0 && (
                  <div className="border-t pt-3 space-y-1.5">
                    {result.actions
                      .filter(
                        (action) =>
                          action.type === "view_source" && action.url,
                      )
                      .map((action, i) => (
                        <a
                          key={i}
                          href={action.url!}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                        >
                          {action.label}
                          <ExternalLink className="size-3.5" />
                        </a>
                      ))}
                  </div>
                )}

              {issue === "missing_document" && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={onDocuments}
                >
                  View required documents
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}