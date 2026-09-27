import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx";
import { AdminApiError } from "@/lib/api/admin-client.ts";
import type {
  AdminAuthority,
  AdminContentSummary,
  AdminSourceRegistryEntry,
} from "@/lib/api/admin-types.ts";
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
} from "@/features/admin/hooks.ts";

const AUTHORITIES: AdminAuthority[] = ["official", "secondary", "community", "unclassified"];

function isForbidden(error: unknown) {
  return error instanceof AdminApiError && error.status === 403;
}

export function AdminPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Admin</h1>
        <p className="mt-1 text-base text-muted-foreground">
          Curate scraped content and the civic source registry used by research runs.
        </p>
      </header>
      <Tabs defaultValue="content" className="mt-8">
        <TabsList>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="registry">Source registry</TabsTrigger>
        </TabsList>
        <TabsContent value="content" className="mt-6">
          <ContentTab />
        </TabsContent>
        <TabsContent value="registry" className="mt-6">
          <RegistryTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Forbidden() {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
      <ShieldAlert className="size-10 text-muted-foreground" aria-hidden="true" />
      <h2 className="mt-4 text-xl font-semibold">You don't have access to the admin panel</h2>
      <p className="mt-1 max-w-sm text-muted-foreground">
        This account isn't on the admin allowlist. Ask an engineer to add it if you need access.
      </p>
    </div>
  );
}

