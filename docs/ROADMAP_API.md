# Non-AI roadmap API

Five authenticated endpoints are implemented. The existing TODO application is preserved.

| Method | Route | Result |
|---|---|---|
| POST | `/api/roadmaps` | Create and save a server-evaluated roadmap (201). |
| GET | `/api/roadmaps?page=1&limit=20` | List your roadmaps using the template's `{ data, meta }` pagination. |
| GET | `/api/roadmaps/:id` | Load your roadmap and latest 100 messages. |
| PATCH | `/api/roadmaps/:id/progress` | Change an answer, document declaration or completion; recalculate progress. |
| DELETE | `/api/roadmaps/:id` | Delete your roadmap and its messages (204). |

The AI resolve and chat POST endpoints are intentionally not implemented. There are no public source-write, graph-write or message-write routes. `content` and `messages` tables are ready for those later integrations.

## Setup

1. Run `npm ci` from the repository root.
2. Configure `api/.env` using `api/.env.example` with your development Neon database and Clerk keys.
3. Apply the checked-in migrations to that development database with `npm run db:migrate`. Existing databases created using `db:push` without migration history must be reconciled first; do not blindly replay the initial TODO migration against an existing table.
4. For the fictional API demo only, set `ENABLE_DEMO_ROADMAPS=true` and `NODE_ENV=development` in `api/.env`.
5. Start with `npm run dev:api`. Use a valid Clerk session cookie or bearer token.

The migration adds `plans`, `messages`, `content`, indexes and the message role enum. It does not alter/delete `todos`. No live database migration was performed during implementation.

## Supported data

No real government workflow has been approved or bundled. `proc_demo_v1` is a clearly labelled synthetic fixture, available only with explicit opt-in outside production. Without a registered real definition or the development opt-in, creating a roadmap returns 404. All other persistence routes operate on the owner's existing saved plans.

Add reviewed definitions to `api/src/modules/knowledge/knowledge.registry.ts` when the team has checked the source rules. Each version ID must be unique and immutable. The parser validates references, required evidence, question/condition types, dependency edges and cycles. `dataMode: reviewed` requires published status, reviewed nodes and reviewed official supporting evidence. This validation does not replace human source review.

Saved plans include the full definition and evidence snapshot. Progress updates use that saved version rather than a newer registry definition. Do not change evaluator semantics incompatibly without considering existing saved plans.

## Create

```json
{
  "procedureVersionId": "proc_demo_v1",
  "title": "My fictional demo",
  "answers": { "needsExtra": false },
  "declaredRequirementIds": ["req_a"]
}
```

`title` is optional. Answers and declared requirements default to empty. The server obtains ownership from Clerk and generates the graph. Client-supplied owner IDs, graphs, completion, unknown fields and invalid question/requirement IDs are rejected.

The create response has `contractVersion`, `id`, `title`, `revision`, `createdAt`, `updatedAt`, `roadmap`, `messages` and `messagesTruncated`. Creation starts with revision 1, empty completion and empty messages. The shared roadmap contains nodes, groups, evidence, user state and evaluation.

## Progress

```json
{
  "expectedRevision": 1,
  "operation": {
    "type": "set_step_completed",
    "stepId": "step_prepare",
    "completed": true
  }
}
```

Other operations use these shapes inside the same revision-checked request:

```json
{ "type": "set_requirement_available", "requirementId": "req_a", "available": false }
```

```json
{ "type": "set_answer", "questionId": "needsExtra", "value": null }
```

`null` clears an answer. Completion changes are accepted only for applicable actionable steps. A blocked step may still be marked complete because this records user-reported work; the result includes an inconsistency warning. Unticking a prerequisite retains downstream completion, recalculates blockers and does not let inconsistent completion unlock later steps.

PATCH returns the saved-roadmap fields and recalculated `roadmap`, without fetching chat history again. Keep existing messages in the frontend or reload GET. The revision increases atomically. Two updates at the same revision cannot both succeed; the loser gets 409 and must reload. A missing or another user's plan returns 404.

## Messages and deletion

GET includes message objects with `id`, `planId`, `role`, `content`, `sourceCitations` and `createdAt`. History is limited to the newest 100 messages and returned in chronological order with ID as a stable tie-breaker. `messagesTruncated` indicates omitted older history. Pagination for older messages can be added with chat if needed.

DELETE requires a JSON body containing the current revision:

```json
{ "expectedRevision": 2 }
```

Successful deletion returns no body. The database cascades deletion to messages. Repeated deletion returns 404. A stale revision returns 409. Content source rows are unaffected.

## Errors and checks

Reuse the template's JSON errors: `{ message, details? }`. Invalid input returns 400, missing Clerk authentication 401, inaccessible records 404, and stale revisions 409. JSON request validation is strict.

```text
npm run typecheck
npm run lint
npm run test -w api
npm run build
```

Tests use PGlite's local PostgreSQL engine, the actual migration and repository, and HTTP requests to the router with explicit test-only identities. They cover CRUD, ownership, message retrieval/cascading deletion, stale/concurrent writes, input validation and the shared graph scenarios. They do not contact Neon, Clerk or an AI provider. Live Clerk sign-in and a hosted Neon deployment still need the team's configured environment.

See `api/requests/roadmaps.http` for sample requests. Keep bearer tokens local and out of commits. Verify each changed code file compiles/typechecks before moving to the next during follow-up edits.
