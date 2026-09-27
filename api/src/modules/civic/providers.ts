import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { neon } from "@neondatabase/serverless";
import { z } from "zod";
import { CivicError, fingerprint, now } from "./domain.ts";
import type { ExtractedSource } from "./graph.ts";
import sites from "./sites.json" with { type: "json" };
import type { KnowledgeResult } from "./rag.ts";
import { logger } from "../../config/logger.ts";

export { sites };
export type Site = (typeof sites)[number];
export type SearchHit = { url: string; title: string };
export type ExtractionGuard = {
  beforeRequest(): Promise<void>;
  onUsage(credits: number | null): Promise<void>;
};
export interface Retrieval {
  registry(): Promise<Site[]>;
  search(query: string, domains: string[], signal: AbortSignal): Promise<SearchHit[]>;
  extract(url: string, signal: AbortSignal, guard?: ExtractionGuard): Promise<ExtractedSource>;
  preview?(urls: string[], signal: AbortSignal): Promise<ExtractedSource[]>;
  searchKnowledge?(query: string, signal: AbortSignal): Promise<KnowledgeResult>;
}
export function publicAddress(address: string): boolean {
  if (isIP(address) === 6) return /^[23]/.test(address) && !address.toLowerCase().startsWith("2001:db8");
  if (isIP(address) !== 4) return false;
  const [a, b] = address.split(".").map(Number);
  return !(
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || b === 2)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0)
  );
}
export async function publicUrl(raw: string): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new CivicError(400, "UNSAFE_URL", "Invalid source URL");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes(".") ||
    isIP(url.hostname.replaceAll("[", "").replaceAll("]", ""))
  )
    throw new CivicError(400, "UNSAFE_URL", "Only public website URLs are accepted");
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some((x) => !publicAddress(x.address)))
    throw new CivicError(400, "UNSAFE_URL", "Source resolves to a non-public address");
  url.hash = "";
  return url.toString();
}
async function post(
  url: string,
  key: string,
  body: unknown,
  signal: AbortSignal,
  exa = false,
): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(exa ? { "x-api-key": key } : { Authorization: `Bearer ${key}` }),
    },
    body: JSON.stringify(body),
    signal,
    redirect: "error",
  });
  if (!response.ok)
    throw new CivicError(
      502,
      response.status === 429 ? "PROVIDER_RATE_LIMIT" : "PROVIDER_ERROR",
      `Provider request failed (${response.status})`,
    );
  const reader = response.body?.getReader();
  if (!reader) throw new CivicError(502, "PROVIDER_ERROR", "Provider returned no response");
  let text = "",
    length = 0;
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 2_000_000) {
      await reader.cancel();
      throw new CivicError(502, "PROVIDER_RESPONSE_LIMIT", "Provider response exceeds limit");
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    throw new CivicError(502, "PROVIDER_ERROR", "Provider returned invalid JSON");
  }
}
/** Model-facing view of a source: full text stays in the DB/cache, the model gets a bounded window. */
export function modelFacingSource(source: ExtractedSource, maxChars: number): ExtractedSource {
  if (source.markdown.length <= maxChars) return source;
  return { ...source, markdown: source.markdown.slice(0, maxChars) };
}
export class WebRetrieval implements Retrieval {
  constructor(
    private config: {
      exaKey?: string; firecrawlKey?: string; databaseUrl?: string; maxPdfPages?: number; cacheTtlHours?: number;
      knowledge?: { remember(source: ExtractedSource): Promise<void>; search(query: string, signal?: AbortSignal): Promise<KnowledgeResult> };
    },
  ) {}
  private async remember(source: ExtractedSource) {
    try { await this.config.knowledge?.remember(source); }
    catch {
      // The URL cache remains durable and can be backfilled. Indexing must not hide readable evidence.
      logger.warn("RAG enqueue unavailable; extracted source remains in the URL cache");
    }
  }
  async searchKnowledge(query: string, signal: AbortSignal): Promise<KnowledgeResult> {
    return this.config.knowledge?.search(query, signal) ?? { sources: [], matches: [] };
  }
  async registry(): Promise<Site[]> {
    if (!this.config.databaseUrl)
      throw new CivicError(503, "DATABASE_NOT_CONFIGURED", "Source registry requires PostgreSQL");
    const rows = await neon(
      this.config.databaseUrl,
    )`select slug,url,authority,description from civic_source_registry order by slug`;
    if (!rows.length)
      throw new CivicError(503, "SOURCE_REGISTRY_EMPTY", "Run db:civic:setup to seed the source registry");
    return z
      .array(
        z.object({
          slug: z.string(),
          url: z.string().url(),
          authority: z.enum(["official", "secondary", "community", "unclassified"]),
          description: z.string(),
        }),
      )
      .parse(rows);
  }
  async search(query: string, domains: string[], signal: AbortSignal) {
    if (!this.config.exaKey) throw new CivicError(503, "EXA_NOT_CONFIGURED", "EXA_API_KEY is not configured");
    const parsed = z
      .object({ results: z.array(z.object({ url: z.string().url(), title: z.string().nullish() })) })
      .parse(
        await post(
          "https://api.exa.ai/search",
          this.config.exaKey,
          {
            query,
            type: "auto",
            numResults: 5,
            ...(domains.length ? { includeDomains: domains } : {}),
            contents: { text: false },
          },
          signal,
          true,
        ),
      );
    return parsed.results.slice(0, 5).map((r) => ({ url: r.url, title: r.title ?? r.url }));
  }
  /** Exa page text, never search snippets or generated summaries, for reference assessment. */
  async preview(rawUrls: string[], signal: AbortSignal): Promise<ExtractedSource[]> {
    if (!this.config.exaKey) throw new CivicError(503, "EXA_NOT_CONFIGURED", "Exa is not configured");
    const urls = await Promise.all([...new Set(rawUrls)].slice(0, 3).map(publicUrl));
    if (!urls.length) return [];
    const parsed = z.object({ results: z.array(z.object({
      id: z.string().optional(), url: z.string().url(), title: z.string().nullish(),
      text: z.string().nullish(), publishedDate: z.string().nullish(),
    })) }).parse(await post("https://api.exa.ai/contents", this.config.exaKey, {
      urls, text: { maxCharacters: 6000 }, subpages: 0,
      maxAgeHours: this.config.cacheTtlHours ?? 24,
    }, signal, true));
    const registry = await this.registry();
    const sources: ExtractedSource[] = [];
    for (const item of parsed.results) {
      if (!item.text || item.text.trim().length < 100) continue;
      const requested = urls.find(url => url === item.url || url === item.id);
      if (!requested) continue;
      const finalUrl = await publicUrl(item.url);
      const markdown = item.text.slice(0, 6000);
      const versionId = fingerprint({ provider: "exa", url: finalUrl, markdown });
      const site = registry.find(s => new URL(s.url).hostname === new URL(finalUrl).hostname);
      sources.push({
        id: `src_${versionId.slice(0, 20)}`, versionId, markdown,
        url: requested, finalUrl, title: item.title ?? new URL(finalUrl).hostname,
        siteId: site?.slug ?? null, origin: site ? "curated" : "discovered",
        authority: site ? site.authority as ExtractedSource["authority"]
          : /\.(gov|nic)\.in$/.test(new URL(finalUrl).hostname) ? "official" : "unclassified",
        provider: "exa", extractionStatus: "partial", partial: true,
        retrievedAt: now(), publishedAt: item.publishedDate && Number.isFinite(Date.parse(item.publishedDate))
          ? new Date(item.publishedDate).toISOString() : null, crawlTime: null,
        pagesParsed: null, totalPages: null, ocrUsed: null, excerpts: [],
        warnings: ["Bounded Exa page text; omitted content may contain conditions or exceptions."], error: null,
      });
    }
    return sources;
  }
  async extract(raw: string, signal: AbortSignal, guard?: ExtractionGuard): Promise<ExtractedSource> {
    const maxPdfPages = this.config.maxPdfPages ?? 10;
    const url = await publicUrl(raw),
      cacheKey = fingerprint({ url, parser: guard ? "firecrawl-v2-basic-no-pdf" : `firecrawl-v2-pdf${maxPdfPages}`, maxChars: 40000 });
    const sql = this.config.databaseUrl ? neon(this.config.databaseUrl) : null;
    if (sql) {
      const cached =
        await sql`select payload from civic_source_cache where cache_key=${cacheKey} and expires_at>now()`;
      if (cached[0]) {
        const source = cached[0].payload as ExtractedSource;
        if (source.retrievedAt && Date.parse(source.retrievedAt) + (this.config.cacheTtlHours ?? 24) * 3_600_000 > Date.now()) {
          await this.remember(source);
          return source;
        }
      }
    }
    if (!this.config.firecrawlKey)
      throw new CivicError(503, "FIRECRAWL_NOT_CONFIGURED", "FIRECRAWL_API_KEY is not configured");
    // Check cached content before reserving a credit. No automatic premium/PDF escalation.
    signal.throwIfAborted();
    await guard?.beforeRequest();
    const body = await post(
      "https://api.firecrawl.dev/v2/scrape",
      this.config.firecrawlKey,
      {
        url,
        formats: ["markdown"],
        onlyMainContent: true,
        timeout: guard ? 20000 : 45000,
        parsers: guard ? [] : [{ type: "pdf", maxPages: maxPdfPages }],
        ...(guard ? { proxy: "basic", skipTlsVerification: false } : {}),
        maxAge: (this.config.cacheTtlHours ?? 24) * 3_600_000,
      },
      signal,
    );
    if (guard) {
      const usage = z.object({ data: z.object({ metadata: z.object({
        creditsUsed: z.number().int().nonnegative().optional(),
      }).passthrough().optional() }).passthrough().optional() }).safeParse(body);
      await guard.onUsage(usage.success ? usage.data.data?.metadata?.creditsUsed ?? null : null);
    }
    const parsed = z
      .object({
        success: z.literal(true),
        data: z.object({
          markdown: z.string(),
          metadata: z
            .object({
              title: z.string().optional(),
              sourceURL: z.string().optional(),
              url: z.string().optional(),
              statusCode: z.number().optional(),
              numPages: z.number().optional(),
              totalPages: z.number().optional(),
            })
            .passthrough(),
        }),
      })
      .parse(body);
    const meta = parsed.data.metadata;
    if (meta.statusCode && meta.statusCode >= 400)
      throw new CivicError(502, "SOURCE_BLOCKED", "Source could not be read");
    const finalUrl = await publicUrl(meta.url ?? meta.sourceURL ?? url);
    const site = (await this.registry()).find((s) => new URL(s.url).hostname === new URL(finalUrl).hostname);
    const hostname = new URL(finalUrl).hostname;
    const authority: ExtractedSource["authority"] = site
      ? (site.authority as ExtractedSource["authority"])
      : /\.(gov|nic)\.in$/.test(hostname)
        ? "official"
        : "unclassified";
    const trimmed = parsed.data.markdown.slice(0, 40000);
    if (trimmed.trim().length < 100)
      throw new CivicError(502, "EMPTY_CONTENT", "No usable source content returned");
    const partial =
      parsed.data.markdown.length > 40000 ||
      (meta.totalPages !== undefined && meta.numPages !== undefined && meta.totalPages > meta.numPages);
    const versionId = fingerprint({ url: finalUrl, markdown: trimmed });
    const source: ExtractedSource = {
      id: `src_${versionId.slice(0, 20)}`,
      versionId,
      markdown: trimmed,
      title: meta.title ?? hostname,
      url,
      finalUrl,
      siteId: site?.slug ?? null,
      origin: site ? "curated" : "discovered",
      authority,
      provider: "firecrawl",
      extractionStatus: partial ? "partial" : "success",
      retrievedAt: now(),
      publishedAt: null,
      crawlTime: null,
      partial,
      pagesParsed: meta.numPages ?? null,
      totalPages: meta.totalPages ?? null,
      ocrUsed: null,
      excerpts: [
        { id: `excerpt_${versionId.slice(0, 20)}`, text: trimmed.slice(0, 2000), section: null, page: null },
      ],
      warnings: partial
        ? ["Content is partial; omitted pages or text may contain material requirements."]
        : [],
      error: null,
    };
    if (sql)
      await sql`insert into civic_source_cache(cache_key,payload,expires_at) values(${cacheKey},${JSON.stringify(source)}::jsonb,now()+(${this.config.cacheTtlHours ?? 24} * interval '1 hour')) on conflict(cache_key) do update set payload=excluded.payload,expires_at=excluded.expires_at`;
    await this.remember(source);
    return source;
  }
}
