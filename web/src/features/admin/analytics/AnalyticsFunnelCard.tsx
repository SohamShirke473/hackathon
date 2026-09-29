import { Filter } from "lucide-react"
import { AnalyticsCard, AnalyticsCardHeader, ProgressBar } from "./AnalyticsCard.tsx"

export function AnalyticsFunnelCard({ stages, labels }: { stages: { key: string; label: string; count: number }[]; labels: Record<string, string> }) {
  const max = stages[0]?.count || 1
  return (
    <AnalyticsCard className="p-5">
      <AnalyticsCardHeader icon={Filter} title="Plan funnel" description="Current progress of plans created in this period. Each stage is a subset of the previous one." />
      <div className="mt-6 space-y-4">
        {stages.map((stage, index) => {
          const previous = stages[index - 1]
          const dropOff = previous ? Math.max(0, previous.count - stage.count) : 0
          return (
            <div key={stage.key}>
              <div className="mb-1.5 flex items-center justify-between gap-4 text-xs">
                <span className="min-w-0 font-medium">{labels[stage.key] ?? stage.label}</span>
                <span className="shrink-0 text-muted-foreground">
                  {stage.count}
                  {index > 0 && dropOff > 0 && <span className="ml-2 text-[10px]" title={`${dropOff} plans have not reached this stage`}>−{dropOff} ({Math.round(dropOff / previous.count * 100)}%)</span>}
                </span>
              </div>
              <ProgressBar value={(stage.count / max) * 100} className={index === 0 ? "bg-primary" : "bg-primary/75"} />
            </div>
          )
        })}
      </div>
    </AnalyticsCard>
  )
}
