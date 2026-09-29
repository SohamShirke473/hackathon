import { BarChart3, FileText } from "lucide-react"
import { useTranslation } from "react-i18next"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"
import { maxCount } from "./analytics-utils.ts"

type Ranking = { text: string; count: number }

function RankingRows({ rows, start = 0, max, expandable = false }: { rows: Ranking[]; start?: number; max: number; expandable?: boolean }) {
  return <ol start={start + 1} className="space-y-1.5">
    {rows.map((row, index) => {
      const cells = <>
        <span className="text-[10px] text-muted-foreground">{start + index + 1}</span>
        <span className="min-w-0 truncate" title={row.text}>{row.text}</span>
        <span className="h-2.5 overflow-hidden rounded bg-primary/5" aria-hidden="true">
          <span className="block h-full rounded bg-gradient-to-r from-primary/80 to-primary/45" style={{ width: `${row.count / max * 100}%` }} />
        </span>
        <span className="text-right tabular-nums text-muted-foreground">{row.count}</span>
      </>
      const rowClass = "grid min-w-0 grid-cols-[1rem_minmax(0,1.1fr)_minmax(0,1fr)_3ch] items-center gap-2 py-0.5 text-[11px] leading-snug"
      return <li key={row.text} className="min-w-0">
        {expandable ? <details>
          <summary className={`${rowClass} cursor-pointer list-none rounded focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden`} aria-label={`Read full request: ${row.text}`}>
            {cells}
          </summary>
          <p className="my-2 ml-6 whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-xs leading-relaxed">{row.text}</p>
        </details> : <div className={rowClass}>{cells}</div>}
      </li>
    })}
  </ol>
}

export function QueryRankingCard({ queries }: { queries: Ranking[] }) {
  const { t } = useTranslation()
  return <AnalyticsCard className="p-4">
    <AnalyticsCardHeader icon={FileText} title="Most common requests" description="Requests by plan count. Select a row to read the full request." />
    <div className="mt-4">
      {queries.length ? <RankingRows rows={queries} max={maxCount(queries.map(q => q.count))} expandable /> : <p className="text-xs text-muted-foreground">{t("admin.analytics.noData")}</p>}
    </div>
  </AnalyticsCard>
}

export function KeywordRankingCard({ keywords }: { keywords: Ranking[] }) {
  const { t } = useTranslation()
  const max = maxCount(keywords.map(k => k.count))
  return <AnalyticsCard className="p-4">
    <AnalyticsCardHeader icon={BarChart3} title="Common keywords" description="Words in requests, counted once per plan; English filler words excluded." />
    <div className="mt-4">
      {keywords.length ? <RankingRows rows={keywords.slice(0, 10)} max={max} /> : <p className="text-xs text-muted-foreground">{t("admin.analytics.noData")}</p>}
      {keywords.length > 10 && <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Show {keywords.length - 10} more keywords</summary>
        <div className="mt-2"><RankingRows rows={keywords.slice(10)} start={10} max={max} /></div>
      </details>}
    </div>
  </AnalyticsCard>
}
