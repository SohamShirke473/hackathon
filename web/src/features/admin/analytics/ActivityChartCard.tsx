import { Activity } from "lucide-react"
import type { AdminAnalytics } from "@/lib/api/admin-types.ts"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"

export function ActivityChartCard({ points, earliestRecord }: { points: AdminAnalytics["activity"]; earliestRecord: string | null }) {
  const max = Math.max(1, ...points.flatMap(p => [p.plans, p.questions, p.roadmap]))
  const x = (i: number) => 42 + i / Math.max(1, points.length - 1) * 516
  const y = (value: number) => 166 - value / max * 140
  const series = [
    { key: "plans" as const, label: "Plans started", color: "text-primary" },
    { key: "questions" as const, label: "Questions submitted", color: "text-sky-500" },
    { key: "roadmap" as const, label: "Roadmaps generated/revised", color: "text-emerald-600" },
  ]
  return <AnalyticsCard className="min-w-0 p-4">
    <AnalyticsCardHeader icon={Activity} title="Daily activity" description="Actual submissions and completed roadmap generations, grouped by India date." />
    <div className="mt-3 flex flex-wrap justify-end gap-x-3 gap-y-1 text-[10px]">{series.map(s => <span key={s.key} className="flex items-center gap-1.5"><i className={`size-1.5 rounded-full bg-current ${s.color}`} />{s.label}</span>)}</div>
    <svg viewBox="0 0 600 200" preserveAspectRatio="none" className="mt-2 h-40 w-full" role="img" aria-label="Daily counts of plans started, questions submitted and roadmaps generated or revised. Exact values are available in the daily counts table below.">
      {[0, 0.5, 1].map(fraction => <g key={fraction}>
        <line x1="42" x2="558" y1={y(max * fraction)} y2={y(max * fraction)} stroke="currentColor" opacity=".1" />
        <text x="34" y={y(max * fraction) + 4} textAnchor="end" fontSize="10" fill="currentColor">{Number((max * fraction).toFixed(1))}</text>
      </g>)}
      {series.map(s => <g key={s.key} className={s.color}>
        <path d={points.map((p, i) => `${i ? "L" : "M"} ${x(i)} ${y(p[s.key])}`).join(" ")} stroke="currentColor" fill="none" strokeWidth="2" />
        {points.map((p, i) => <circle key={p.date} cx={x(i)} cy={y(p[s.key])} r={points.length > 30 ? 1.5 : 2.5} fill="currentColor"><title>{p.label}: {p[s.key]} {s.label.toLowerCase()}</title></circle>)}
      </g>)}
      {points.map((p, i) => i === 0 || i === points.length - 1 || (i % Math.ceil(points.length / 5) === 0 && i < points.length - 2)
        ? <text key={p.date} x={x(i)} y="191" fontSize="9" textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fill="currentColor">{p.label}</text> : null)}
    </svg>
    <p className="text-xs text-muted-foreground">{earliestRecord ? `Earliest retained plan: ${new Date(earliestRecord).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}. Zero means no retained activity recorded that day.` : "No saved activity yet."}</p>
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer text-muted-foreground">View daily counts</summary>
      <div className="mt-2 max-h-60 overflow-auto"><table className="w-full text-left"><caption className="sr-only">Daily activity in India time</caption><thead><tr><th className="p-2">Date</th><th>Plans</th><th>Questions</th><th>Roadmaps</th></tr></thead><tbody>{points.map(p => <tr key={p.date} className="border-t"><th className="p-2 font-normal">{p.date}</th><td>{p.plans}</td><td>{p.questions}</td><td>{p.roadmap}</td></tr>)}</tbody></table></div>
    </details>
  </AnalyticsCard>
}