function ContentTab() {
  const [reviewed, setReviewed] = useState<"all" | "true" | "false">("all");
  const filters = { reviewed: reviewed === "all" ? undefined : reviewed === "true" };
  const list = useAdminContent(filters);
  const createContent = useCreateContent();
  const editContent = useEditContent();
  const reviewContent = useReviewContent();
  const deleteContent = useDeleteContent();
  const [editing, setEditing] = useState<AdminContentSummary | null>(null);
  const [deleting, setDeleting] = useState<AdminContentSummary | null>(null);

  if (isForbidden(list.error)) return <Forbidden />;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {(["all", "true", "false"] as const).map((value) => (
            <button
              key={value}
              onClick={() => setReviewed(value)}
              className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                reviewed === value ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {value === "all" ? "All" : value === "true" ? "Reviewed" : "Unreviewed"}
            </button>
          ))}
        </div>
        <ContentFormDialog
          trigger={<Button>New content</Button>}
          submitting={createContent.isPending}
          onSubmit={async (input) => {
            await createContent.mutateAsync(input);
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
            <h2 className="text-lg font-semibold">We couldn't load content.</h2>
            <Button variant="outline" className="mt-4" onClick={() => list.refetch()}>
              Try again
            </Button>
          </div>
        ) : list.data.data.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-muted-foreground">
            No content rows yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Title</th>
                  <th className="px-4 py-2 font-medium">Tags</th>
                  <th className="px-4 py-2 font-medium">Fetched</th>
                  <th className="px-4 py-2 font-medium">Reviewed</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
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
                        <Badge variant={row.reviewedAt ? "default" : "secondary"}>
                          {row.reviewedAt ? "Reviewed" : "Unreviewed"}
                        </Badge>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => setEditing(row)}>
                          Edit
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setDeleting(row)}>
                          Delete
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
            await editContent.mutateAsync({ id: editing.id, input: { ...input, expectedVersion: editing.version } });
            setEditing(null);
          }}
        />
      )}

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete "{deleting?.title}"?</DialogTitle>
            <DialogDescription>This can't be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              disabled={deleteContent.isPending}
              onClick={() =>
                deleting &&
                deleteContent.mutate(
                  { id: deleting.id, expectedVersion: deleting.version },
                  { onSuccess: () => setDeleting(null) },
                )
              }
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ContentFormDialog({
  trigger,
  open,
  onOpenChange,
  initial,
  submitting,
  onSubmit,
}: {
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initial?: AdminContentSummary;
  submitting: boolean;
  onSubmit: (input: { url: string; title: string; content: string; tags: string[]; fetchedAt: string }) => Promise<void>;
}) {
  const [url, setUrl] = useState(initial?.url ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState(initial?.tags.join(", ") ?? "");
  const [fetchedAt, setFetchedAt] = useState(initial?.fetchedAt ?? new Date().toISOString());
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit content" : "New content"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await onSubmit({
                url,
                title,
                content: content || initial?.title || "",
                tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
                fetchedAt,
              });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Something went wrong");
            }
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-url">URL</Label>
            <Input id="admin-content-url" value={url} onChange={(e) => setUrl(e.target.value)} required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-title">Title</Label>
            <Input id="admin-content-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-body">Content{initial ? " (leave blank to keep unchanged)" : ""}</Label>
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
            <Label htmlFor="admin-content-tags">Tags (comma-separated)</Label>
            <Input id="admin-content-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-content-fetched">Fetched at</Label>
            <Input
              id="admin-content-fetched"
              type="datetime-local"
              value={fetchedAt.slice(0, 16)}
              onChange={(e) => setFetchedAt(new Date(e.target.value).toISOString())}
              required
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={submitting}>
              {initial ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RegistryTab() {
  const [authority, setAuthority] = useState<AdminAuthority | "all">("all");
  const list = useAdminRegistry({ authority: authority === "all" ? undefined : authority });
  const createRegistry = useCreateRegistry();
  const editRegistry = useEditRegistry();
  const deleteRegistry = useDeleteRegistry();
  const [editing, setEditing] = useState<AdminSourceRegistryEntry | null>(null);
  const [deleting, setDeleting] = useState<AdminSourceRegistryEntry | null>(null);

  if (isForbidden(list.error)) return <Forbidden />;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={authority}
          onChange={(e) => setAuthority(e.target.value as AdminAuthority | "all")}
          className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="all">All authorities</option>
          {AUTHORITIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <RegistryFormDialog
          trigger={<Button>New source</Button>}
          submitting={createRegistry.isPending}
          onSubmit={async (input) => {
            await createRegistry.mutateAsync(input);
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
            <h2 className="text-lg font-semibold">We couldn't load the source registry.</h2>
            <Button variant="outline" className="mt-4" onClick={() => list.refetch()}>
              Try again
            </Button>
          </div>
        ) : list.data.data.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-muted-foreground">
            No sources yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Slug</th>
                  <th className="px-4 py-2 font-medium">URL</th>
                  <th className="px-4 py-2 font-medium">Authority</th>
                  <th className="px-4 py-2 font-medium">Description</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data.data.map((row) => (
                  <tr key={row.slug}>
                    <td className="px-4 py-3 font-mono text-xs">{row.slug}</td>
                    <td className="max-w-xs truncate px-4 py-3">
                      <a href={row.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {row.url}
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{row.authority}</Badge>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">{row.description}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => setEditing(row)}>
                          Edit
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setDeleting(row)}>
                          Delete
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
            });
            setEditing(null);
          }}
        />
      )}

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete "{deleting?.slug}"?</DialogTitle>
            <DialogDescription>
              This removes it from later research runs. This can't be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              disabled={deleteRegistry.isPending}
              onClick={() =>
                deleting &&
                deleteRegistry.mutate(
                  { slug: deleting.slug, expectedVersion: deleting.version },
                  { onSuccess: () => setDeleting(null) },
                )
              }
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RegistryFormDialog({
  trigger,
  open,
  onOpenChange,
  initial,
  submitting,
  onSubmit,
}: {
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initial?: AdminSourceRegistryEntry;
  submitting: boolean;
  onSubmit: (input: { slug: string; url: string; authority: AdminAuthority; description: string }) => Promise<void>;
}) {
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [authority, setAuthority] = useState<AdminAuthority>(initial?.authority ?? "official");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit source" : "New source"}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await onSubmit({ slug, url, authority, description });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Something went wrong");
            }
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="admin-registry-slug">Slug</Label>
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
            <Label htmlFor="admin-registry-url">URL</Label>
            <Input id="admin-registry-url" value={url} onChange={(e) => setUrl(e.target.value)} required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="admin-registry-authority">Authority</Label>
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
            <Label htmlFor="admin-registry-description">Description</Label>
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
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={submitting}>
              {initial ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
