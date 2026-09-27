import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, isNull, isNotNull, sql } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { z } from "zod";
import { content, civicSourceRegistry } from "../../db/schema.ts";

export const slug = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase letters, numbers and hyphens only");
export const authority = z.enum(["official", "secondary", "community", "unclassified"]);

export type ContentRow = {
  id: string;
  url: string;
  title: string;
  content: string;
  tags: string[];
  fetchedAt: string;
  reviewedAt: string | null;
  createdAt: string;
  version: number;
};
export type RegistryRow = {
  slug: string;
  url: string;
  authority: z.infer<typeof authority>;
  description: string;
  version: number;
};
export type NewContent = { url: string; title: string; content: string; tags: string[]; fetchedAt: string };
export type ContentPatch = Partial<NewContent>;
export type NewRegistry = { slug: string; url: string; authority: RegistryRow["authority"]; description: string };
export type RegistryPatch = Partial<Omit<NewRegistry, "slug">>;

export type Mutation<T> = { status: "ok"; row: T } | { status: "not_found" } | { status: "conflict" };

export interface AdminStore {
  listContent(opts: { limit: number; after?: string; reviewed?: boolean }): Promise<ContentRow[]>;
  getContent(id: string): Promise<ContentRow | null>;
  insertContent(row: NewContent): Promise<ContentRow>;
  updateContent(id: string, expectedVersion: number, patch: ContentPatch): Promise<Mutation<ContentRow>>;
  deleteContent(id: string, expectedVersion: number): Promise<Mutation<{ id: string }>>;
  reviewContent(id: string, expectedVersion: number, reviewed: boolean): Promise<Mutation<ContentRow>>;
  listRegistry(opts: { limit: number; after?: string; authority?: string }): Promise<RegistryRow[]>;
  getRegistry(slug: string): Promise<RegistryRow | null>;
  insertRegistry(row: NewRegistry): Promise<RegistryRow | "duplicate">;
  updateRegistry(slug: string, expectedVersion: number, patch: RegistryPatch): Promise<Mutation<RegistryRow>>;
  deleteRegistry(slug: string, expectedVersion: number): Promise<Mutation<{ slug: string }>>;
}

