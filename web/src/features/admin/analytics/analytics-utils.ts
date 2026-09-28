import type { AdminAnalytics } from "@/lib/api/admin-types.ts"

export type DashboardMetrics = {
  roadmapRatePercent: number
  engagedRatePercent: number
  sourceCoveragePercent: number
  totalRuns: number
  totalGaps: number
  topQuery: { text: string; count: number } | null
  topGap: { key: string; count: number } | null
}

export function buildDashboardMetrics(data: AdminAnalytics): DashboardMetrics {
  const total = data.totalPlans
  const pct = (numerator: number, denominator: number) =>
    denominator > 0 ? Math.round((numerator / denominator) * 100) : 0
  const stage = (key: string) => data.funnel.find((s) => s.key === key)
  const totalRuns = data.runOutcomes.reduce((sum, outcome) => sum + outcome.count, 0)
  const totalGaps = data.contentGaps.reduce((sum, gap) => sum + gap.count, 0)

  return {
    roadmapRatePercent: pct(stage("roadmap_ready")?.count ?? 0, total),
    engagedRatePercent: pct(stage("engaged")?.count ?? 0, total),
    sourceCoveragePercent:
      totalRuns > 0 ? Math.max(0, 100 - pct(totalGaps, totalRuns)) : 100,
    totalRuns,
    totalGaps,
    topQuery: data.topQueries[0]
      ? { text: data.topQueries[0].text, count: data.topQueries[0].count }
      : null,
    topGap: data.contentGaps[0]
      ? { key: data.contentGaps[0].key, count: data.contentGaps[0].count }
      : null,
  }
}

export const percentOf = (value: number, total: number) =>
  total > 0 ? Math.round((value / total) * 100) : 0

export const maxCount = (values: number[]) => Math.max(1, ...values)

import { AdminApiError } from "@/lib/api/admin-client.ts"

export function isForbidden(error: unknown) {
  return error instanceof AdminApiError && error.status === 403
}
