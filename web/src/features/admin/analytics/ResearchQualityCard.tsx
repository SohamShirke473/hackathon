import { CalendarDays, ChevronDown, ShieldCheck } from "lucide-react"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"
import { percentOf, type DashboardMetrics } from "./analytics-utils.ts"

function DonutMetric({
  value,
  label,
  caption,
  tone = "primary",
}: {
  value: number
  label: string
  caption: string
  tone?: "primary" | "success" | "warning"
}) {
  const toneColors = {
    primary: "hsl(var(--primary))",
    success: "rgb(16 185 129)",
    warning: "rgb(239 68 68)",
  }

  return (
    <div className="min-w-0 flex-1 text-center">
      <div
        className="mx-auto flex size-20 items-center justify-center rounded-full p-1.5"
        style={{
          background: `conic-gradient(${toneColors[tone]} ${Math.min(100, Math.max(0, value))}%, hsl(var(--muted)) 0)`,
        }}
      >
        <div className="flex size-full items-center justify-center rounded-full bg-card">
          <span className="text-lg font-bold">{value}%</span>
        </div>
      </div>
      <p className="mt-2 text-xs font-semibold">{label}</p>
      <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">{caption}</p>
    </div>
  )
}

export function ResearchQualityCard({
  metrics,
  clarificationGap,
  insufficientEvidenceGap,
}: {
  metrics: DashboardMetrics
  clarificationGap: number
  insufficientEvidenceGap: number
}) {
  const evidenceGapPercent = percentOf(metrics.totalGaps, metrics.totalRuns)
  const clarificationPercent = percentOf(clarificationGap, metrics.totalRuns)

  return (
    <AnalyticsCard className="p-5">
      <AnalyticsCardHeader
        icon={ShieldCheck}
        title="Research quality"
        description="Coverage and gaps across recorded research outcomes."
        action={
          <span className="hidden items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground sm:inline-flex">
            <CalendarDays className="size-3" aria-hidden="true" />
            Last 30 days
            <ChevronDown className="size-3" aria-hidden="true" />
          </span>
        }
      />
      <div className="mt-4 flex gap-2 divide-x">
        <DonutMetric value={metrics.sourceCoveragePercent} label="Source-backed" caption="Outcomes without flagged content gaps." tone="success" />
        <DonutMetric value={evidenceGapPercent} label="Evidence gaps" caption={`${insufficientEvidenceGap} insufficient-evidence runs.`} tone="warning" />
        <DonutMetric value={clarificationPercent} label="Clarifications" caption={`${clarificationGap} runs needed more detail.`} />
      </div>
      <div className="mt-5 space-y-2">
        <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-label="Research quality distribution">
          <span className="bg-emerald-500" style={{ width: `${metrics.sourceCoveragePercent}%` }} />
          <span className="bg-red-400" style={{ width: `${evidenceGapPercent}%` }} />
          <span className="bg-primary" style={{ width: `${clarificationPercent}%` }} />
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
          <span><i className="mr-1.5 inline-block size-2 rounded-full bg-emerald-500" />Source-backed</span>
          <span><i className="mr-1.5 inline-block size-2 rounded-full bg-red-400" />Evidence gaps</span>
          <span><i className="mr-1.5 inline-block size-2 rounded-full bg-primary" />Clarifications</span>
        </div>
      </div>
    </AnalyticsCard>
  )
}
