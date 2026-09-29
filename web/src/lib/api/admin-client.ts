/**
 * Real client for /api/admin (`api/src/modules/admin/routes.ts`).
 * Sends the current Clerk session token as `Authorization: Bearer …`; the
 * server enforces the hardcoded admin allowlist, so a signed-in non-admin
 * gets a 403 here, surfaced as `code: "FORBIDDEN"`.
 */

import { env } from "../../env.ts";
import { getSessionToken } from "./auth-token.ts";
import type {
  AdminAnalytics,
  AdminContent,
  AdminContentEdit,
  AdminContentList,
  AdminRegistryEdit,
  AdminSourceRegistryEntry,
  AdminSourceRegistryList,
  NewAdminContent,
  NewAdminRegistry,
} from "./admin-types.ts";

const BASE = env.VITE_API_URL.replace(/\/$/, "");

export class AdminApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const token = await getSessionToken();
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string; code?: string } | null;
    const code = data?.code ?? (res.status === 401 ? "UNAUTHORIZED" : res.status === 403 ? "FORBIDDEN" : "HTTP_ERROR");
    throw new AdminApiError(res.status, code, data?.message ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, String(value));
  const s = search.toString();
  return s ? `?${s}` : "";
}

export const adminApi = {
  listContent: (params: { limit?: number; cursor?: string; reviewed?: boolean } = {}) =>
    request<AdminContentList>(
      `/api/admin/content${query({ limit: params.limit, cursor: params.cursor, reviewed: params.reviewed === undefined ? undefined : String(params.reviewed) })}`,
    ),
  getContent: (id: string) => request<AdminContent>(`/api/admin/content/${id}`),
  createContent: (input: NewAdminContent) =>
    request<AdminContent>("/api/admin/content", { method: "POST", body: input }),
  editContent: (id: string, input: AdminContentEdit) =>
    request<AdminContent>(`/api/admin/content/${id}`, { method: "PATCH", body: input }),
  reviewContent: (id: string, input: { expectedVersion: number; reviewed: boolean }) =>
    request<AdminContent>(`/api/admin/content/${id}/review`, { method: "POST", body: input }),
  deleteContent: (id: string, input: { expectedVersion: number }) =>
    request<{ deleted: true }>(`/api/admin/content/${id}`, { method: "DELETE", body: input }),

  listRegistry: (params: { limit?: number; cursor?: string; authority?: string } = {}) =>
    request<AdminSourceRegistryList>(
      `/api/admin/source-registry${query({ limit: params.limit, cursor: params.cursor, authority: params.authority })}`,
    ),
  getRegistry: (slug: string) => request<AdminSourceRegistryEntry>(`/api/admin/source-registry/${slug}`),
  createRegistry: (input: NewAdminRegistry) =>
    request<AdminSourceRegistryEntry>("/api/admin/source-registry", { method: "POST", body: input }),
  editRegistry: (slug: string, input: AdminRegistryEdit) =>
    request<AdminSourceRegistryEntry>(`/api/admin/source-registry/${slug}`, { method: "PATCH", body: input }),
  deleteRegistry: (slug: string, input: { expectedVersion: number }) =>
    request<{ deleted: true }>(`/api/admin/source-registry/${slug}`, { method: "DELETE", body: input }),

  getAnalytics: (days = 30) => request<AdminAnalytics>(`/api/admin/analytics${query({ days })}`),
};
