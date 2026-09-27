import { createGateway, embedMany } from "ai";

export const EMBEDDING_MODEL = "voyage/voyage-4-lite";
export const EMBEDDING_DIMENSIONS = 1024;
export const EMBEDDING_BATCH_SIZE = 16;
// Include the passage/embedding strategy in document IDs so incompatible indexes never mix.
export const RAG_INDEX_VERSION = "passages-v1-voyage4-1024";

export interface Embedder {
  embed(values: string[], inputType: "query" | "document", signal?: AbortSignal): Promise<number[][]>;
}
export class EmbeddingRateLimitError extends Error {
  constructor() { super("Embedding provider rate limit reached"); this.name = "EmbeddingRateLimitError"; }
}

export function validateEmbeddings(vectors: number[][], expected: number) {
  if (vectors.length !== expected || vectors.some(vector =>
    vector.length !== EMBEDDING_DIMENSIONS || vector.some(value => !Number.isFinite(value)) ||
    !vector.some(value => value !== 0))) {
    throw new Error("Embedding response has an invalid count, dimension or value");
  }
  return vectors;
}

export function voyageEmbedder(apiKey: string): Embedder {
  const model = createGateway({ apiKey }).embeddingModel(EMBEDDING_MODEL);
  return {
    async embed(values, inputType, signal) {
      if (!values.length || values.length > EMBEDDING_BATCH_SIZE ||
          values.some(value => !value.trim() || value.length > 4000)) {
        throw new Error("Embedding input exceeds the bounded batch or passage limit");
      }
      const result = await embedMany({
        model,
        values,
        providerOptions: { voyage: { inputType, outputDimension: EMBEDDING_DIMENSIONS } },
        maxRetries: 0, // Inngest retries indexing; retrieval failures fall back to web research.
        maxParallelCalls: 1,
        abortSignal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(30_000)])
          : AbortSignal.timeout(30_000),
      }).catch((error: unknown) => {
        const issue = error as { name?: string; statusCode?: number };
        if (issue.statusCode === 429 || issue.name?.includes("RateLimit")) throw new EmbeddingRateLimitError();
        // Do not serialize provider request bodies or authentication metadata into job errors.
        throw new Error("AI Gateway embedding request failed");
      });
      return validateEmbeddings(result.embeddings, values.length);
    },
  };
}
