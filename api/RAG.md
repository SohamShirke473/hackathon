# PostgreSQL RAG

The existing research agent can search cached public source passages using `searchKnowledge`. Embeddings use `voyage/voyage-4-lite` through AI Gateway with 1,024 dimensions. The reasoning model remains independently configured by `AI_GATEWAY_MODEL`.

## Setup

From the repository root:

```powershell
npm run db:rag:setup -w api
```

This additive, repeatable setup requires pgvector to be enabled already. It checks existing RAG table shapes and vector dimensions before creating missing tables/indexes. It does not execute the historical migration that drops Todos. Do not substitute `db:push` or the historical `db:migrate` for this setup.

Set these in the private `api/.env`, then restart the API:

```dotenv
RAG_ENABLED=true
AI_GATEWAY_EMBEDDING_MODEL=voyage/voyage-4-lite
RAG_TOP_K=8
RAG_MIN_SIMILARITY=0.5
RAG_MAX_LOOKUPS=3
SOURCE_CACHE_TTL_HOURS=24
```

Use the existing `AI_GATEWAY_API_KEY`; a separate Voyage key in the application is not required. The Gateway account must have access to the embedding model. The model and dimension are deliberately fixed for this index; changing embedding strategies requires a new index version and re-indexing.

Keep the API and Inngest running. Existing fresh URL-cache entries can be queued once:

```powershell
npm run rag -w api -- backfill
npm run rag -w api -- status
npm run rag -w api -- search "Mumbai passport police verification documents"
```

`backfill` reads at most 100 fresh cache entries per invocation. It never copies user queries, intake answers or generated graphs into the shared knowledge base. Normal research automatically saves new extracted public sources for indexing. To intentionally add a public page:

```powershell
npm run rag -w api -- ingest "https://www.passportindia.gov.in/psp/FaqPoliceVerification"
```

This queues extraction through Inngest, subject to the same public-URL checks and cache policy as research. It does not scrape synchronously in the CLI. There is no unauthenticated HTTP ingestion endpoint.

## Storage and caching

| Table | Purpose |
|---|---|
| `civic_source_cache` | Existing extraction cache, keyed by normalized URL and parser configuration; default TTL 24 hours |
| `civic_rag_documents` | URL, complete saved extraction payload, source version, fetched/expiry times, model, indexing status and durable dispatch record |
| `civic_rag_chunks` | Exact source passages, passage IDs, ordinal and `vector(1024)` embedding; cosine HNSW index |

Sources retain the existing maximum of 40,000 stored characters and configured PDF page limit. Truncated sources remain marked partial. This feature indexes the whole **saved extraction**, not necessarily the whole original document. Search results include passages from beyond the old model-facing prefix window.

Unchanged source versions retain embeddings. A fresh extraction updates freshness without charging for the same document again. Changed content creates a new version. Search excludes expired documents and older versions of a URL once a newer version has been fetched, including while the new version is indexing. A fetch timestamp does not prove that a published government rule is current.

## Inngest execution

1. Extraction saves the URL cache and a pending RAG document in PostgreSQL.
2. The API dispatcher sends pending document IDs every five seconds. An Inngest cron function also checks the outbox every minute. Both use the same persisted event ID to deduplicate delivery.
3. `civic-rag-index` coordinates the document with checkpointed steps and invokes `civic-rag-embed-batch` for batches of at most 16 passages.
4. The batch function embeds via Gateway and saves vectors. Persisted batches are reused after retries. A crash between provider response and database commit may require repeating that embedding call.
5. Only a complete document is marked `ready` and made searchable.

The observed Gateway account limit was five Voyage requests/minute. Indexing is throttled to one batch start per 20 seconds, with concurrency one, leaving some capacity for query embeddings. Rate-limit responses request a 65-second Inngest retry delay. Simultaneous interactive queries can still hit the shared provider limit; the research worker then continues with web research. Queued backfills may therefore take several minutes.

The PostgreSQL pending records provide durable dispatch; Inngest is the execution queue. Event payloads contain document IDs, not full source bodies or user answers.

After resolving a provider/configuration failure:

```powershell
npm run rag -w api -- retry-failed
```

If a development server restart or disabled worker left old jobs pending with acknowledged delivery, explicitly requeue them with `retry-pending`. This can enqueue duplicate coordinator runs, but per-document concurrency and persisted-batch checks prevent duplicate vector rows and reuse completed work. Do not run it repeatedly while a healthy backfill is progressing.

## Research integration

New generate/revise runs perform one initial RAG lookup using the confirmed brief. A hit skips speculative initial web requests, then lets the research model judge coverage and use web tools for gaps. A miss or retrieval failure follows the existing Exa/Firecrawl path.

The agent may make up to three RAG lookups total, including the initial lookup. These are separate from the existing web-search/URL limits; model-requested lookups still consume ordinary research turns. Finalisation cannot retrieve. Intake and saved-plan follow-up answers do not search shared RAG.

Retrieved source versions are saved on the user's run before synthesis. Their matching passage IDs are prioritized in model context and undergo the same exact-quotation, graph and semantic-grounding checks as web sources. Vector similarity is not treated as confidence in a legal rule. Jurisdiction and applicability are checked by the agent; this first version has no verified jurisdiction metadata filter or keyword/vector hybrid ranking.

## Checks and limits

Run `npm run typecheck -w api`, `npm run lint -w api`, `npm run build -w api`, and `npm test -w api`. Tests cover bounded retrieval, web fallback, replay, citation preservation, vector dimensions, incomplete indexing and batch recovery. `npm run rag -w api -- probe` performs a real database/embedding connectivity check with a short synthetic input; it makes one provider request.

Live verification during implementation confirmed pgvector 0.8.6, 1,024-dimensional Gateway embeddings, Inngest indexing, and vector search returning saved Passport India passages. This is infrastructure/retrieval verification; it is not official validation of civic guidance or a new end-to-end user-account acceptance run.

References: [Drizzle vector similarity](https://orm.drizzle.team/docs/guides/vector-similarity-search), [Voyage through AI Gateway](https://vercel.com/ai-gateway/models/voyage-4-lite/faq), [Inngest event delivery](https://www.inngest.com/docs/events).
