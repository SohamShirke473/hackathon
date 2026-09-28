import type { LucideIcon } from "lucide-react"

export function AnalyticsCard({
  children,
  className = "",
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-2xl border bg-card shadow-sm ${className}`}>
      {children}
    </section>
  )
}

export function AnalyticsCardHeader({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {description && (
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </div>
      {action}
    </div>
  )
}

export function ProgressBar({
  value,
  className = "bg-primary",
}: {
  value: number
  className?: string
}) {
  return (
    <div className="h-3 overflow-hidden rounded-full bg-muted">
      <div
        className={`h-full rounded-full transition-all ${className}`}
        style={{ width: `${Math.max(value > 0 ? 2 : 0, Math.min(100, value))}%` }}
      />
    </div>
  )
}
