import { and, asc, cosineDistance, eq, gt, isNull, sql } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { civicRagChunks as chunks, civicRagDocuments as documents } from "../../db/schema.ts";
import { fingerprint, parse } from "./domain.ts";
import type { ExtractedSource } from "./graph.ts";
import { sourcePassages } from "./findings.ts";
import { EMBEDDING_BATCH_SIZE, EMBEDDING_MODEL, RAG_INDEX_VERSION, validateEmbeddings, type Embedder } from "./embeddings.ts";

export type KnowledgeMatch = { sourceId: string; passageId: string; text: string; similarity: number };
export type KnowledgeResult = { sources: ExtractedSource[]; matches: KnowledgeMatch[] };
export type RagDocument = typeof documents.$inferSelect;
export type RagChunk = { id: string; ordinal: number; text: string };
export interface KnowledgeIndexStore {
  document(id: string): Promise<RagDocument | null>;
  hasBatch(id: string, passages: RagChunk[]): Promise<boolean>;
  saveBatch(id: string, passages: RagChunk[], embeddings: number[][]): Promise<void>;
  complete(id: string, expectedChunks: number): Promise<void>;
}

export function documentId(source: ExtractedSource) {
  return fingerprint([source.id, source.versionId, EMBEDDING_MODEL, RAG_INDEX_VERSION]);
}

export function prepareDocument(source: ExtractedSource, ttlHours: number) {
  const { markdown, versionId, ...metadata } = source;
  parse("Source", metadata);
  const url = new URL(source.finalUrl ?? source.url);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password ||
      source.extractionStatus === "failed" || !source.retrievedAt ||
      !Number.isFinite(Date.parse(source.retrievedAt)) || !markdown.trim() || markdown.length > 40_000 ||
      !versionId || !Number.isFinite(ttlHours) || ttlHours <= 0) {
    throw new Error("Only bounded, successfully extracted public source documents can be indexed");
  }
  url.hash = "";
  const fetchedAt = new Date(source.retrievedAt);
  return {
    id: documentId(source), url: url.href, source, embeddingModel: EMBEDDING_MODEL,
    fetchedAt, expiresAt: new Date(fetchedAt.getTime() + ttlHours * 3_600_000),
  };
}

export class PgKnowledge implements KnowledgeIndexStore {
  constructor(
    private db: NeonHttpDatabase,
    private embedder: Embedder,
    private options = { topK: 8, minSimilarity: 0.5, ttlHours: 24 },
  ) {}

  async remember(source: ExtractedSource) {
    if (source.extractionStatus === "failed") return;
    const value = prepareDocument(source, this.options.ttlHours);
    // Re-fetching unchanged content refreshes freshness, without paying to re-embed it.
    await this.db.insert(documents).values(value).onConflictDoUpdate({
      target: documents.id,
      set: {
        fetchedAt: sql`greatest(${documents.fetchedAt}, excluded.fetched_at)`,
        expiresAt: sql`greatest(${documents.expiresAt}, excluded.expires_at)`,
        source: sql`case when excluded.fetched_at >= ${documents.fetchedAt} then excluded.source else ${documents.source} end`,
      },
    });
  }

  async pending() {
    return this.db.select({ id: documents.id, eventId: documents.eventId }).from(documents)
      .where(and(eq(documents.status, "pending"), isNull(documents.dispatchedAt)))
      .orderBy(asc(documents.fetchedAt)).limit(20);
  }

  async dispatched(id: string, eventId: string) {
    await this.db.update(documents).set({ dispatchedAt: new Date() })
      .where(and(eq(documents.id, id), eq(documents.eventId, eventId)));
  }

  async document(id: string) {
    return (await this.db.select().from(documents).where(eq(documents.id, id)).limit(1))[0] ?? null;
  }

  async failed(id: string) {
    // Keep source content and successfully persisted batches for an explicit retry.
    await this.db.update(documents).set({ status: "failed", error: "Indexing failed after bounded Inngest retries" })
      .where(and(eq(documents.id, id), eq(documents.status, "pending")));
  }

  async hasBatch(id: string, passages: RagChunk[]) {
    const saved = await this.db.select({ passageId: chunks.passageId }).from(chunks)
      .where(eq(chunks.documentId, id));
    const ids = new Set(saved.map(row => row.passageId));
    return passages.every(passage => ids.has(passage.id));
  }

