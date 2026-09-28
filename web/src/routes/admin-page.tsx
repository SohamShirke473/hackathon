import { useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  TrendingDown,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { Badge } from "@/components/ui/badge.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog.tsx"
import { Input } from "@/components/ui/input.tsx"
import { Label } from "@/components/ui/label.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs.tsx"
import { AdminApiError } from "@/lib/api/admin-client.ts"
import type {
  AdminAnalytics,
  AdminAuthority,
  AdminContentSummary,
  AdminSourceRegistryEntry,
} from "@/lib/api/admin-types.ts"
import {
  useAdminAnalytics,
  useAdminContent,
  useAdminRegistry,
  useCreateContent,
  useCreateRegistry,
  useDeleteContent,
  useDeleteRegistry,
  useEditContent,
  useEditRegistry,
  useReviewContent,
} from "@/features/admin/hooks.ts"

const AUTHORITIES: AdminAuthority[] = [
  "official",
  "secondary",
  "community",
  "unclassified",
]

function isForbidden(error: unknown) {
  return error instanceof AdminApiError && error.status === 403
}

export function AdminPage() {
  const { t } = useTranslation()
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          {t("admin.title")}
        </h1>
        <p className="mt-1 text-base text-muted-foreground">
          {t("admin.subtitle")}
        </p>
      </header>
      <Tabs defaultValue="content" className="mt-8">
        <TabsList>
          <TabsTrigger value="content">{t("admin.tabs.content")}</TabsTrigger>
          <TabsTrigger value="registry">{t("admin.tabs.registry")}</TabsTrigger>
          <TabsTrigger value="analytics">
            {t("admin.tabs.analytics")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="content" className="mt-6">
          <ContentTab />
        </TabsContent>
        <TabsContent value="registry" className="mt-6">
          <RegistryTab />
        </TabsContent>
        <TabsContent value="analytics" className="mt-6">
          <AnalyticsTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

type DashboardMetrics = {
  roadmapRatePercent: number
  engagedRatePercent: number
  sourceCoveragePercent: number
  topQuery: { text: string; count: number } | null
  topGap: { key: string; count: number } | null
}

/**
 * Pure so it's easy to unit-test independent of react-query/i18n; percentages are 0-100, rounded.
 * Headline numbers are deliberately framed as "how far people got" (roadmap delivered, engaged,
 * source-backed), not "how many finished absolutely everything" — a 100%-completion bar is not
 * a fair top-line metric for an informational tool people dip in and out of.
 */
function buildDashboardMetrics(data: AdminAnalytics): DashboardMetrics {
  const total = data.totalPlans
  const pct = (numerator: number, denominator: number) =>
    denominator > 0 ? Math.round((numerator / denominator) * 100) : 0
  const stage = (key: string) => data.funnel.find((s) => s.key === key)

  const totalRuns = data.runOutcomes.reduce(
    (sum, outcome) => sum + outcome.count,
    0
  )
  const totalGaps = data.contentGaps.reduce((sum, gap) => sum + gap.count, 0)

  return {
    roadmapRatePercent: pct(stage("roadmap_ready")?.count ?? 0, total),
    engagedRatePercent: pct(stage("engaged")?.count ?? 0, total),
    sourceCoveragePercent: totalRuns > 0 ? 100 - pct(totalGaps, totalRuns) : 100,
    topQuery: data.topQueries[0]
      ? { text: data.topQueries[0].text, count: data.topQueries[0].count }
      : null,
    topGap: data.contentGaps[0]
      ? { key: data.contentGaps[0].key, count: data.contentGaps[0].count }
      : null,
  }
}

function StatTile({
  label,
  value,
  tone = "default",
}: {
  label: string
  value: string
  tone?: "default" | "success" | "warning"
}) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </p>
      <p
        className={`mt-1 text-3xl font-bold tracking-tight ${
          tone === "success"
            ? "text-success"
            : tone === "warning"
              ? "text-destructive"
              : ""
        }`}
      >
        {value}
      </p>
    </div>
  )
}

function Forbidden() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
      <ShieldAlert
        className="size-10 text-muted-foreground"
        aria-hidden="true"
      />
      <h2 className="mt-4 text-xl font-semibold">
        {t("admin.forbiddenTitle")}
      </h2>
      <p className="mt-1 max-w-sm text-muted-foreground">
        {t("admin.forbiddenBody")}
      </p>
    </div>
  )
}

