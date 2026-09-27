import { neon } from "@neondatabase/serverless";
import { eq, sql as expression } from "drizzle-orm";
import { getDb } from "../src/db/client.ts";
import { civicRagDocuments } from "../src/db/schema.ts";
import { loadEnv } from "../src/config/env.ts";
import { inngest } from "../src/inngest/index.ts";
import { dispatchRag } from "../src/inngest/rag.ts";
import { ragRuntime } from "../src/modules/civic/rag-runtime.ts";
import { publicUrl } from "../src/modules/civic/providers.ts";
import type { ExtractedSource } from "../src/modules/civic/graph.ts";
import { voyageEmbedder } from "../src/modules/civic/embeddings.ts";

async function main() {
  const env = loadEnv();
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const db = neon(env.DATABASE_URL);
  const [command = "status", ...args] = process.argv.slice(2);
  if (command === "probe") {
    const extension = await db`select extversion from pg_extension where extname='vector'`;
    console.log({ pgvector: extension[0]?.extversion ?? "not-enabled" });
    if (!env.AI_GATEWAY_API_KEY) throw new Error("AI_GATEWAY_API_KEY is required");
    const vectors = await voyageEmbedder(env.AI_GATEWAY_API_KEY).embed(["Public document retrieval connectivity check."], "document");
    console.log({ gatewayEmbeddingModel: env.AI_GATEWAY_EMBEDDING_MODEL, dimensions: vectors[0].length });
    return;
  }
  if (command === "status") {
    console.log(await db`select status,count(*)::int as documents from civic_rag_documents group by status`);
    console.log(await db`select count(*)::int as chunks from civic_rag_chunks`);
    return;
  }
  const runtime = ragRuntime();
  if (!runtime) throw new Error("Set RAG_ENABLED=true after db:rag:setup");
  if (command === "backfill") {
    const rows = await db`select payload from civic_source_cache where expires_at>now() order by expires_at desc limit 100`;
    let queued = 0;
    for (const row of rows) {
      const source = row.payload as ExtractedSource;
      if (source.extractionStatus === "failed") continue;
      await publicUrl(source.finalUrl ?? source.url);
      await runtime.store.remember(source);
      queued++;
    }
    await dispatchRag(inngest);
    console.log({ freshCachedSourcesSaved: queued });
  } else if (command === "retry-failed" || command === "retry-pending") {
    const retried = await getDb().update(civicRagDocuments).set({
      status: "pending", eventId: expression`gen_random_uuid()`, dispatchedAt: null, error: null,
    }).where(eq(civicRagDocuments.status, command === "retry-failed" ? "failed" : "pending")).returning({ id: civicRagDocuments.id });
    await dispatchRag(inngest);
    console.log({ retried: retried.length });
  } else if (command === "search") {
    const result = await runtime.store.search(args.join(" "));
    console.log(JSON.stringify({ matches: result.matches, sources: result.sources.map(source => ({
      id: source.id, title: source.title, url: source.finalUrl ?? source.url,
    })) }, null, 2));
  } else if (command === "ingest") {
    const url = await publicUrl(args[0] ?? "");
    await inngest.send({ name: "civic/rag.url.requested", data: { url } });
    console.log("Public URL queued in Inngest for cached extraction and indexing.");
  } else throw new Error("Use status, probe, backfill, retry-failed, retry-pending, search <query>, or ingest <public-url>");
}

main().catch(error => {
  // Provider errors may carry credentials in request metadata: never dump them.
  console.error("RAG command failed", { errorName: error instanceof Error ? error.name : "UnknownError" });
  process.exitCode = 1;
});
