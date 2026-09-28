import { AlertTriangle } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import { ArrowRight } from "lucide-react"

export function ContentGapAlert({ gaps, labels, onReviewRegistry }: { gaps: { key: string; count: number }[]; labels: Record<string, string>; onReviewRegistry?: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="rounded-2xl border border-destructive/25 bg-destructive/[0.04] p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <AlertTriangle className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{t("admin.analytics.contentGapsTitle")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t("admin.analytics.contentGapsHint")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {gaps.length === 0 ? (
            <span className="text-xs text-muted-foreground">{t("admin.analytics.contentGapsEmpty")}</span>
          ) : gaps.map((gap) => (
            <Badge key={gap.key} variant="destructive" className="gap-1.5">
              {labels[gap.key] ?? gap.key}<span>{gap.count}</span>
            </Badge>
          ))}
          {gaps.length > 0 && onReviewRegistry && (
            <Button size="sm" onClick={onReviewRegistry} className="gap-1">
              Review source registry <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
