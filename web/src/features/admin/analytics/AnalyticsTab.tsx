import { useState } from "react"
import { CheckCircle2, FileText, Link2, MessageCircle } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button.tsx"
import { useAdminAnalytics } from "@/features/admin/hooks.ts"
import { AnalyticsCard } from "./AnalyticsCard.tsx"
import { AnalyticsFunnelCard } from "./AnalyticsFunnelCard.tsx"
import { KeywordRankingCard, QueryRankingCard } from "./AnalyticsRankingCard.tsx"
import { ContentGapAlert } from "./ContentGapAlert.tsx"
import { ActivityChartCard } from "./ActivityChartCard.tsx"
import { IntentCard } from "./AnalyticsOperationalCards.tsx"
import { MetricCard } from "./MetricCard.tsx"
import { ResearchQualityCard } from "./ResearchQualityCard.tsx"
import { isForbidden } from "./analytics-utils.ts"

const intentLabels = { generate: "Generate a roadmap", intake: "Prepare intake questions", ask: "Ask a follow-up question", revise: "Revise a roadmap", simplify: "Explain a step" }
const percent = (n: number, total: number) => total ? `${Math.round(n / total * 100)}%` : "—"
export function AnalyticsTab({ onReviewRegistry }: { onReviewRegistry?: () => void } = {}) {
  const { t } = useTranslation()
  const [days, setDays] = useState(30)
  const analytics = useAdminAnalytics(days)
  if (isForbidden(analytics.error)) return <AnalyticsCard className="p-8"><h2 className="font-semibold">{t("admin.forbiddenTitle")}</h2><p>{t("admin.forbiddenBody")}</p></AnalyticsCard>
  const data = analytics.data
  const stage = (key: string) => data?.funnel.find(s => s.key === key)?.count ?? 0
  const change = data && data.previous.plans > 0 ? Math.round((data.totalPlans - data.previous.plans) / data.previous.plans * 100) : null
  const planComparison = change == null ? "No previous-period plans to compare" : `${change >= 0 ? "+" : ""}${change}% vs previous ${days} days`

  return <div className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Usage overview</h2><p className="text-xs text-muted-foreground">Saved plans and activity, including team testing. Deleted plans are excluded.</p></div>
      <label className="flex items-center gap-2 text-sm">Period
        <select aria-label="Analytics period" className="rounded-lg border bg-card px-3 py-2" value={days} onChange={e => setDays(Number(e.target.value))}>
          {[7, 14, 30, 90].map(value => <option key={value} value={value}>Last {value} days</option>)}
        </select>
      </label>
    </div>
    {analytics.isPending ? <p role="status" className="rounded-xl border p-10 text-center text-muted-foreground">Loading saved activity…</p>
    : analytics.isError ? <div role="alert" className="rounded-xl border p-6"><p>{t("admin.analytics.loadError")}</p><Button className="mt-3" variant="outline" onClick={() => void analytics.refetch()}>{t("common.tryAgain")}</Button></div>
    : data && <>
      <p className="text-xs text-muted-foreground">Dates use India time. Today is partial. Plan cards and the funnel show current progress for plans created in this period.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={FileText} label="Plans started" value={String(data.totalPlans)} supporting="created in this period" sparkline={data.activity.map(p => p.plans)} note={planComparison} />
        <MetricCard icon={CheckCircle2} label="Roadmaps generated" value={percent(stage("roadmap_ready"), data.totalPlans)} supporting={`${stage("roadmap_ready")} of ${data.totalPlans} plans`} note="Current progress of this plan cohort" tone="success" />
        <MetricCard icon={MessageCircle} label="Engaged plans" value={percent(stage("engaged"), data.totalPlans)} supporting={`${stage("engaged")} of ${data.totalPlans} plans`} note="Completed a chat or checked off a step" tone="info" />
        <MetricCard icon={Link2} label="Answers with citations" value={data.citations.percent == null ? "—" : `${data.citations.percent}%`} supporting={`${data.citations.cited} of ${data.citations.eligible} responses`} note={data.citations.percent != null && data.previous.citationPercent != null ? `${data.citations.percent - data.previous.citationPercent >= 0 ? "+" : ""}${data.citations.percent - data.previous.citationPercent} percentage points vs previous period` : "No previous-period answers to compare"} tone="success" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <AnalyticsFunnelCard stages={data.funnel} labels={{}} />
        <ResearchQualityCard citations={data.citations} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <QueryRankingCard queries={data.topQueries} />
        <KeywordRankingCard keywords={data.topKeywords} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <ActivityChartCard points={data.activity} earliestRecord={data.period.earliestRecord} />
        <IntentCard intents={data.runIntents} labels={intentLabels} />
      </div>
      <ContentGapAlert gaps={data.contentGaps} statuses={data.runStatuses} onReviewRegistry={onReviewRegistry} />
      <p className="text-xs text-muted-foreground">Updated {new Date(data.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST. Research outcomes use their completion date; requests use their submission date.</p>
    </>}
  </div>
}
