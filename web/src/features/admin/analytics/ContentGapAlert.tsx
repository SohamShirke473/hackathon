import { Button } from "@/components/ui/button.tsx"

const labels: Record<string, string> = { insufficient_evidence: "Evidence gaps", needs_clarification: "Clarifications", unsupported: "Unsupported requests" }
export function ContentGapAlert({ gaps, statuses, onReviewRegistry }: {
  gaps: { key: string; count: number }[]
  statuses: { key: string; count: number }[]
  onReviewRegistry?: () => void
}) {
  return <details className="rounded-xl border bg-card px-4 py-3 text-xs text-muted-foreground">
    <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-ring">Research details</summary>
    <div className="mt-4 space-y-4">
      <p>Completed research outcomes in this period. These counts are separate from citation coverage.</p>
      <dl className="flex flex-wrap gap-5">
        {Object.entries(labels).map(([key, label]) => <div key={key}><dt>{label}</dt><dd className="mt-1 font-semibold text-foreground">{gaps.find(g => g.key === key)?.count ?? 0}</dd></div>)}
      </dl>
      <div className="border-t pt-3">
        <p className="mb-2">Current status of requests submitted in this period, including intake.</p>
        <dl className="flex flex-wrap gap-5">{["completed", "failed", "cancelled", "queued", "running"].map(key => <div key={key}><dt className="capitalize">{key}</dt><dd className="font-semibold text-foreground">{statuses.find(s => s.key === key)?.count ?? 0}</dd></div>)}</dl>
      </div>
      {onReviewRegistry && <Button size="sm" variant="outline" onClick={onReviewRegistry}>Review source registry</Button>}
    </div>
  </details>
}
