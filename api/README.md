# Civic research backend

Express + Neon/PostgreSQL + Clerk + Vercel AI SDK + Inngest. Exa discovers sources; Firecrawl extracts content. The result is a validated, cited JSON roadmap. No knowledge-graph service is required or implemented.

## Setup

1. Install root dependencies with `npm ci` (Node 22.22+ or Node 24 recommended for this repository).
2. Copy `api/.env.example` to `api/.env`. Supply database, Clerk, model (Gateway default, optional NIM switch), Exa and Firecrawl credentials privately. All AI modes use the shared model factory: `AI_GATEWAY_MODEL=openai/gpt-5-nano` by default. NIM settings are inactive unless `MODEL_PROVIDER=nim`; no automatic provider fallback occurs.
3. From the root, run `npm run db:civic:setup -w api`. It preserves existing data and seeds 13 source entries, including PARIVESH. This setup has not yet been run against the live database.
4. Run `npm run dev -w api` and, separately, `npx inngest-cli@latest dev -u http://127.0.0.1:3000/api/inngest` for local Inngest execution.
5. Use a Clerk session bearer token for `/api/plans` and its nested routes. See [AUTHENTICATION.md](./AUTHENTICATION.md).

The API is documented in the root [openapi.json](../openapi.json) and [openapi.yaml](../openapi.yaml). After changing schemas, `npm run contracts:generate -w api` regenerates only backend contract types and runtime schemas. Keep JSON/YAML synchronized separately.

## Data and execution

Optional PostgreSQL RAG uses `voyage/voyage-4-lite` embeddings through AI Gateway, exact passage citations and Inngest indexing. See [RAG setup, caching and operations](./RAG.md). This adds a separate embedding model; generation continues using the shared reasoning model.

`civic_plan_runtime` is a bounded JSONB aggregate for atomic plan/run/event/state/message/snapshot commits using optimistic revisions. It synchronizes with the existing `plans` table. Source registry and extraction cache are separate tables. Legacy plans are preserved but not silently imported as verified civic data. Histories are capped at 40 runs/plan, 100 replay events/run and 8 MB/plan; normalize history storage and implement SQL pagination before large-scale use.

**Do not blindly run historical `db:migrate`: migration 0001 drops Todos.** The additive `db:civic:setup` applies `0002_civic_runtime.sql` idempotently without rewriting historical migration records. Reconcile the database's existing migration history before returning to general migration commands.

Research acceptance persists a run before dispatching a stable Inngest event. Each model turn and external extraction has a checkpoint. Browser disconnect does not cancel a run; explicit cancellation prevents later tool checkpoints/commits. SSE events are replayable, with a saved-resource recovery path for expired cursors. Doubled default budgets are six searches, eight URLs, twelve PDF pages/URL, 24,000 model-facing characters/source and sixteen ordinary turns shared by intake and research (one plus fifteen), followed by four finalisation turns without further retrieval. Extraction concurrency remains two. Initial searches/extractions count toward those limits. Existing source-grounding verification calls are additional to the ordinary-turn limit; these are not exact monetary/token spending caps.

Set `RESEARCH_MAX_SEARCHES` (1–12), `RESEARCH_MAX_EXTRACT_URLS` (1–12), `RESEARCH_MAX_TURNS` (1–20), `RESEARCH_MAX_PDF_PAGES` (1–20), or `MODEL_SOURCE_CHARS` (2000–40000; default 24000) in the API environment and restart the API/worker to override the defaults. The model receives the configured search, URL and turn limits. These limits bound research work, not a monetary balance: increasing them can increase runtime and provider usage, and does not add provider credits. The two-URL extraction batch limit is unchanged.

Source text is untrusted input. Excerpts must match saved versions. The model's graph undergoes structural validation, a second model grounding check, and server-side readiness evaluation. Outputs remain unreviewed research; semantic checks are not official verification. Unknown/partial facts remain visible. User completion and document availability are explicit state operations.

## Q&A before research

Create a draft, submit `intent: intake` through chat, then wait for `intake_ready`. Intake uses the shared model once, without a registry lookup or retrieval, and saves up to five questions under `Plan.intake`. A reserved intake call is not repeated after a worker interruption; ordinary failures use a deterministic context form.

