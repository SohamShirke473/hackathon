import type { LucideIcon } from "lucide-react"
import { AnalyticsCard } from "./AnalyticsCard.tsx"

type MetricTone = "primary" | "success" | "info" | "warning"

const toneClasses: Record<MetricTone, string> = {
  primary: "bg-primary/10 text-primary",
  success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  info: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
}

export function MetricCard({
  icon: Icon,
  label,
  value,
  supporting,
  note,
  sparkline = [],
  tone = "primary",
}: {
  icon: LucideIcon
  label: string
  value: string
  supporting: string
  note?: string
  sparkline?: number[]
  tone?: MetricTone
}) {
  return (
    <AnalyticsCard className="p-3.5 sm:p-4">
      <div className="flex items-start gap-3">
        <span className={`flex size-9 items-center justify-center rounded-xl ${toneClasses[tone]}`}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
          </p>
          <div className="mt-1 flex items-end justify-between gap-2">
            <p className="text-2xl font-bold tracking-tight">{value}</p>
            <span className="text-right text-[10px] leading-tight text-muted-foreground">
              {supporting}
            </span>
          </div>
        </div>
        {sparkline.length > 1 && <Sparkline values={sparkline} tone={tone} />}
      </div>
      {note && <p className="mt-3 text-[11px] text-muted-foreground">{note}</p>}
    </AnalyticsCard>
  )
}

function Sparkline({ values, tone }: { values: number[]; tone: MetricTone }) {
  const points = values
  const max = Math.max(...points, 1)
  const min = Math.min(...points)
  const range = Math.max(1, max - min)
  const path = points
    .map((value, index) => {
      const x = (index / (points.length - 1)) * 64
      const y = 24 - ((value - min) / range) * 19
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(" ")

  return (
    <svg
      viewBox="0 0 64 28"
      className={`mt-1 hidden h-8 w-16 shrink-0 sm:block ${toneClasses[tone].split(" ")[1]}`}
      aria-hidden="true"
    >
      <path d="M0 25H64" stroke="currentColor" strokeOpacity="0.15" />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
