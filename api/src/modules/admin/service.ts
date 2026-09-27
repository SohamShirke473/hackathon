import { z } from "zod";
import { CivicError } from "../civic/domain.ts";
import { validatePublicUrl } from "./domain.ts";
import {
  authority,
  slug,
  type AdminStore,
  type ContentRow,
  type Mutation,
  type RegistryRow,
} from "./store.ts";

const tags = z.array(z.string().min(1).max(100)).max(50);
const versionInput = z.object({ expectedVersion: z.coerce.number().int().nonnegative() }).strict();
const createContentInput = z
  .object({
    url: z.string().url(),
    title: z.string().min(1).max(500),
    content: z.string().min(1),
    tags,
    fetchedAt: z.string().datetime(),
  })
  .strict();
const editContentInput = z
  .object({
    expectedVersion: z.coerce.number().int().nonnegative(),
    url: z.string().url().optional(),
    title: z.string().min(1).max(500).optional(),
    content: z.string().min(1).optional(),
    tags: tags.optional(),
    fetchedAt: z.string().datetime().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.url && !value.title && !value.content && !value.tags && !value.fetchedAt)
      ctx.addIssue({ code: "custom", message: "At least one writable field is required" });
  });
const reviewInput = z.object({ expectedVersion: z.coerce.number().int().nonnegative(), reviewed: z.boolean() }).strict();
const createRegistryInput = z
  .object({ slug, url: z.string().url(), authority, description: z.string().min(1).max(2000) })
  .strict();
const editRegistryInput = z
  .object({
    expectedVersion: z.coerce.number().int().nonnegative(),
    url: z.string().url().optional(),
    authority: authority.optional(),
    description: z.string().min(1).max(2000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.url && !value.authority && !value.description)
      ctx.addIssue({ code: "custom", message: "At least one writable field is required" });
  });

function resolve<T>(result: Mutation<T>, what: string): T {
  if (result.status === "not_found") throw new CivicError(404, "NOT_FOUND", `${what} not found`);
  if (result.status === "conflict")
    throw new CivicError(409, "VERSION_CONFLICT", "The row changed. Reload before retrying.");
  return result.row;
}

export class AdminService {
  constructor(public store: AdminStore) {}

  async createContent(body: unknown): Promise<ContentRow> {
    const input = createContentInput.parse(body);
    validatePublicUrl(input.url);
    return this.store.insertContent(input);
  }
  async getContent(id: string): Promise<ContentRow> {
    const row = await this.store.getContent(id);
    if (!row) throw new CivicError(404, "NOT_FOUND", "Content not found");
    return row;
  }
  async editContent(id: string, body: unknown): Promise<ContentRow> {
    const { expectedVersion, ...patch } = editContentInput.parse(body);
    if (patch.url) validatePublicUrl(patch.url);
    return resolve(await this.store.updateContent(id, expectedVersion, patch), "Content");
  }
  async removeContent(id: string, body: unknown): Promise<{ deleted: true }> {
    const { expectedVersion } = versionInput.parse(body);
    resolve(await this.store.deleteContent(id, expectedVersion), "Content");
    return { deleted: true };
  }
  async reviewContent(id: string, body: unknown): Promise<ContentRow> {
    const input = reviewInput.parse(body);
    return resolve(await this.store.reviewContent(id, input.expectedVersion, input.reviewed), "Content");
  }

  async createRegistry(body: unknown): Promise<RegistryRow> {
    const input = createRegistryInput.parse(body);
    validatePublicUrl(input.url);
    const result = await this.store.insertRegistry(input);
    if (result === "duplicate") throw new CivicError(409, "ALREADY_EXISTS", "Slug already exists");
    return result;
  }
  async getRegistry(slugValue: string): Promise<RegistryRow> {
    const row = await this.store.getRegistry(slugValue);
    if (!row) throw new CivicError(404, "NOT_FOUND", "Source not found");
    return row;
  }
  async editRegistry(slugValue: string, body: unknown): Promise<RegistryRow> {
    const { expectedVersion, ...patch } = editRegistryInput.parse(body);
    if (patch.url) validatePublicUrl(patch.url);
    return resolve(await this.store.updateRegistry(slugValue, expectedVersion, patch), "Source");
  }
  async removeRegistry(slugValue: string, body: unknown): Promise<{ deleted: true }> {
    const { expectedVersion } = versionInput.parse(body);
    resolve(await this.store.deleteRegistry(slugValue, expectedVersion), "Source");
    return { deleted: true };
  }
}
