import { Link2 } from "lucide-react"
import type { AdminAnalytics } from "@/lib/api/admin-types.ts"
import { AnalyticsCard, AnalyticsCardHeader } from "./AnalyticsCard.tsx"

export function ResearchQualityCard({ citations }: { citations: AdminAnalytics["citations"] }) {
  const value = citations.percent
  return <AnalyticsCard className="flex flex-col p-5">
    <AnalyticsCardHeader icon={Link2} title="Citation coverage" description="References attached to completed roadmap and chat responses." />
    <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6 sm:flex-row">
      <div role="img" aria-label={value == null ? "No eligible responses" : `${value}% of eligible responses have a saved citation`}
        className="flex size-36 shrink-0 items-center justify-center rounded-full p-3"
        style={{ background: `conic-gradient(var(--success) ${value ?? 0}%, var(--muted) 0)` }}>
        <div className="flex size-full flex-col items-center justify-center rounded-full bg-card">
          <span className="text-3xl font-bold">{value == null ? "—" : `${value}%`}</span>
          <span className="text-xs text-muted-foreground">with citations</span>
        </div>
      </div>
      <div className="max-w-xs space-y-2 text-sm">
        <p className="font-semibold">{citations.eligible ? `${citations.cited} of ${citations.eligible} responses` : "No completed responses in this period"}</p>
        <p className="text-muted-foreground">Includes completed generation, revision and follow-up responses. Intake, failed and cancelled requests are excluded.</p>
        <p className="text-xs text-muted-foreground">A citation must point to saved evidence. This measures citation presence, not factual accuracy.</p>
      </div>
    </div>
  </AnalyticsCard>
}
