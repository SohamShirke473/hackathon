import { useId } from "react"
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
    <AnalyticsCard className="relative flex min-h-28 items-start gap-3 overflow-hidden p-4">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl border border-current/10 ${toneClasses[tone]}`}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase leading-snug tracking-wide text-muted-foreground">
            {label}
          </p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[30px] font-bold leading-tight tracking-tight tabular-nums">{value}</p>
              <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{supporting}</p>
            </div>
            {sparkline.length > 1 && <Sparkline values={sparkline} tone={tone} />}
          </div>
          {note && <p className="mt-1.5 text-[10px] leading-snug text-muted-foreground">{note}</p>}
        </div>
    </AnalyticsCard>
  )
}

function Sparkline({ values, tone }: { values: number[]; tone: MetricTone }) {
  const gradientId = useId()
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
      className={`h-9 w-16 shrink-0 ${toneClasses[tone].split(" ")[1]}`}
      aria-hidden="true"
    >
      <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".2" /><stop offset="100%" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
      <path d={`${path} L64 28 L0 28 Z`} fill={`url(#${gradientId})`} />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
