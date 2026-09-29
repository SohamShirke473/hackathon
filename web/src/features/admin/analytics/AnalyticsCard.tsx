import type { LucideIcon } from "lucide-react"

export function AnalyticsCard({
  children,
  className = "",
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`min-w-0 rounded-xl border border-border/70 bg-card shadow-[0_1px_3px_rgb(0_0_0/0.025)] ${className}`}>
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
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
          {description && (
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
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
