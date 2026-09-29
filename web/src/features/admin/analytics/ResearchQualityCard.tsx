import { Link2 } from "lucide-react"
import type { AdminAnalytics } from "@/lib/api/admin-types.ts"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"

export function ResearchQualityCard({ citations }: { citations: AdminAnalytics["citations"] }) {
  const value = citations.percent
  return <AnalyticsCard className="flex flex-col p-4">
    <AnalyticsCardHeader icon={Link2} title="Citation coverage" description="References attached to completed roadmap and chat responses." />
    <div className="flex flex-1 flex-col items-center justify-center gap-5 py-5 sm:flex-row">
      <div role="img" aria-label={value == null ? "No eligible responses" : `${value}% of eligible responses have a saved citation`}
        className="flex size-32 shrink-0 items-center justify-center rounded-full p-2.5"
        style={{ background: `conic-gradient(var(--success) ${value ?? 0}%, var(--muted) 0)` }}>
        <div className="flex size-full flex-col items-center justify-center rounded-full bg-card">
          <span className="text-3xl font-bold">{value == null ? "—" : `${value}%`}</span>
          <span className="text-xs text-muted-foreground">with citations</span>
        </div>
      </div>
      <div className="min-w-0 max-w-xs space-y-3">
        <div className="grid grid-cols-2 divide-x text-center">
          <div className="px-3"><p className="text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{citations.cited}</p><p className="mt-1 text-[11px] text-muted-foreground">With citations</p></div>
          <div className="px-3"><p className="text-2xl font-semibold tabular-nums">{citations.eligible}</p><p className="mt-1 text-[11px] text-muted-foreground">Completed responses</p></div>
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">{citations.eligible ? "Completed roadmap and chat responses. Intake, failed and cancelled requests are excluded." : "No completed responses in this period."}</p>
      </div>
    </div>
    <p className="rounded-lg bg-muted/40 px-3 py-2 text-[10px] text-muted-foreground">Citations resolve to saved evidence. This measures citation presence, not factual accuracy or official review.</p>
  </AnalyticsCard>
}