Save answers through `PATCH /api/plans/:planId/intake` using `{ requestId, expectedRevision, operation }`. Operations are `set_answer` with `{ questionId, answer: { status: "answered", value } }` or `{ status: "unknown" }`, `set_additional_context` with `value`, and `confirm`. Every question must be answered or explicitly unknown before confirmation. Edits invalidate confirmation. `generate` requires confirmed intake and snapshots the brief and consumed turn count onto the job. The original query is retained; both automatic search and model input use the enriched brief. No AI call rewrites the brief.

Legacy ready plans keep working. New generation requests for old drafts require intake; already accepted legacy jobs may finish without a brief. Intake metadata is additive JSONB, with no new SQL table/migration. List responses omit intake data. Cancelled/deleted jobs cannot commit later results.

After research the frontend opens the graph and final summary directly. Two extracts no longer force early finalisation: the research agent can seek missing procedural and dependency evidence, then finish early with compact `submitFindings` when ready. Repeated extraction requests, text-only completion with saved sources, and exhausted ordinary turns trigger synthesis. The worker allows up to `RESEARCH_FINALISATION_TURNS` synthesis attempts within the total turn allowance. An unconnected multi-step findings graph gets one bounded connection-repair attempt when turns remain. The server constructs IDs, source metadata and graph fields, validates exact quotations and dependencies, and checks semantic grounding with the shared model. Unsupported connections stay absent and missing details remain unknown.

Text-only completion cannot discard readable sources during generation. If synthesis/grounding fails, the server saves a clearly labelled source-review graph containing exact extracts, no invented procedure steps or dependencies, and `SOURCE_REVIEW_ONLY`/`MISSING_EVIDENCE` warnings. No-graph completion remains possible when no readable source exists. Retrying an unchanged confirmed brief after `insufficient_evidence` reuses extracts from the latest matching attempt if retrieved within the past 24 hours; changed briefs trigger fresh research. Synthesis branch inputs are checkpointed for deterministic Inngest replay.

Synthesis receives stable, bounded source passages and cites `sourceId` plus `passageId`; the server inserts the exact original quotation. Legacy exact-excerpt citations remain supported. Unknown or cross-source passage IDs are rejected. If citation filtering removes steps, `CITATIONS_DROPPED` explains the loss. A one-step or citation-reduced result gets one bounded coverage-repair attempt when turns remain. The best semantically verified partial candidate is retained if that repair fails; no minimum node count is enforced by inventing content.

The configured Gateway GPT-5 nano uses `reasoning: low` across AI modes, leaving the existing output limits unchanged. This uses the [AI Gateway reasoning option](https://vercel.com/docs/ai-gateway/models-and-providers/reasoning), supported by the live model catalog. Revising a source-review-only graph reuses its recent saved extracts. The frontend presents the saved final research summary above the graph.

## Validation

From the root:

```powershell
npm run typecheck -w api
npm run lint -w api
npm run build -w api
npm test -w api
```

Automated tests cover intake, its shared budget, the civic API operations, dependency/fee calculations, checkpoint replay, failure handling, and real Clerk middleware with ephemeral signed tokens. Provider/database tests use explicit doubles; no real passport procedure is hard-coded into fixtures.

For a separate live provider check, explicitly use `AUTH_MODE=local-test` on loopback and run `npm run test:live -w api` against the running API/Inngest services. The initial query is "How can I get my passport police verified?". Intake runs before research; supply explicit fictional QA answers by question ID through `LIVE_TEST_INTAKE_ANSWERS` (missing answers become unknown). `LIVE_TEST_OPERATIONS` remains available for any later clarification state operations. Only a `passed` result in `api/artifacts/live-smoke.json` means live acceptance succeeded. Live PostgreSQL/Exa/Firecrawl/NIM/Inngest acceptance and live Clerk-account validation remain unverified.

The frontend and its mock implement the same intake/review/direct-graph flow. See `web/test/intake-preview.html` for loopback-only UI verification with `VITE_USE_MOCK_API=true`. Verify each code file compiles after subsequent changes before moving to the next file.