export function AnalyticsTab() {
  const { t } = useTranslation()
  const analytics = useAdminAnalytics()

  if (isForbidden(analytics.error)) return <Forbidden />
  if (analytics.isPending)
    return (
      <div className="grid gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    )
  if (analytics.isError)
    return (
      <div role="alert" className="rounded-xl border bg-card p-6">
        <h2 className="text-lg font-semibold">
          {t("admin.analytics.loadError")}
        </h2>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => analytics.refetch()}
        >
          {t("common.tryAgain")}
        </Button>
      </div>
    )

  const data = analytics.data
  const metrics = buildDashboardMetrics(data)
  const funnelMax = data.funnel[0]?.count || 1
  const intentMax = Math.max(1, ...data.runIntents.map((i) => i.count))
  const queryMax = Math.max(1, ...data.topQueries.map((q) => q.count))
  const outcomeLabels = t("admin.analytics.outcomeLabels", {
    returnObjects: true,
  }) as Record<string, string>
  const intentLabels = t("admin.analytics.intentLabels", {
    returnObjects: true,
  }) as Record<string, string>
  const funnelStageLabels = t("admin.analytics.funnelStages", {
    returnObjects: true,
  }) as Record<string, string>

  const insights: Array<{
    icon: typeof TrendingDown
    label: string
    text: string
  }> = []
  if (data.totalPlans === 0) {
    insights.push({
      icon: Sparkles,
      label: t("admin.analytics.insights.noneLabel"),
      text: t("admin.analytics.insights.none"),
    })
  } else {
    if (metrics.topQuery)
      insights.push({
        icon: Sparkles,
        label: t("admin.analytics.insights.topQueryLabel"),
        text: t("admin.analytics.insights.topQuery", {
          text: metrics.topQuery.text,
          count: metrics.topQuery.count,
        }),
      })
    if (metrics.topGap)
      insights.push({
        icon: AlertTriangle,
        label: t("admin.analytics.insights.topGapLabel"),
        text: t("admin.analytics.insights.topGap", {
          label: outcomeLabels[metrics.topGap.key] ?? metrics.topGap.key,
          count: metrics.topGap.count,
        }),
      })
    else
      insights.push({
        icon: CheckCircle2,
        label: t("admin.analytics.insights.healthyGapsLabel"),
        text: t("admin.analytics.insights.healthyGaps"),
      })
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label={t("admin.analytics.kpis.totalPlans")}
          value={String(data.totalPlans)}
        />
        <StatTile
          label={t("admin.analytics.kpis.roadmapRate")}
          value={`${metrics.roadmapRatePercent}%`}
          tone={metrics.roadmapRatePercent >= 50 ? "success" : "default"}
        />
        <StatTile
          label={t("admin.analytics.kpis.engagedRate")}
          value={`${metrics.engagedRatePercent}%`}
          tone={metrics.engagedRatePercent >= 40 ? "success" : "default"}
        />
        <StatTile
          label={t("admin.analytics.kpis.sourceCoverage")}
          value={`${metrics.sourceCoveragePercent}%`}
          tone={metrics.sourceCoveragePercent >= 70 ? "success" : "default"}
        />
      </div>

      <div className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">
          {t("admin.analytics.insightsTitle")}
        </h2>
        <ul className="mt-4 grid gap-3">
          {insights.map((insight) => (
            <li key={insight.label} className="flex items-start gap-3 text-sm">
              <insight.icon
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <p>
                <span className="font-semibold">{insight.label}:</span>{" "}
                {insight.text}
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">
          {t("admin.analytics.funnelTitle")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("admin.analytics.funnelHint")}
        </p>
        <div className="mt-5 grid gap-3">
          {data.funnel.map((stage, index) => {
            const previous = data.funnel[index - 1]
            const dropOff =
              previous && previous.count > 0 ? previous.count - stage.count : 0
            return (
              <div key={stage.key}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">
                    {funnelStageLabels[stage.key] ?? stage.label}
                  </span>
                  <span className="text-muted-foreground">
                    {stage.count}
                    {index > 0 && dropOff > 0 && (
                      <span className="ml-2 text-xs text-destructive">
                        -{dropOff}
                      </span>
                    )}
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${Math.max(2, (stage.count / funnelMax) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">
            {t("admin.analytics.topQueriesTitle")}
          </h2>
          {data.topQueries.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("admin.analytics.noData")}
            </p>
          ) : (
            <ol className="mt-4 flex min-w-0 flex-col gap-3">
              {data.topQueries.map((query) => (
                <li key={query.text} className="min-w-0">
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <span className="line-clamp-2 min-w-0 flex-1 leading-snug break-words">
                      {query.text}
                    </span>
                    <span className="mt-0.5 shrink-0 text-xs text-muted-foreground">
                      {query.count}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{
                        width: `${Math.max(4, (query.count / queryMax) * 100)}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="min-w-0 rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">
            {t("admin.analytics.topKeywordsTitle")}
          </h2>
          {data.topKeywords.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("admin.analytics.noData")}
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {data.topKeywords.map((keyword) => (
                <Badge key={keyword.text} variant="outline" className="gap-1.5">
                  {keyword.text}
                  <span className="text-muted-foreground">{keyword.count}</span>
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">
          {t("admin.analytics.runIntentsTitle")}
        </h2>
        {data.runIntents.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("admin.analytics.noData")}
          </p>
        ) : (
          <div className="mt-4 grid gap-2.5">
            {data.runIntents.map((intent) => (
              <div key={intent.key}>
                <div className="flex items-center justify-between text-sm">
                  <span>{intentLabels[intent.key] ?? intent.key}</span>
                  <span className="text-muted-foreground">{intent.count}</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-secondary-foreground/60"
                    style={{
                      width: `${Math.max(4, (intent.count / intentMax) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-destructive" />
          <h2 className="text-lg font-semibold">
            {t("admin.analytics.contentGapsTitle")}
          </h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("admin.analytics.contentGapsHint")}
        </p>
        {data.contentGaps.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("admin.analytics.contentGapsEmpty")}
          </p>
        ) : (
          <ul className="mt-4 flex flex-wrap gap-2">
            {data.contentGaps.map((gap) => (
              <li key={gap.key}>
                <Badge variant="destructive" className="gap-1.5">
                  {outcomeLabels[gap.key] ?? gap.key}
                  <span>{gap.count}</span>
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function ContentTab() {
  const { t } = useTranslation()
  const [reviewed, setReviewed] = useState<"all" | "true" | "false">("all")
  const filters = {
    reviewed: reviewed === "all" ? undefined : reviewed === "true",
  }
  const list = useAdminContent(filters)
  const createContent = useCreateContent()
  const editContent = useEditContent()
  const reviewContent = useReviewContent()
  const deleteContent = useDeleteContent()
  const [editing, setEditing] = useState<AdminContentSummary | null>(null)
  const [deleting, setDeleting] = useState<AdminContentSummary | null>(null)

  if (isForbidden(list.error)) return <Forbidden />

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {(["all", "true", "false"] as const).map((value) => (
            <button
              key={value}
              onClick={() => setReviewed(value)}
              className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                reviewed === value
                  ? "bg-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {value === "all"
                ? t("admin.filters.all")
                : value === "true"
                  ? t("admin.filters.reviewed")
                  : t("admin.filters.unreviewed")}
            </button>
          ))}
        </div>
        <ContentFormDialog
          trigger={<Button>{t("admin.newContent")}</Button>}
          submitting={createContent.isPending}
          onSubmit={async (input) => {
            await createContent.mutateAsync(input)
          }}
        />
      </div>

      <div className="mt-4">
        {list.isPending ? (
          <div className="grid gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <div role="alert" className="rounded-xl border bg-card p-6">
            <h2 className="text-lg font-semibold">
              {t("admin.loadErrorContent")}
            </h2>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => list.refetch()}
            >
              {t("common.tryAgain")}
            </Button>
          </div>
        ) : list.data.data.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-muted-foreground">
            {t("admin.emptyContent")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.title")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.tags")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.fetched")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.reviewed")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data.data.map((row) => (
                  <tr key={row.id}>
                    <td className="max-w-xs px-4 py-3">
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium underline-offset-2 hover:underline"
                      >
                        {row.title}
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {row.tags.map((tag) => (
                          <Badge key={tag} variant="outline">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {new Date(row.fetchedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() =>
                          reviewContent.mutate({
                            id: row.id,
                            expectedVersion: row.version,
                            reviewed: !row.reviewedAt,
                          })
                        }
                        disabled={reviewContent.isPending}
                      >
                        <Badge
                          variant={row.reviewedAt ? "default" : "secondary"}
                        >
                          {row.reviewedAt
                            ? t("admin.reviewedBadge")
                            : t("admin.unreviewedBadge")}
                        </Badge>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing(row)}
                        >
                          {t("common.edit")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDeleting(row)}
                        >
                          {t("common.delete")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <ContentFormDialog
          open
          onOpenChange={(open) => !open && setEditing(null)}
          initial={editing}
          submitting={editContent.isPending}
          onSubmit={async (input) => {
            await editContent.mutateAsync({
              id: editing.id,
              input: { ...input, expectedVersion: editing.version },
            })
            setEditing(null)
          }}
        />
      )}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("admin.deleteContentTitle", { title: deleting?.title })}
            </DialogTitle>
            <DialogDescription>{t("admin.deleteBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button
              variant="destructive"
              disabled={deleteContent.isPending}
              onClick={() =>
                deleting &&
                deleteContent.mutate(
                  { id: deleting.id, expectedVersion: deleting.version },
                  { onSuccess: () => setDeleting(null) }
                )
              }
            >
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ContentFormDialog({
  trigger,
  open,
  onOpenChange,
  initial,
  submitting,
  onSubmit,
}: {
  trigger?: React.ReactElement
  open?: boolean
  onOpenChange?: (open: boolean) => void
  initial?: AdminContentSummary
  submitting: boolean
  onSubmit: (input: {
    url: string
    title: string
    content: string
    tags: string[]
    fetchedAt: string
  }) => Promise<void>
}) {
  const { t } = useTranslation()
  const [url, setUrl] = useState(initial?.url ?? "")
  const [title, setTitle] = useState(initial?.title ?? "")
  const [content, setContent] = useState("")
  const [tags, setTags] = useState(initial?.tags.join(", ") ?? "")
  const [fetchedAt, setFetchedAt] = useState(
    initial?.fetchedAt ?? new Date().toISOString()
  )
  const [error, setError] = useState<string | null>(null)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {initial ? t("admin.form.editContent") : t("admin.form.newContent")}
          </DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            try {
              await onSubmit({
                url,
                title,
                content: content || initial?.title || "",
                tags: tags
                  .split(",")
                  .map((tag) => tag.trim())
                  .filter(Boolean),
                fetchedAt,
              })
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : t("admin.form.genericError")
              )
            }
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-url">{t("admin.form.url")}</Label>
            <Input
              id="admin-content-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-title">{t("admin.form.title")}</Label>
            <Input
              id="admin-content-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-body">
              {t("admin.form.content")}
              {initial ? t("admin.form.contentUnchangedHint") : ""}
            </Label>
            <textarea
              id="admin-content-body"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required={!initial}
              rows={5}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-tags">{t("admin.form.tags")}</Label>
            <Input
              id="admin-content-tags"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-fetched">
              {t("admin.form.fetchedAt")}
            </Label>
            <Input
              id="admin-content-fetched"
              type="datetime-local"
              value={fetchedAt.slice(0, 16)}
              onChange={(e) =>
                setFetchedAt(new Date(e.target.value).toISOString())
              }
              required
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit" disabled={submitting}>
              {initial ? t("common.save") : t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RegistryTab() {
  const { t } = useTranslation()
  const [authority, setAuthority] = useState<AdminAuthority | "all">("all")
  const list = useAdminRegistry({
    authority: authority === "all" ? undefined : authority,
  })
  const createRegistry = useCreateRegistry()
  const editRegistry = useEditRegistry()
  const deleteRegistry = useDeleteRegistry()
  const [editing, setEditing] = useState<AdminSourceRegistryEntry | null>(null)
  const [deleting, setDeleting] = useState<AdminSourceRegistryEntry | null>(
    null
  )

  if (isForbidden(list.error)) return <Forbidden />

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={authority}
          onChange={(e) =>
            setAuthority(e.target.value as AdminAuthority | "all")
          }
          className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="all">{t("admin.allAuthorities")}</option>
          {AUTHORITIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <RegistryFormDialog
          trigger={<Button>{t("admin.newSource")}</Button>}
          submitting={createRegistry.isPending}
          onSubmit={async (input) => {
            await createRegistry.mutateAsync(input)
          }}
        />
      </div>

      <div className="mt-4">
        {list.isPending ? (
          <div className="grid gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <div role="alert" className="rounded-xl border bg-card p-6">
            <h2 className="text-lg font-semibold">
              {t("admin.loadErrorRegistry")}
            </h2>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => list.refetch()}
            >
              {t("common.tryAgain")}
            </Button>
          </div>
        ) : list.data.data.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-muted-foreground">
            {t("admin.emptyRegistry")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.slug")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.url")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.authority")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.description")}
                  </th>
                  <th className="px-4 py-2 font-medium">
                    {t("admin.table.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data.data.map((row) => (
                  <tr key={row.slug}>
                    <td className="px-4 py-3 font-mono text-xs">{row.slug}</td>
                    <td className="max-w-xs truncate px-4 py-3">
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:underline"
                      >
                        {row.url}
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{row.authority}</Badge>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">
                      {row.description}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditing(row)}
                        >
                          {t("common.edit")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDeleting(row)}
                        >
                          {t("common.delete")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <RegistryFormDialog
          open
          onOpenChange={(open) => !open && setEditing(null)}
          initial={editing}
          submitting={editRegistry.isPending}
          onSubmit={async (input) => {
            await editRegistry.mutateAsync({
              slug: editing.slug,
              input: { ...input, expectedVersion: editing.version },
            })
            setEditing(null)
          }}
        />
      )}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("admin.deleteSourceTitle", { slug: deleting?.slug })}
            </DialogTitle>
            <DialogDescription>{t("admin.deleteSourceBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button
              variant="destructive"
              disabled={deleteRegistry.isPending}
              onClick={() =>
                deleting &&
                deleteRegistry.mutate(
                  { slug: deleting.slug, expectedVersion: deleting.version },
                  { onSuccess: () => setDeleting(null) }
                )
              }
            >
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function RegistryFormDialog({
  trigger,
  open,
  onOpenChange,
  initial,
  submitting,
  onSubmit,
}: {
  trigger?: React.ReactElement
  open?: boolean
  onOpenChange?: (open: boolean) => void
  initial?: AdminSourceRegistryEntry
  submitting: boolean
  onSubmit: (input: {
    slug: string
    url: string
    authority: AdminAuthority
    description: string
  }) => Promise<void>
}) {
  const { t } = useTranslation()
  const [slug, setSlug] = useState(initial?.slug ?? "")
  const [url, setUrl] = useState(initial?.url ?? "")
  const [authority, setAuthority] = useState<AdminAuthority>(
    initial?.authority ?? "official"
  )
  const [description, setDescription] = useState(initial?.description ?? "")
  const [error, setError] = useState<string | null>(null)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {initial ? t("admin.form.editSource") : t("admin.form.newSource")}
          </DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            try {
              await onSubmit({ slug, url, authority, description })
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : t("admin.form.genericError")
              )
            }
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="admin-registry-slug">{t("admin.form.slug")}</Label>
            <Input
              id="admin-registry-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              disabled={Boolean(initial)}
              pattern="^[a-z0-9]+(-[a-z0-9]+)*$"
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-registry-url">{t("admin.form.url")}</Label>
            <Input
              id="admin-registry-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-registry-authority">
              {t("admin.form.authority")}
            </Label>
            <select
              id="admin-registry-authority"
              value={authority}
              onChange={(e) => setAuthority(e.target.value as AdminAuthority)}
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {AUTHORITIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-registry-description">
              {t("admin.form.description")}
            </Label>
            <textarea
              id="admin-registry-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              required
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("common.cancel")}
            </DialogClose>
            <Button type="submit" disabled={submitting}>
              {initial ? t("common.save") : t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
