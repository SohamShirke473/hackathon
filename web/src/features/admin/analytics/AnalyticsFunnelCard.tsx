import { Filter } from "lucide-react"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"

export function AnalyticsFunnelCard({ stages, labels }: { stages: { key: string; label: string; count: number }[]; labels: Record<string, string> }) {
  const max = stages[0]?.count || 1
  return (
    <AnalyticsCard className="p-4">
      <AnalyticsCardHeader icon={Filter} title="Plan funnel" description="Current progress of this period’s plans, with drop-off at each stage." />
      <div className="mt-4 space-y-2">
        {stages.map((stage, index) => {
          const previous = stages[index - 1]
          const dropOff = previous ? Math.max(0, previous.count - stage.count) : 0
          return (
            <div key={stage.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_2ch_2.75rem] items-center gap-2 text-[11px] sm:grid-cols-[9.5rem_minmax(0,1fr)_3ch_3rem]">
              <span className="min-w-0 leading-snug sm:text-right">{labels[stage.key] ?? stage.label}</span>
              <div className="h-6 overflow-hidden rounded bg-primary/5" aria-hidden="true">
                <div className="h-full rounded bg-gradient-to-r from-primary to-primary/65" style={{ width: `${(stage.count / max) * 100}%`, opacity: 1 - index * .11 }} />
              </div>
              <span className="text-right font-semibold tabular-nums text-primary">{stage.count}</span>
              <span className={`border-l pl-2 text-right tabular-nums ${dropOff ? "text-rose-500" : "text-muted-foreground"}`} title={previous ? `${dropOff} plans have not reached this stage` : "First stage"}>
                {previous?.count ? `↓ ${Math.round(dropOff / previous.count * 100)}%` : "—"}
              </span>
            </div>
          )
        })}
      </div>
    </AnalyticsCard>
  )
}