/** Unit/API tests only. Never selected by runtime configuration. */
export class MemoryAdminStore implements AdminStore {
  private byId = new Map<string, ContentRow>();
  private registry = new Map<string, RegistryRow>();
  private sorted<T>(map: Map<string, T>) {
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }
  async listContent({ limit, after, reviewed }: { limit: number; after?: string; reviewed?: boolean }) {
    let entries = this.sorted(this.byId);
    if (after) entries = entries.filter(([id]) => id > after);
    if (reviewed !== undefined) entries = entries.filter(([, row]) => (row.reviewedAt !== null) === reviewed);
    return structuredClone(entries.slice(0, limit).map(([, row]) => row));
  }
  async getContent(id: string) {
    return structuredClone(this.byId.get(id) ?? null);
  }
  async insertContent(row: NewContent) {
    const id = randomUUID();
    const created: ContentRow = { id, ...row, reviewedAt: null, createdAt: new Date().toISOString(), version: 0 };
    this.byId.set(id, created);
    return structuredClone(created);
  }
  async updateContent(id: string, expectedVersion: number, patch: ContentPatch): Promise<Mutation<ContentRow>> {
    const existing = this.byId.get(id);
    if (!existing) return { status: "not_found" };
    if (existing.version !== expectedVersion) return { status: "conflict" };
    const updated: ContentRow = { ...existing, ...patch, reviewedAt: null, version: existing.version + 1 };
    this.byId.set(id, updated);
    return { status: "ok", row: structuredClone(updated) };
  }
  async deleteContent(id: string, expectedVersion: number): Promise<Mutation<{ id: string }>> {
    const existing = this.byId.get(id);
    if (!existing) return { status: "not_found" };
    if (existing.version !== expectedVersion) return { status: "conflict" };
    this.byId.delete(id);
    return { status: "ok", row: { id } };
  }
  async reviewContent(id: string, expectedVersion: number, reviewed: boolean): Promise<Mutation<ContentRow>> {
    const existing = this.byId.get(id);
    if (!existing) return { status: "not_found" };
    if (existing.version !== expectedVersion) return { status: "conflict" };
    const updated: ContentRow = {
      ...existing,
      reviewedAt: reviewed ? new Date().toISOString() : null,
      version: existing.version + 1,
    };
    this.byId.set(id, updated);
    return { status: "ok", row: structuredClone(updated) };
  }
  async listRegistry({ limit, after, authority: filter }: { limit: number; after?: string; authority?: string }) {
    let entries = this.sorted(this.registry);
    if (after) entries = entries.filter(([slugValue]) => slugValue > after);
    if (filter) entries = entries.filter(([, row]) => row.authority === filter);
    return structuredClone(entries.slice(0, limit).map(([, row]) => row));
  }
  async getRegistry(slugValue: string) {
    return structuredClone(this.registry.get(slugValue) ?? null);
  }
  async insertRegistry(row: NewRegistry) {
    if (this.registry.has(row.slug)) return "duplicate" as const;
    const created: RegistryRow = { ...row, version: 0 };
    this.registry.set(row.slug, created);
    return structuredClone(created);
  }
  async updateRegistry(
    slugValue: string,
    expectedVersion: number,
    patch: RegistryPatch,
  ): Promise<Mutation<RegistryRow>> {
    const existing = this.registry.get(slugValue);
    if (!existing) return { status: "not_found" };
    if (existing.version !== expectedVersion) return { status: "conflict" };
    const updated: RegistryRow = { ...existing, ...patch, version: existing.version + 1 };
    this.registry.set(slugValue, updated);
    return { status: "ok", row: structuredClone(updated) };
  }
  async deleteRegistry(slugValue: string, expectedVersion: number): Promise<Mutation<{ slug: string }>> {
    const existing = this.registry.get(slugValue);
    if (!existing) return { status: "not_found" };
    if (existing.version !== expectedVersion) return { status: "conflict" };
    this.registry.delete(slugValue);
    return { status: "ok", row: { slug: slugValue } };
  }
}

function toContentRow(row: typeof content.$inferSelect): ContentRow {
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    content: row.content,
    tags: row.tags,
    fetchedAt: row.fetchedAt.toISOString(),
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    version: row.version,
  };
}
function toRegistryRow(row: typeof civicSourceRegistry.$inferSelect): RegistryRow {
  return {
    slug: row.slug,
    url: row.url,
    authority: row.authority as RegistryRow["authority"],
    description: row.description,
    version: row.version,
  };
}

/** Drizzle over Neon HTTP. Every mutation is a single atomic
 * UPDATE/DELETE ... WHERE id=... AND version=... RETURNING *; a miss is
 * disambiguated into 404 vs 409 with one follow-up read, never a
 * read-then-write race on the mutation itself. */
