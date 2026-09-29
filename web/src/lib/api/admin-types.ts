/**
 * Frontend types for the /api/admin module (`api/src/modules/admin/routes.ts`,
 * contract in `docs/admin-api.md` / `openapi.yaml`). Hand-mirrored like the
 * rest of `types.ts`, not generated.
 */

export type Pagination = { limit: number; nextCursor: string | null };

export type AdminAuthority = "official" | "secondary" | "community" | "unclassified";

export type AdminContent = {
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
export type AdminContentSummary = Omit<AdminContent, "content">;
export type AdminContentList = { data: AdminContentSummary[]; pagination: Pagination };

export type AdminSourceRegistryEntry = {
  slug: string;
  url: string;
  authority: AdminAuthority;
  description: string;
  version: number;
};
export type AdminSourceRegistryList = { data: AdminSourceRegistryEntry[]; pagination: Pagination };

export type NewAdminContent = {
  url: string;
  title: string;
  content: string;
  tags: string[];
  fetchedAt: string;
};
export type AdminContentEdit = Partial<NewAdminContent> & { expectedVersion: number };

export type NewAdminRegistry = {
  slug: string;
  url: string;
  authority: AdminAuthority;
  description: string;
};
export type AdminRegistryEdit = Partial<Omit<NewAdminRegistry, "slug">> & { expectedVersion: number };

/** Mirrors `AdminAnalytics` in `api/src/modules/admin/analytics.ts`. */
export type AdminFunnelStage = { key: string; label: string; count: number };
export type AdminFrequency = { text: string; count: number };
export type AdminOutcomeCount = { key: string; count: number };
export type AdminAnalytics = {
  totalPlans: number;
  funnel: AdminFunnelStage[];
  topQueries: AdminFrequency[];
  topKeywords: AdminFrequency[];
  runIntents: AdminOutcomeCount[];
  runOutcomes: AdminOutcomeCount[];
  contentGaps: AdminOutcomeCount[];
  generatedAt: string;
  period: { days: number | null; start: string; end: string; timezone: string; earliestRecord: string | null };
  activity: { date: string; label: string; plans: number; questions: number; roadmap: number }[];
  citations: { eligible: number; cited: number; percent: number | null };
  previous: { plans: number; questions: number; roadmaps: number; citationPercent: number | null };
  runStatuses: AdminOutcomeCount[];
};
