import { Activity } from "lucide-react"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"

type ActivityPoint = {
  label: string
  plans: number
  questions: number
  roadmap: number
}

function Line({ points, max, className }: { points: number[]; max: number; className: string }) {
  const width = 560
  const height = 150
  const padX = 8
  const padY = 12
  const innerW = width - padX * 2
  const innerH = height - padY * 2
  const step = points.length > 1 ? innerW / (points.length - 1) : innerW
  const d = points
    .map((value, index) => {
      const x = padX + index * step
      const y = padY + innerH - (value / Math.max(1, max)) * innerH
      return `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(" ")

  return <path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className} />
}

export function ActivityChartCard({ points }: { points: ActivityPoint[] }) {
  if (points.length < 2) return null
  const max = Math.max(1, ...points.flatMap((point) => [point.plans, point.questions, point.roadmap]))

  return (
    <AnalyticsCard className="p-5">
      <AnalyticsCardHeader
        icon={Activity}
        title="User activity"
        description="Plans started, questions asked and roadmap interactions over time."
        action={<span className="rounded-lg border bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground">Recorded activity</span>}
      />
      <div className="mt-4 flex flex-wrap justify-end gap-x-5 gap-y-2 text-[11px] text-muted-foreground">
        <Legend label="Plans started" className="text-primary" />
        <Legend label="Questions asked" className="text-sky-500" />
        <Legend label="Roadmap interactions" className="text-emerald-600" />
      </div>
      <div className="mt-2 overflow-hidden">
        <svg viewBox="0 0 560 180" className="h-48 w-full" role="img" aria-label="User activity over time">
          {[0, 1, 2, 3].map((step) => {
            const y = 12 + ((150 - 24) / 3) * step
            return <line key={step} x1="8" x2="552" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.1" />
          })}
          <Line points={points.map((p) => p.plans)} max={max} className="text-primary" />
          <Line points={points.map((p) => p.questions)} max={max} className="text-sky-500" />
          <Line points={points.map((p) => p.roadmap)} max={max} className="text-emerald-600" />
          {points.map((point, index) => {
            const x = 8 + (index * (560 - 16)) / (points.length - 1)
            return <text key={point.label} x={x} y="174" textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.55">{point.label}</text>
          })}
        </svg>
      </div>
    </AnalyticsCard>
  )
}

function Legend({ label, className }: { label: string; className: string }) {
  return <span className="flex items-center gap-1.5"><span className={`size-2 rounded-full bg-current ${className}`} />{label}</span>
}
