import { BarChart3, FileText } from "lucide-react"
import { useTranslation } from "react-i18next"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"
import { maxCount } from "./analytics-utils.ts"

export function QueryRankingCard({ queries }: { queries: { text: string; count: number }[] }) {
  const { t } = useTranslation()
  const max = maxCount(queries.map((q) => q.count))

  return (
    <AnalyticsCard className="min-w-0 p-5">
      <AnalyticsCardHeader icon={FileText} title="Most common requests" description="Original requests from plans created in this period. Expand a row to read it in full." />
      {queries.length === 0 ? <EmptyState text={t("admin.analytics.noData")} /> : (
        <ol className="mt-5 space-y-3">
          {queries.map((query, index) => (
            <li key={query.text} className="min-w-0">
              <div className="flex items-start gap-3">
                <span className="w-4 shrink-0 pt-0.5 text-[11px] font-medium text-muted-foreground">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3 text-xs">
                    <details className="min-w-0 flex-1"><summary className="cursor-pointer truncate leading-snug" title={query.text}>{query.text}</summary><p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{query.text}</p></details>
                    <span className="shrink-0 font-medium text-muted-foreground">{query.count}</span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(4, (query.count / max) * 100)}%` }} />
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </AnalyticsCard>
  )
}

export function KeywordRankingCard({ keywords }: { keywords: { text: string; count: number }[] }) {
  const { t } = useTranslation()
  const max = maxCount(keywords.map((k) => k.count))

  return (
    <AnalyticsCard className="min-w-0 p-5">
      <AnalyticsCardHeader icon={BarChart3} title="Common keywords" description="Words appearing in requests from this period; counted once per plan, with common English filler words removed." />
      {keywords.length === 0 ? <EmptyState text={t("admin.analytics.noData")} /> : (
        <ol className="mt-5 space-y-3">
          {keywords.map((keyword, index) => (
            <li key={keyword.text} className="flex items-center gap-3 text-xs">
              <span className="w-4 shrink-0 text-[11px] font-medium text-muted-foreground">{index + 1}</span>
              <span className="w-24 shrink-0 truncate font-medium sm:w-28">{keyword.text}</span>
              <div className="min-w-0 flex-1">
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(4, (keyword.count / max) * 100)}%` }} />
                </div>
              </div>
              <span className="w-5 text-right text-muted-foreground">{keyword.count}</span>
            </li>
          ))}
        </ol>
      )}
    </AnalyticsCard>
  )
}

function EmptyState({ text }: { text: string }) {
  return <p className="mt-5 text-sm text-muted-foreground">{text}</p>
}
