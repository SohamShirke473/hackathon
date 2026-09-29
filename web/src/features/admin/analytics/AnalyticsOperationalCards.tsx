import { BarChart3, Zap } from "lucide-react"
import { useTranslation } from "react-i18next"
import { AnalyticsCard, AnalyticsCardHeader, ProgressBar } from "./AnalyticsCard.tsx"
import { maxCount } from "./analytics-utils.ts"

export function IntentCard({ intents, labels }: { intents: { key: string; count: number }[]; labels: Record<string, string> }) {
  const { t } = useTranslation()
  const max = maxCount(intents.map((i) => i.count))
  return (
    <AnalyticsCard className="p-5">
      <AnalyticsCardHeader icon={Zap} title="AI requests" description="Requests submitted in this period, including retries, failed and cancelled attempts." />
      {intents.length === 0 ? <p className="mt-5 text-sm text-muted-foreground">{t("admin.analytics.noData")}</p> : (
        <div className="mt-5 space-y-4">
          {intents.map((intent) => (
            <div key={intent.key}>
              <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                <span className="font-medium">{labels[intent.key] ?? intent.key}</span>
                <span className="text-muted-foreground">{intent.count}</span>
              </div>
              <ProgressBar value={(intent.count / max) * 100} className="bg-slate-500/80 dark:bg-slate-400/70" />
            </div>
          ))}
        </div>
      )}
    </AnalyticsCard>
  )
}

export function OutcomeCard({ outcomes, labels }: { outcomes: { key: string; count: number }[]; labels: Record<string, string> }) {
  return (
    <AnalyticsCard className="p-5">
      <AnalyticsCardHeader icon={BarChart3} title="Outcome snapshot" description="How recorded research runs ended." />
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {outcomes.map((outcome) => (
          <div key={outcome.key} className="flex items-center justify-between rounded-xl border bg-muted/20 px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={`size-2 shrink-0 rounded-full ${outcome.key === "graph_updated" || outcome.key === "answer_only" ? "bg-emerald-500" : outcome.key === "insufficient_evidence" ? "bg-red-500" : "bg-amber-500"}`} />
              <span className="truncate text-xs font-medium">{labels[outcome.key] ?? outcome.key}</span>
            </div>
            <span className="ml-3 text-xs font-semibold">{outcome.count}</span>
          </div>
        ))}
      </div>
    </AnalyticsCard>
  )
}