  async saveBatch(id: string, passages: RagChunk[], embeddings: number[][]) {
    validateEmbeddings(embeddings, passages.length);
    await this.db.insert(chunks).values(passages.map((passage, index) => ({
      id: fingerprint([id, passage.id]), documentId: id, passageId: passage.id,
      ordinal: passage.ordinal, content: passage.text, embedding: embeddings[index],
    }))).onConflictDoNothing();
  }

  async complete(id: string, expectedChunks: number) {
    const [result] = await this.db.update(documents).set({ status: "ready", indexedAt: new Date(), error: null })
      .where(and(eq(documents.id, id), sql`(select count(*) from civic_rag_chunks where document_id = ${id}) = ${expectedChunks}`))
      .returning({ id: documents.id });
    if (!result) throw new Error("Cannot publish an incomplete RAG index");
  }

  async search(query: string, signal?: AbortSignal): Promise<KnowledgeResult> {
    const empty: KnowledgeResult = { sources: [], matches: [] };
    if (query.trim().length < 3) return empty;
    const eligible = and(
      eq(documents.status, "ready"), eq(documents.embeddingModel, EMBEDDING_MODEL),
      gt(documents.expiresAt, new Date()),
      // Never serve the old version while a more recently fetched one is indexing or failed.
      sql`not exists (select 1 from civic_rag_documents newer where newer.url = ${documents.url} and newer.fetched_at > ${documents.fetchedAt})`,
    );
    if (!(await this.db.select({ id: documents.id }).from(documents).where(eligible).limit(1)).length) return empty;
    const [embedding] = await this.embedder.embed([query.trim().slice(0, 2000)], "query", signal);
    validateEmbeddings([embedding], 1);
    const distance = cosineDistance(chunks.embedding, embedding);
    const candidates = await this.db.select({
      source: documents.source, passageId: chunks.passageId, text: chunks.content,
      similarity: sql<number>`1 - (${distance})`,
    }).from(chunks).innerJoin(documents, eq(chunks.documentId, documents.id))
      .where(eligible).orderBy(asc(distance)).limit(this.options.topK * 4);
    // Bound context and diversify it: at most three passages per source, four sources.
    const sources = new Map<string, ExtractedSource>();
    const perSource = new Map<string, number>();
    const matches: KnowledgeMatch[] = [];
    for (const row of candidates) {
      if (row.similarity < this.options.minSimilarity || matches.length >= this.options.topK) continue;
      const source = row.source;
      if ((perSource.get(source.id) ?? 0) >= 3 || (!sources.has(source.id) && sources.size >= 4)) continue;
      // Check stored text against the version, not a generated summary.
      if (!sourcePassages(source).some(p => p.id === row.passageId && p.text === row.text)) continue;
      sources.set(source.id, source);
      perSource.set(source.id, (perSource.get(source.id) ?? 0) + 1);
      matches.push({ sourceId: source.id, passageId: row.passageId, text: row.text, similarity: row.similarity });
    }
    return { sources: [...sources.values()].map(source => ({
      ...source,
      excerpts: matches.filter(match => match.sourceId === source.id).map(match => ({
        id: match.passageId, text: match.text, section: null, page: null,
      })),
    })), matches };
  }
}

export async function indexDocument(
  store: KnowledgeIndexStore, embedder: Embedder, id: string,
  checkpoint: <T>(name: string, work: () => Promise<T>) => Promise<T>,
  queuedBatch?: (start: number) => Promise<unknown>,
) {
  const doc = await checkpoint("load-document", () => store.document(id));
  if (!doc || doc.status === "ready") return { indexed: false, reason: "missing-or-already-indexed" };
  const passages = sourcePassages(doc.source).map((passage, ordinal) => ({ ...passage, ordinal }));
  if (!passages.length) throw new Error("No source passages to index");
  for (let start = 0; start < passages.length; start += EMBEDDING_BATCH_SIZE) {
    if (queuedBatch) { await queuedBatch(start); continue; }
    const batch = passages.slice(start, start + EMBEDDING_BATCH_SIZE);
    await checkpoint(`embed-and-save-${start}`, async () => {
      if (await store.hasBatch(id, batch)) return;
      const embeddings = await embedder.embed(batch.map(p => `${doc.source.title.slice(0, 300)}\n\n${p.text}`), "document");
      await store.saveBatch(id, batch, embeddings);
    });
  }
  await checkpoint("publish-index", () => store.complete(id, passages.length));
  return { indexed: true, chunks: passages.length };
}
