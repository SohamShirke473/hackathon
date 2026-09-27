import { RetryAfterError, type Inngest } from "inngest";
import { z } from "zod";
import { ragRuntime } from "../modules/civic/rag-runtime.ts";
import { indexDocument } from "../modules/civic/rag.ts";
import { loadEnv } from "../config/env.ts";
import { WebRetrieval } from "../modules/civic/providers.ts";
import { EMBEDDING_BATCH_SIZE, EmbeddingRateLimitError } from "../modules/civic/embeddings.ts";
import { sourcePassages } from "../modules/civic/findings.ts";

const indexEvent = z.object({ documentId: z.string().min(1).max(128) });
const eventFor = (doc: { id: string; eventId: string }) => ({
  id: `rag-index-${doc.eventId}`, name: "civic/rag.index.requested", data: { documentId: doc.id },
});

/** The database is an outbox, not a second execution queue. Only Inngest embeds documents. */
export async function dispatchRag(client: Inngest) {
  const runtime = ragRuntime();
  if (!runtime) return;
  for (const doc of await runtime.store.pending()) {
    await client.send(eventFor(doc));
    await runtime.store.dispatched(doc.id, doc.eventId);
  }
}

export function ragFunctions(client: Inngest) {
  const embedBatch = client.createFunction({
    id: "civic-rag-embed-batch", triggers: [{ event: "civic/rag.batch.requested" }],
    retries: 5, concurrency: { limit: 1 },
    // This team's live Voyage limit is 5 RPM. Reserve capacity for interactive query embeddings.
    throttle: { limit: 1, period: "20s", burst: 1 },
  }, async ({ event, step }) => {
    const { documentId, start } = indexEvent.extend({ start: z.number().int().min(0).max(1000) }).parse(event.data);
    const runtime = ragRuntime();
    if (!runtime) throw new Error("RAG disabled while indexing was queued");
    return step.run("embed-and-save", async () => {
      const doc = await runtime.store.document(documentId);
      if (!doc) throw new Error("RAG document no longer exists");
      const batch = sourcePassages(doc.source).map((p, ordinal) => ({ ...p, ordinal })).slice(start, start + EMBEDDING_BATCH_SIZE);
      if (!batch.length) throw new Error("Invalid RAG batch offset");
      if (await runtime.store.hasBatch(documentId, batch)) return { cached: true };
      try {
        const embeddings = await runtime.embedder.embed(batch.map(p => `${doc.source.title.slice(0, 300)}\n\n${p.text}`), "document");
        await runtime.store.saveBatch(documentId, batch, embeddings);
        return { saved: batch.length };
      } catch (error) {
        if (error instanceof EmbeddingRateLimitError) throw new RetryAfterError("Voyage rate limit; retrying the saved batch", "65s");
        throw new Error("RAG batch failed; stored source content is preserved");
      }
    });
  });
  return [
    embedBatch,
    client.createFunction({
      id: "civic-rag-url", triggers: [{ event: "civic/rag.url.requested" }], retries: 2,
      concurrency: [{ limit: 2 }, { limit: 1, key: "event.data.url" }],
    }, async ({ event, step }) => {
      const { url } = z.object({ url: z.string().url().max(4000) }).parse(event.data);
      const env = loadEnv();
      const runtime = ragRuntime();
      if (!runtime) return { queued: false, reason: "disabled" };
      await step.run("extract-and-persist", () => new WebRetrieval({
        firecrawlKey: env.FIRECRAWL_API_KEY, databaseUrl: env.DATABASE_URL,
        maxPdfPages: env.RESEARCH_MAX_PDF_PAGES, cacheTtlHours: env.SOURCE_CACHE_TTL_HOURS,
        knowledge: runtime.store,
      }).extract(url, AbortSignal.timeout(60_000)));
      const pending = await step.run("pending-documents", () => runtime.store.pending());
      if (pending.length) {
        await step.sendEvent("queue-indexing", pending.map(eventFor));
        await step.run("acknowledge-dispatch", async () => {
          for (const doc of pending) await runtime.store.dispatched(doc.id, doc.eventId);
        });
      }
      return { queued: true };
    }),
    client.createFunction({
      id: "civic-rag-index", triggers: [{ event: "civic/rag.index.requested" }], retries: 3,
      concurrency: [{ limit: 2 }, { limit: 1, key: "event.data.documentId" }],
      onFailure: async ({ event }) => {
        const { documentId } = indexEvent.parse(event.data.event.data);
        await ragRuntime()?.store.failed(documentId);
      },
    }, async ({ event, step }) => {
      const { documentId } = indexEvent.parse(event.data);
      const runtime = ragRuntime();
      if (!runtime) return { indexed: false, reason: "disabled" };
      return indexDocument(runtime.store, runtime.embedder, documentId,
        async <T>(name: string, work: () => Promise<T>) => (await step.run(name, work)) as T,
        start => step.invoke(`index-batch-${start}`, { function: embedBatch, data: { documentId, start } }));
    }),
    client.createFunction({
      id: "civic-rag-dispatch", triggers: [{ cron: "*/1 * * * *" }],
      retries: 2, concurrency: { limit: 1 },
    }, async ({ step }) => {
      const runtime = ragRuntime();
      if (!runtime) return { queued: 0 };
      const pending = await step.run("pending-documents", () => runtime.store.pending());
      if (pending.length) {
        await step.sendEvent("queue-indexing", pending.map(eventFor));
        await step.run("acknowledge-dispatch", async () => {
          for (const doc of pending) await runtime.store.dispatched(doc.id, doc.eventId);
        });
      }
      return { queued: pending.length };
    }),
  ];
}
