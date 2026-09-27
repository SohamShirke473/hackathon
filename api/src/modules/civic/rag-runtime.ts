import { loadEnv } from "../../config/env.ts";
import { getDb } from "../../db/client.ts";
import { voyageEmbedder } from "./embeddings.ts";
import { PgKnowledge } from "./rag.ts";

export function ragRuntime() {
  const env = loadEnv();
  if (!env.RAG_ENABLED) return null;
  if (!env.DATABASE_URL || !env.AI_GATEWAY_API_KEY) {
    throw new Error("RAG requires DATABASE_URL and AI_GATEWAY_API_KEY");
  }
  const embedder = voyageEmbedder(env.AI_GATEWAY_API_KEY);
  return {
    embedder,
    store: new PgKnowledge(getDb(), embedder, {
      topK: env.RAG_TOP_K, minSimilarity: env.RAG_MIN_SIMILARITY, ttlHours: env.SOURCE_CACHE_TTL_HOURS,
    }),
  };
}
