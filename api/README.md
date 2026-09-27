# Civic research backend

Express + Neon/PostgreSQL + Clerk + Vercel AI SDK + Inngest. Exa discovers sources; Firecrawl extracts content. The result is a validated, cited JSON roadmap. No knowledge-graph service is required or implemented.

## Setup

1. Install root dependencies with `npm ci` (Node 22.22+ or Node 24 recommended for this repository).
2. Copy `api/.env.example` to `api/.env`. Supply database, Clerk, model (Gateway default, NIM fallback), Exa and Firecrawl credentials privately. Verify that `AI_GATEWAY_MODEL` (default `openai/gpt-oss-safeguard-20b`) is available to your account and supports tool calls. NIM fallbacks are listed in `.env.example`.
3. From the root, run `npm run db:civic:setup -w api`. It preserves existing data and seeds 13 source entries, including PARIVESH. This setup has not yet been run against the live database.
4. Run `npm run dev -w api` and, separately, `npx inngest-cli@latest dev -u http://127.0.0.1:3000/api/inngest` for local Inngest execution.
5. Use a Clerk session bearer token for `/api/plans` and its nested routes. See [AUTHENTICATION.md](./AUTHENTICATION.md).

The API is documented in the root [openapi.json](../openapi.json) and [openapi.yaml](../openapi.yaml). After changing schemas, `npm run contracts:generate -w api` regenerates only backend contract types and runtime schemas. Keep JSON/YAML synchronized separately.

## Data and execution

`civic_plan_runtime` is a bounded JSONB aggregate for atomic plan/run/event/state/message/snapshot commits using optimistic revisions. It synchronizes with the existing `plans` table. Source registry and extraction cache are separate tables. Legacy plans are preserved but not silently imported as verified civic data. Histories are capped at 40 runs/plan, 100 replay events/run and 8 MB/plan; normalize history storage and implement SQL pagination before large-scale use.

**Do not blindly run historical `db:migrate`: migration 0001 drops Todos.** The additive `db:civic:setup` applies `0002_civic_runtime.sql` idempotently without rewriting historical migration records. Reconcile the database's existing migration history before returning to general migration commands.

Research acceptance persists a run before dispatching a stable Inngest event. Each model turn and external extraction has a checkpoint. Browser disconnect does not cancel a run; explicit cancellation prevents later tool checkpoints/commits. SSE events are replayable, with a saved-resource recovery path for expired cursors. Current budgets are three searches, four URLs, two simultaneous extractions, six PDF pages/URL and eight model turns from worker activation (all overridable via RESEARCH_MAX_* / MODEL_SOURCE_CHARS).

Source text is untrusted input. Excerpts must match saved versions. The model's graph undergoes structural validation, a second model grounding check, and server-side readiness evaluation. Outputs remain unreviewed research; semantic checks are not official verification. Unknown/partial facts remain visible. User completion and document availability are explicit state operations.

## Validation

From the root:

```powershell
npm run typecheck -w api
npm run lint -w api
npm run build -w api
npm test -w api
```

Nine test groups cover the 19 API operations, dependency/fee calculations, checkpoint replay, failure handling, and real Clerk middleware with ephemeral signed tokens. Provider/database tests use explicit doubles; no real passport procedure is hard-coded into fixtures.

For a separate live provider check, explicitly use `AUTH_MODE=local-test` on loopback and run `npm run test:live -w api` against the running API/Inngest services. The initial query is "How can I get my passport police verified?". Missing context produces clarification; supply explicit fictional QA answers through `LIVE_TEST_OPERATIONS` to test a full graph. Only a `passed` result in `api/artifacts/live-smoke.json` means live acceptance succeeded. Live PostgreSQL/Exa/Firecrawl/NIM/Inngest acceptance and live Clerk-account validation remain unverified.

The frontend is maintained separately. This backend commit does not modify frontend files or dependencies. Verify each backend file compiles after subsequent changes before moving to the next file.
