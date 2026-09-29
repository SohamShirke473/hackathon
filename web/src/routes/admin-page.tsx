import { useState } from "react"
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
  AdminAuthority,
  AdminContentSummary,
  AdminSourceRegistryEntry,
} from "@/lib/api/admin-types.ts"
import {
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
import { AnalyticsTab } from "@/features/admin/analytics/AnalyticsTab.tsx"

export { AnalyticsTab } from "@/features/admin/analytics/AnalyticsTab.tsx"

const AUTHORITIES: AdminAuthority[] = [
  "official",
  "secondary",
  "community",
  "unclassified",
]

function isForbidden(error: unknown) {
  return error instanceof AdminApiError && error.status === 403
}

function Forbidden() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
      <h2 className="text-xl font-semibold">{t("admin.forbiddenTitle")}</h2>
      <p className="mt-1 max-w-sm text-muted-foreground">
        {t("admin.forbiddenBody")}
      </p>
    </div>
  )
}

export function AdminPage() {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState("content")
  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          {t("admin.title")}
        </h1>
        <p className="mt-1 text-base text-muted-foreground">
          {t("admin.subtitle")}
        </p>
      </header>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-8">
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
          <AnalyticsTab onReviewRegistry={() => setActiveTab("registry")} />
        </TabsContent>
      </Tabs>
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
              className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${reviewed === value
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
