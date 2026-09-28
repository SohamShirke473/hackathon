import { useState } from "react"
import { Button } from "@/components/ui/button.tsx"
import { plansApi } from "@/lib/api/client.ts"
import type { Recovery, RecoveryInput } from "@/lib/api/types.ts"
import { ChatMarkdown } from "./ChatMarkdown.tsx"

const issues: Array<[RecoveryInput["issue"], string]> = [
  ["missing_document", "I am missing a document"],
  ["unclear_step", "The instructions are unclear"],
  ["unknown_destination", "I do not know where to go"],
  ["website_problem", "The website is not working"],
  ["unknown_next_action", "I do not know what to do next"],
  ["other", "Something else"],
]

export function StepRecovery({ planId, revision, stepId, onAsk, onDocuments }: {
  planId: string; revision: number; stepId: string; onAsk: (issue: string) => void; onDocuments: () => void
}) {
  const [open, setOpen] = useState(false)
  const [issue, setIssue] = useState<RecoveryInput["issue"]>("unclear_step")
  const [result, setResult] = useState<Recovery | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function help() {
    setBusy(true); setError(""); setResult(null)
    try { setResult(await plansApi.getRecovery(planId, { expectedRevision: revision, stepId, issue })) }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load help. Please try again.") }
    finally { setBusy(false) }
  }
  return <section className="space-y-3 rounded-xl border border-primary/20 bg-accent/40 p-3 text-sm" aria-label="Step help">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-medium">Having trouble with this step?</p>
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>I’m stuck</Button>
    </div>
    {open && <>
      <label className="block space-y-1">What are you stuck on?
        <select className="mt-1 block min-h-11 w-full rounded-md border bg-background px-2" value={issue}
          disabled={busy} onChange={e => { setIssue(e.target.value as RecoveryInput["issue"]); setResult(null) }}>
          {issues.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <Button variant="outline" disabled={busy} onClick={() => void help()}>{busy ? "Loading guidance…" : "Show guidance"}</Button>
      {error && <p role="alert">{error}</p>}
      {result && <div className="space-y-2" aria-live="polite">
        {result.known.map((text, i) => <ChatMarkdown key={i} text={text} />)}
        {result.unknown.map((text, i) => <p key={i} className="text-muted-foreground">{text}</p>)}
        {result.actions.filter(a => a.type === "view_source" && a.url).map((a, i) =>
          <a key={i} className="block text-primary underline" href={a.url!} target="_blank" rel="noreferrer">{a.label}</a>)}
      </div>}
      <div className="flex flex-wrap gap-2">
        {issue === "missing_document" && <Button variant="outline" onClick={onDocuments}>View documents</Button>}
        <Button onClick={() => onAsk(issues.find(([value]) => value === issue)![1])}>Ask the assistant about this step</Button>
      </div>
    </>}
  </section>
}
