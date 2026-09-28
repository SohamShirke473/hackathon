import { CheckCircle2, FileText, Link2, MessageCircle } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { useAdminAnalytics } from "@/features/admin/hooks.ts"
import type { AdminAnalytics } from "@/lib/api/admin-types.ts"
import { AnalyticsCard } from "./AnalyticsCard.tsx"
import { AnalyticsFunnelCard } from "./AnalyticsFunnelCard.tsx"
import { KeywordRankingCard, QueryRankingCard } from "./AnalyticsRankingCard.tsx"
import { ContentGapAlert } from "./ContentGapAlert.tsx"
import { ActivityChartCard } from "./ActivityChartCard.tsx"
import { IntentCard } from "./AnalyticsOperationalCards.tsx"
import { MetricCard } from "./MetricCard.tsx"
import { ResearchQualityCard } from "./ResearchQualityCard.tsx"
import { buildDashboardMetrics } from "./analytics-utils.ts"
import { isForbidden } from "./analytics-utils.ts"

export function AnalyticsTab({ onReviewRegistry }: { onReviewRegistry?: () => void } = {}) {
  const { t } = useTranslation()
  const analytics = useAdminAnalytics()

  if (isForbidden(analytics.error)) return <Forbidden />

  if (analytics.isPending) {
    return (
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>
        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]"><Skeleton className="h-80 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>
        <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-72 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>
      </div>
    )
  }

  if (analytics.isError) {
    return (
      <div role="alert" className="rounded-2xl border bg-card p-6">
        <h2 className="text-lg font-semibold">{t("admin.analytics.loadError")}</h2>
        <Button variant="outline" className="mt-4" onClick={() => analytics.refetch()}>{t("common.tryAgain")}</Button>
      </div>
    )
  }

  const data = analytics.data
  const metrics = buildDashboardMetrics(data)
  const outcomeLabels = t("admin.analytics.outcomeLabels", { returnObjects: true }) as Record<string, string>
  const intentLabels = t("admin.analytics.intentLabels", { returnObjects: true }) as Record<string, string>
  const funnelStageLabels = t("admin.analytics.funnelStages", { returnObjects: true }) as Record<string, string>
  const activity = "activity" in data ? (data as AdminAnalytics & { activity?: { label: string; plans: number; questions: number; roadmap: number }[] }).activity ?? [] : []
  const funnelCounts = data.funnel.map((stage) => stage.count)
  const planSignal = activity.length > 1 ? activity.map((point) => point.plans) : funnelCounts
  const roadmapSignal = activity.length > 1 ? activity.map((point) => point.roadmap) : funnelCounts.slice(0, 4)
  const questionSignal = activity.length > 1 ? activity.map((point) => point.questions) : funnelCounts.slice(0, 5)
  const clarificationGap = data.contentGaps.find((gap) => gap.key === "needs_clarification")?.count ?? 0
  const insufficientEvidenceGap = data.contentGaps.find((gap) => gap.key === "insufficient_evidence")?.count ?? 0

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard icon={FileText} label={t("admin.analytics.kpis.totalPlans")} value={String(data.totalPlans)} supporting="plans started" sparkline={planSignal} />
        <MetricCard icon={CheckCircle2} label={t("admin.analytics.kpis.roadmapRate")} value={`${metrics.roadmapRatePercent}%`} supporting={`${data.funnel.find((s) => s.key === "roadmap_ready")?.count ?? 0} roadmaps built`} sparkline={roadmapSignal} tone="success" />
        <MetricCard icon={MessageCircle} label={t("admin.analytics.kpis.engagedRate")} value={`${metrics.engagedRatePercent}%`} supporting={`${data.funnel.find((s) => s.key === "engaged")?.count ?? 0} engaged plans`} sparkline={questionSignal} tone="info" />
        <MetricCard icon={Link2} label={t("admin.analytics.kpis.sourceCoverage")} value={`${metrics.sourceCoveragePercent}%`} supporting={`${metrics.totalRuns} research outcomes`} sparkline={[metrics.sourceCoveragePercent, metrics.sourceCoveragePercent]} tone="success" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <AnalyticsFunnelCard stages={data.funnel} labels={funnelStageLabels} />
        <ResearchQualityCard metrics={metrics} clarificationGap={clarificationGap} insufficientEvidenceGap={insufficientEvidenceGap} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <QueryRankingCard queries={data.topQueries} />
        <KeywordRankingCard keywords={data.topKeywords} />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        {activity.length >= 2 ? (
          <ActivityChartCard points={activity} />
        ) : (
          <AnalyticsCard className="flex min-h-72 items-center justify-center p-5 text-sm text-muted-foreground">
            {t("admin.analytics.noData")}
          </AnalyticsCard>
        )}
        <IntentCard intents={data.runIntents} labels={intentLabels} />
      </div>

      <ContentGapAlert gaps={data.contentGaps} labels={outcomeLabels} onReviewRegistry={onReviewRegistry} />
    </div>
  )
}

function Forbidden() {
  const { t } = useTranslation()
  return (
    <AnalyticsCard className="flex flex-col items-center border-dashed px-6 py-14 text-center">
      <h2 className="text-xl font-semibold">{t("admin.forbiddenTitle")}</h2>
      <p className="mt-1 max-w-sm text-muted-foreground">{t("admin.forbiddenBody")}</p>
    </AnalyticsCard>
  )
}