export class PostgresAdminStore implements AdminStore {
  constructor(private db: NeonHttpDatabase) {}
  async listContent({ limit, after, reviewed }: { limit: number; after?: string; reviewed?: boolean }) {
    const conditions = [];
    if (after) conditions.push(gt(content.id, after));
    if (reviewed !== undefined) conditions.push(reviewed ? isNotNull(content.reviewedAt) : isNull(content.reviewedAt));
    const rows = await this.db
      .select()
      .from(content)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(content.id))
      .limit(limit);
    return rows.map(toContentRow);
  }
  async getContent(id: string) {
    const rows = await this.db.select().from(content).where(eq(content.id, id)).limit(1);
    return rows[0] ? toContentRow(rows[0]) : null;
  }
  async insertContent(row: NewContent) {
    const [inserted] = await this.db
      .insert(content)
      .values({ ...row, fetchedAt: new Date(row.fetchedAt), reviewedAt: null, version: 0 })
      .returning();
    return toContentRow(inserted);
  }
  async updateContent(id: string, expectedVersion: number, patch: ContentPatch): Promise<Mutation<ContentRow>> {
    const { fetchedAt, ...rest } = patch;
    const rows = await this.db
      .update(content)
      .set({
        ...rest,
        ...(fetchedAt ? { fetchedAt: new Date(fetchedAt) } : {}),
        reviewedAt: null,
        version: sql`${content.version} + 1`,
      })
      .where(and(eq(content.id, id), eq(content.version, expectedVersion)))
      .returning();
    if (rows[0]) return { status: "ok", row: toContentRow(rows[0]) };
    return (await this.getContent(id)) ? { status: "conflict" } : { status: "not_found" };
  }
  async deleteContent(id: string, expectedVersion: number): Promise<Mutation<{ id: string }>> {
    const rows = await this.db
      .delete(content)
      .where(and(eq(content.id, id), eq(content.version, expectedVersion)))
      .returning({ id: content.id });
    if (rows[0]) return { status: "ok", row: rows[0] };
    return (await this.getContent(id)) ? { status: "conflict" } : { status: "not_found" };
  }
  async reviewContent(id: string, expectedVersion: number, reviewed: boolean): Promise<Mutation<ContentRow>> {
    const rows = await this.db
      .update(content)
      .set({ reviewedAt: reviewed ? new Date() : null, version: sql`${content.version} + 1` })
      .where(and(eq(content.id, id), eq(content.version, expectedVersion)))
      .returning();
    if (rows[0]) return { status: "ok", row: toContentRow(rows[0]) };
    return (await this.getContent(id)) ? { status: "conflict" } : { status: "not_found" };
  }
  async listRegistry({ limit, after, authority: filter }: { limit: number; after?: string; authority?: string }) {
    const conditions = [];
    if (after) conditions.push(gt(civicSourceRegistry.slug, after));
    if (filter) conditions.push(eq(civicSourceRegistry.authority, filter));
    const rows = await this.db
      .select()
      .from(civicSourceRegistry)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(civicSourceRegistry.slug))
      .limit(limit);
    return rows.map(toRegistryRow);
  }
  async getRegistry(slugValue: string) {
    const rows = await this.db
      .select()
      .from(civicSourceRegistry)
      .where(eq(civicSourceRegistry.slug, slugValue))
      .limit(1);
    return rows[0] ? toRegistryRow(rows[0]) : null;
  }
  async insertRegistry(row: NewRegistry) {
    try {
      const [inserted] = await this.db
        .insert(civicSourceRegistry)
        .values({ ...row, version: 0 })
        .returning();
      return toRegistryRow(inserted);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") return "duplicate" as const;
      throw error;
    }
  }
  async updateRegistry(
    slugValue: string,
    expectedVersion: number,
    patch: RegistryPatch,
  ): Promise<Mutation<RegistryRow>> {
    const rows = await this.db
      .update(civicSourceRegistry)
      .set({ ...patch, version: sql`${civicSourceRegistry.version} + 1` })
      .where(and(eq(civicSourceRegistry.slug, slugValue), eq(civicSourceRegistry.version, expectedVersion)))
      .returning();
    if (rows[0]) return { status: "ok", row: toRegistryRow(rows[0]) };
    return (await this.getRegistry(slugValue)) ? { status: "conflict" } : { status: "not_found" };
  }
  async deleteRegistry(slugValue: string, expectedVersion: number): Promise<Mutation<{ slug: string }>> {
    const rows = await this.db
      .delete(civicSourceRegistry)
      .where(and(eq(civicSourceRegistry.slug, slugValue), eq(civicSourceRegistry.version, expectedVersion)))
      .returning({ slug: civicSourceRegistry.slug });
    if (rows[0]) return { status: "ok", row: rows[0] };
    return (await this.getRegistry(slugValue)) ? { status: "conflict" } : { status: "not_found" };
  }
}
