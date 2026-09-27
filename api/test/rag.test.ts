import { test } from "node:test";
import assert from "node:assert/strict";
import { documentId, indexDocument, prepareDocument, type KnowledgeIndexStore, type RagChunk, type RagDocument } from "../src/modules/civic/rag.ts";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, validateEmbeddings, type Embedder } from "../src/modules/civic/embeddings.ts";
import { modelSourcePassages, sourcePassages } from "../src/modules/civic/findings.ts";
import type { ExtractedSource } from "../src/modules/civic/graph.ts";

function source(): ExtractedSource {
  return {
    id: "source_rag_test", versionId: "version_one", url: "https://example.gov.in/process",
    finalUrl: "https://example.gov.in/process", title: "Synthetic test source",
    markdown: "Submit the application online. After submission, check its status. ".repeat(360),
    siteId: null, origin: "discovered", authority: "official", provider: "firecrawl",
    extractionStatus: "success", retrievedAt: "2026-09-27T00:00:00.000Z", publishedAt: null,
    crawlTime: null, partial: false, pagesParsed: null, totalPages: null, ocrUsed: null,
    excerpts: [], warnings: [], error: null,
  };
}
const vector = (): number[] => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => i === 0 ? 1 : 0);

test("RAG document identity is versioned and cache freshness follows fetch time", () => {
  const original = source();
  const later = { ...original, retrievedAt: "2026-09-28T00:00:00.000Z" };
  assert.equal(documentId(original), documentId(later));
  assert.notEqual(documentId(original), documentId({ ...original, versionId: "version_two" }));
  const prepared = prepareDocument(original, 24);
  assert.equal(prepared.expiresAt.toISOString(), "2026-09-28T00:00:00.000Z");
  assert.equal(prepared.source.markdown, original.markdown);
  assert.equal(prepared.embeddingModel, EMBEDDING_MODEL);
  assert.throws(() => prepareDocument({ ...original, extractionStatus: "failed" }, 24));
  assert.throws(() => prepareDocument({ ...original, markdown: "" }, 24));
  assert.throws(() => prepareDocument({ ...original, finalUrl: "https://user:password@example.gov.in" }, 24));
});

test("embedding vectors reject wrong dimensions, missing results and invalid numbers", () => {
  assert.equal(validateEmbeddings([vector()], 1).length, 1);
  assert.throws(() => validateEmbeddings([], 1));
  assert.throws(() => validateEmbeddings([[1, 2]], 1));
  assert.throws(() => validateEmbeddings([Array(1024).fill(0)], 1));
  const invalid = vector(); invalid[1] = NaN;
  assert.throws(() => validateEmbeddings([invalid], 1));
});

test("RAG passages beyond the prefix remain exact and receive synthesis priority", () => {
  const text = source();
  const passages = sourcePassages(text);
  const last = passages.at(-1)!;
  text.excerpts = [{ id: last.id, text: last.text, section: null, page: null }];
  const selected = modelSourcePassages(text, 1600);
  assert.equal(selected[0].id, last.id);
  assert.ok(selected.reduce((n, p) => n + p.text.length, 0) <= 1600);
  assert.ok(selected.every(p => text.markdown.includes(p.text)));
  text.excerpts = [{ id: last.id, text: "Fabricated quotation", section: null, page: null }];
  assert.ok(modelSourcePassages(text, 1600).every(p => p.text !== "Fabricated quotation"));
});

test("indexing retries reuse persisted batches and publish only a complete document", async () => {
  const text = source();
  const document: RagDocument = {
    ...prepareDocument(text, 24), status: "pending", eventId: "event-test",
    dispatchedAt: null, indexedAt: null, error: null,
  };
  const saved = new Map<string, RagChunk>();
  let embedCalls = 0, failNext = true, published = false;
  const store: KnowledgeIndexStore = {
    document: async () => document,
    hasBatch: async (_id, passages) => passages.every(p => saved.has(p.id)),
    saveBatch: async (_id, passages, embeddings) => {
      validateEmbeddings(embeddings, passages.length);
      passages.forEach(p => saved.set(p.id, p));
      // Simulate a crash after committing the first batch, before checkpoint completion.
      if (failNext) { failNext = false; throw new Error("Simulated interruption"); }
    },
    complete: async (_id, expected) => {
      assert.equal(saved.size, expected); published = true; document.status = "ready";
    },
  };
  const embedder: Embedder = { embed: async (values, mode) => {
    assert.equal(mode, "document"); assert.ok(values.length <= 16);
    embedCalls++; return values.map(vector);
  } };
  const checkpoint = <T>(_key: string, task: () => Promise<T>) => task();
  await assert.rejects(indexDocument(store, embedder, document.id, checkpoint));
  assert.equal(published, false);
  assert.equal(saved.size, 16);
  const result = await indexDocument(store, embedder, document.id, checkpoint);
  assert.equal(result.indexed, true);
  assert.equal(embedCalls, Math.ceil(sourcePassages(text).length / 16));
  assert.equal((await indexDocument(store, embedder, document.id, checkpoint)).indexed, false);
});

test("embedding failure never publishes an empty index", async () => {
  const doc: RagDocument = { ...prepareDocument(source(), 24), status: "pending", eventId: "test",
    dispatchedAt: null, indexedAt: null, error: null };
  let writes = 0;
  const store: KnowledgeIndexStore = {
    document: async () => doc, hasBatch: async () => false,
    saveBatch: async () => { writes++; }, complete: async () => { writes++; },
  };
  await assert.rejects(indexDocument(store, { embed: async () => { throw new Error("Provider unavailable"); } },
    doc.id, (_key, task) => task()));
  assert.equal(writes, 0);
});

test("queued indexing delegates batches to Inngest and publishes after they finish", async () => {
  const doc: RagDocument = { ...prepareDocument(source(), 24), status: "pending", eventId: "queued-test",
    dispatchedAt: null, indexedAt: null, error: null };
  const starts: number[] = [];
  let published = false;
  const store: KnowledgeIndexStore = {
    document: async () => doc,
    hasBatch: async () => { throw new Error("Coordinator must delegate batch checks"); },
    saveBatch: async () => { throw new Error("Coordinator must delegate embedding writes"); },
    complete: async (_id, count) => {
      assert.equal(starts.length, Math.ceil(count / 16)); published = true;
    },
  };
  await indexDocument(store, { embed: async () => { throw new Error("No embeddings outside the batch queue"); } },
    doc.id, (_name, work) => work(), async start => { starts.push(start); });
  assert.ok(published);
  assert.deepEqual(starts, [0, 16]);
});
