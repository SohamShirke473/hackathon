# Q&A before research: technical implementation plan

Status: **Approved by Razeen and implemented locally on 27 September 2026.** See [implementation and verification report](artifacts/intake-qa/README.md). The technical sections below preserve the reviewed design; their future-tense wording describes the approved implementation scope.

Prepared: 27 September 2026  
Repository: `SohamShirke473/hackathon`  
Target checkout: `C:\Razeen\TE Internal Hackathon\hackathon`  
Inspected base: `main`, commit `9b4014c`, plus the uncommitted budget changes listed below.

## 1. Objective and review boundary

Collect the user's context before searching, build a more precise research brief, and open the resulting graph immediately after research completes.

Target flow:

```text
Original query
    -> Generate a short set of contextual questions
    -> User answers or selects "Not sure"
    -> Show an editable factual summary
    -> User selects "Build my roadmap"
    -> Research with the original budget
    -> Validate and save the graph
    -> Open the graph directly, including unresolved details
```

Razeen approved implementation with “go ahed make it”. Application changes and local verification are complete. No deployment, migration, push, or live paid provider check was performed.

### Planning baseline (historical)

The previous turn already changed six tracked files to increase defaults to 6 searches, 8 URLs and 16 research turns. Those edits are still local and uncommitted. They have **not** been reverted by writing this plan.

After approval, selectively restore the original defaults in `api/src/config/env.ts`, align `api/.env.example` and `api/README.md`, and revise the related worker, agent and test edits. Keep the useful improvements that make configured limits consistent between the worker and model. Do not reset whole files or discard intervening work.

Leave `C:\Razeen\TE Internal Hackathon\hackathon-main` untouched; it contains separate uncommitted work.

Configuration update after the initial plan: the user authorized adding supplied settings to the Git-ignored `api/.env`. The file now selects AI Gateway with `openai/gpt-5-nano` and explicitly sets the original 3-search, 4-URL, 8-turn limits. These local overrides prevent the earlier increased code defaults from taking effect when this environment file is loaded. Restoring the tracked defaults remains an implementation task after approval. Credential values are stored only in the ignored local environment file and are deliberately omitted from this document.

### One model for every AI task

Use the same configured model for intake/question generation, research, graph synthesis and repair, claim verification, follow-up answers, and source simplification:

```dotenv
MODEL_PROVIDER=gateway
AI_GATEWAY_MODEL=openai/gpt-5-nano
```

Route every mode through the existing `researchModel()` factory in `api/src/common/ai/index.ts`. Existing research, verification and simplification already use that factory; the planned intake mode must use it too. Do not introduce a separate intake or verifier model, task-specific model override, or automatic cross-provider fallback. Different task prompts, tools and output limits do not mean different models. Brief assembly remains deterministic code with no AI call.

The user's `NIM_MODEL=openai/gpt-oss-20b` setting is retained as inactive configuration while `MODEL_PROVIDER=gateway`. It is used only if the user explicitly switches the shared provider to NIM. Such a switch must apply uniformly to every AI mode. Exa and Firecrawl remain retrieval services, not alternative language models.

Locally verified: supplied settings are present, the environment passes `loadEnv()` validation, the shared factory resolves `openai/gpt-5-nano`, the effective retrieval/ordinary-turn limits are 3/4/8, and `api/.env` is ignored and untracked. No network call was made to verify credentials, provider model availability, or database access.

## 2. Budget: no increase

The proposal uses the original research limits. The earlier suggestion of a separate extra intake call is superseded by the accounting below.

| Resource | Proposed limit | Accounting |
|---|---:|---|
| Search requests | 3 | Includes automatic initial searches |
| Extracted URLs | 4 | Includes initial extraction and failed attempts |
| URLs in one extraction call | 2 | Unchanged |
| PDF pages per URL | 6 | Unchanged |
| Source text supplied to model | 12,000 characters/source | Unchanged |
| Ordinary model turns | 8 total | 1 intake turn + up to 7 research turns |
| Finalisation turns | 2 | Existing allowance; no more search/extraction |
| Research output-token limit | 6,000 per call | Unchanged |
| Intake output-token limit | At most 2,000 | Only a compact question set |

The intake model has no search or extraction tools. Building the brief from answers is deterministic application code and consumes no model turn.

The two finalisation turns remain available for constructing or repairing a graph from gathered evidence. They are not a second research budget.

Existing source-grounding verification calls are additional to the current research-loop allowance. This plan does not expand their per-call token limit or add a new verification layer. Consequently, these are operation limits, **not an exact rupee/token spending guarantee**; a more detailed prompt can still change token consumption, and provider retries can be billable.

Budget settings:

```dotenv
RESEARCH_MAX_SEARCHES=3
RESEARCH_MAX_EXTRACT_URLS=4
RESEARCH_MAX_TURNS=8
RESEARCH_MAX_PDF_PAGES=6
MODEL_SOURCE_CHARS=12000
```

Define `RESEARCH_MAX_TURNS` as the ordinary-turn allowance for one intake/research cycle. Calculate `remainingResearchTurns = max(0, configuredTurns - intakeTurnsUsed)` on the server. A configuration of one turn must remain bounded: intake consumes it, and the workflow can only use its existing finalisation allowance. Document this degraded configuration rather than silently adding turns.

Do not regenerate questions on page refresh, answer edits or duplicate requests. Retrying a completed research attempt is an explicit new user action, just as research retry is today; never restart automatically to evade a limit.

## 3. Verified current behaviour and gaps

| Existing area | Current behaviour | Required change |
|---|---|---|
| `web/src/features/plans/hooks.ts` | `useCreatePlan` saves the plan and immediately submits `intent: generate` | Start intake first |
| `api/src/modules/civic/worker.ts` | Initial searches use `plan.originalQuery` | Use a confirmed, saved brief and concise search query |
| Same worker | Loads source registry before distinguishing most run purposes | Branch into intake before registry/search/extraction |
| `api/src/modules/civic/service.ts` | Answers must refer to graph or run-resolution questions | Store and validate intake answers separately |
| Same service | Graph commit filters answers against known matching questions | Explicitly preserve any valid mapping from intake answers |
| `web/src/routes/plan-page.tsx` | Unanswered graph questions can force the questionnaire | Open a saved graph by default |
| `Questionnaire.tsx` | Reusable sequential questions, but `null` means unanswered | Distinguish deliberate "Not sure" from not answered |
| Worker finalisation | Two closing turns already exist, but a text-only insufficient-evidence result remains possible | Prefer a validated partial graph when evidence supports one |
| `store.ts` | Plan/runtime payload is stored in JSONB using compare-and-swap | Add backward-compatible intake metadata without a new table |

The current API's `Plan.state` is `draft | ready`. Keep that enum and represent intake progress separately, avoiding unnecessary changes to existing plan consumers.

## 4. Intake questions

### Question generation

Use one model call with a dedicated `intake` mode and a single structured-output tool, such as `deliverIntakeQuestions`. Do not reuse the research system prompt or expose research tools in this mode.

Input: original query, explicitly supplied location/role, and any existing saved context. Output: zero to five questions about missing information that materially changes the research scope.

Typical topics:

- Exact service or task when the wording is ambiguous.
- City/state or relevant jurisdiction.
- Current application stage.
- Applicant role, where relevant.
- A task-specific circumstance needed to choose the applicable procedure.

Prefer choice or boolean questions; allow short text where necessary. Every question needs a stable ID, a plain-language reason, an answer type and any permitted choices. Never ask for an Aadhaar/passport number, exact residential address, or identity upload.

Do not infer facts from vague language. Do not ask for facts already explicit in the query. Do not present model-generated legal requirements as question premises. If a candidate fact is extracted from the query for convenience, display it for user confirmation and retain its provenance as user text, not source evidence.

### Unknown answers and failures

Represent each response explicitly as either `{ status: "answered", value }` or `{ status: "unknown" }`. A missing response means the question has not yet been visited. This avoids treating "Not sure" as an endless unanswered requirement.

If the intake call fails or returns invalid output, use a small deterministic form for task description, city/state and application stage. Do not retry with an unbudgeted model call. If no questions are needed, proceed to the review screen, not directly into paid research.

Limit questions to five, choice options to a small bounded list, answer text to 1,000 characters, and assembled brief text to 8,000 characters. Surface validation errors rather than silently truncating meaningful user input. Final schema limits must be identical in API and frontend validation.

## 5. Persisted data model

Add optional `Plan.intake` for backward compatibility. Missing intake on an old record is treated as `null`. Define the new structures in OpenAPI first; the names below are proposed contract names.

```ts
type IntakeAnswer =
  | { status: "answered"; value: string | number | boolean }
  | { status: "unknown" };

type IntakeQuestion = {
  id: string;
  topic: "task" | "location" | "stage" | "role" | "context";
  text: string;
  type: "boolean" | "choice" | "text" | "number";
  options: Array<{ value: string; label: string }>;
  reason: string;
};

type ResearchBrief = {
  version: 1;
  originalQuery: string;
  confirmedContext: Array<{ questionId: string; question: string; value: string | number | boolean }>;
  unknowns: Array<{ questionId: string; question: string }>;
  additionalContext: string;
  searchQuery: string;
  renderedText: string;
};

type PlanIntake = {
  id: string; // Cycle ID; do not derive from mutable answer text.
  status: "preparing" | "questions_ready" | "ready" | "confirmed" | "failed";
  questions: IntakeQuestion[];
  answers: Record<string, IntakeAnswer>;
  additionalContext: string;
  brief: ResearchBrief | null;
  confirmedAt: string | null;
  intakeTurnsUsed: number;
};
```

The server assigns IDs and budget counters; the client cannot set them. Avoid duplicating intake metadata in graph evidence. Store an immutable `researchBrief`, intake-cycle ID and consumed intake-turn count on the accepted research `RunRecord`. The worker uses that snapshot, not a mutable live intake record.

Answer changes invalidate confirmation and rebuild the brief. They do not regenerate questions. Block intake changes while a run is active, using the existing revision/run checks. Retain `originalQuery` unchanged.

The JSONB runtime store supports additive metadata without a new SQL table. Add read normalization for older payloads and explicit output mapping for list responses: the current list route spreads most plan fields, so newly added private context must not accidentally leak into `PlanSummary`.

## 6. API and execution lifecycle

Reuse existing authenticated plan creation, chat submission, run status, cancellation and SSE endpoints. Add one intake-edit endpoint.

| API | Proposed use |
|---|---|
| `POST /api/plans` | Save original query as a draft; existing idempotency behaviour |
| `POST /api/plans/:planId/chat` with `intent: intake` | Queue the one intake job through existing durable dispatch |
| `GET /api/plans/:planId` | Return saved intake questions, answers, summary and plan |
| `PATCH /api/plans/:planId/intake` | Save an answer, additional context, or confirmation |
| `POST /api/plans/:planId/chat` with `intent: generate` | Start research only after confirmation; snapshot brief and remaining budget |
| Existing run/SSE/cancel endpoints | Observe or cancel intake and research jobs |

Proposed mutation body:

```json
{
  "requestId": "uuid",
  "expectedRevision": 3,
  "operation": {
    "type": "set_answer",
    "questionId": "location",
    "answer": { "status": "answered", "value": "Mumbai, Maharashtra" }
  }
}
```

Other operations: `set_additional_context` and `confirm`. Return the updated `Plan`, including its new revision. Question IDs, types and option values must match the persisted intake. Confirmation requires every question to have an answer or explicit unknown response.

Extend `ChatInput.intent` and `Run.intent` with `intake`, and add terminal outcome `intake_ready`. Do not report an intake run as `graph_updated`. Intake completion persists questions, updates the revision, emits normal message/completed events and clears `activeRunId`; the plan remains a draft.

Ownership, expected revision, idempotency and cancellation use the existing service patterns. Return existing not-found semantics for other users' plans, 409 for stale revision/active run, and a documented `INTAKE_NOT_CONFIRMED` conflict for premature generation.

Never make a provider call inside `CivicService.change`: its compare-and-swap callback can retry. Use the existing Inngest checkpoints for provider work, then commit the result atomically through the service. Persist intake reservation/result so replay does not create another allowance. Catch ordinary intake-provider failures and complete with the deterministic form. Disable SDK automatic retries for the intake call; preserve cancellation checks before calls and commits. A crash at an external-call boundary still cannot provide a universal exactly-once billing guarantee.

New draft plans require confirmed intake for `generate`. Existing ready plans continue to support `ask`, `revise`, simplification and progress updates. Old draft plans enter intake before a new generation; already-running legacy jobs finish using their original input shape. Do not modify historical runs in place.

## 7. Building and consuming the research brief

Implement a small pure helper, proposed as `api/src/modules/civic/research-brief.ts`.

Responsibilities:

1. Preserve original query verbatim.
2. Serialize confirmed question/answer pairs with their labels.
3. List explicitly unknown details separately.
4. Include the user's optional correction/context text.
5. Add a fixed research objective: discover supported procedure steps, dependencies, documents, offices, published fees/timing, and source citations.
6. Produce a concise search query within the provider's 500-character limit, prioritizing task, location and stage. Avoid blindly slicing the entire brief and dropping location.

The review screen displays the facts and unknowns, with edit controls returning to the relevant answer or additional-context field. It does not expose system-prompt controls or require users to understand prompt engineering.

Example, using fictional user answers:

```text
Original request: Help me with passport police verification.
Location: Mumbai, Maharashtra.
Application stage: Application submitted; awaiting verification.
Task distinction: Passport application police verification, not a PCC.
Unknown: Whether the police have already contacted the applicant.

Research objective: Identify the supported next steps, required documents,
responsible office, dependencies, and published fees/timelines for this context.
Use extracted evidence. Keep missing facts unknown and do not invent requirements.
```

The worker must use this brief in BOTH automatic search and the first research-model message. Keep user context in a structured user-data payload; it does not override system instructions or establish legal facts.

Do not turn a free-text city answer into an invented canonical jurisdiction ID. Pass the text as context; resolve identifiers only through existing validated conventions. Preserve an explicitly supplied jurisdiction constraint during graph validation.

For answers that become graph conditions, instruct the model to reuse the exact intake question ID and compatible schema. Validate that mapping server-side before transferring the answer to graph state. Unmatched or incompatible answers stay in the brief rather than silently changing graph applicability.

## 8. Research and finalisation

Normal research begins only after intake confirmation. Its ordinary-turn allowance is seven when one intake turn was used. Search/extraction caps remain 3/4 and include initial work.

Continue to validate source excerpts, graph references, jurisdiction, cycles and grounding. Do not remove validation to make more runs appear successful.

During finalisation:

- Disable additional retrieval and request the smallest useful supported graph.
- Prefer a partial graph over a generic budget-exhausted message when supported procedure steps exist.
- Use the two existing closing turns for synthesis/repair; do not add a third call.
- Return structured validation/grounding feedback so the repair attempt can omit unsupported claims and relationships.
- Do not allow `finishWithoutGraph` merely because the retrieval budget is closed when a supported graph can still be submitted; nudge within the remaining allowance.
- A genuinely unsupported task or zero usable procedure evidence may still finish without a graph.

Add a documented `PARTIAL_RESEARCH` warning for graphs produced with unresolved coverage. Add appropriate `MISSING_EVIDENCE`/`INCOMPLETE_SOURCE` warnings to affected steps because the current evaluator uses those warnings to avoid marking uncertain steps ready. Verify that the generic partial warning alone does not imply completeness or readiness.

No deterministic code can turn arbitrary source text into trustworthy procedure nodes merely because URLs were found. Do not turn source titles into application steps or use fabricated citations. If both closing attempts fail validation, retain sources and a clear explanation; the plan cannot promise a valid graph for every possible query/provider failure.

General-knowledge procedure suggestions are outside this proposal. The result remains grounded in gathered evidence. This resolves the earlier fallback ambiguity conservatively for review without silently changing the application's evidence rules.

## 9. Frontend behaviour

### Before research

- `NewPlanDialog` creates a draft and starts intake through `useCreatePlan`.
- `DraftPlan` displays preparing questions, questionnaire, or brief review based on persisted state.
- Reuse questionnaire input components; add explicit unknown handling without changing existing graph-answer semantics.
- Introduce `ResearchBriefReview.tsx` for summary, corrections and the final action.
- The final action confirms intake and then submits generation sequentially using the returned revision.
- If dispatch fails after confirmation, retry generation with the same request ID. Do not regenerate questions or erase answers.
- Refresh/resume reloads saved intake state. It never spends a new call solely because the page mounted.

### After research

- A ready plan opens `PlanWorkspace` directly.
- Remove `mustAnswer` as an automatic route gate in `plan-page.tsx`.
- Retain explicit "Change answers" and step-specific question actions.
- Unresolved graph questions appear as a non-blocking notice and on affected steps. The user can return to the graph without answering all of them.
- Preserve map/checklist switching, citations, step details and progress tracking.
- A partial graph displays a clear incomplete-research notice; do not describe it as complete or officially verified.
- Changes to local graph answers recompute state through existing APIs. New research occurs only after an explicit user action.

Use existing SSE/refetch behaviour for completion; do not add a second polling loop. Update the mock API as well, so the development mock demonstrates the same intake-to-graph flow.

## 10. Edge cases and compatibility

| Situation | Expected behaviour |
|---|---|
| Query already has enough context | Intake returns no questions; summary review still appears |
| User selects "Not sure" | Persist explicit unknown; allow research and mark uncertainty |
| Intake output invalid/provider unavailable | Deterministic context form; no extra intake call |
| Refresh during Q&A | Restore answers and current unanswered question |
| Duplicate click/request | Same accepted operation/run; no duplicate research |
| Two tabs edit the plan | Revision conflict; refetch before resubmission |
| Intake/research cancelled | No subsequent graph/intake commit from that run |
| Answers edited after confirmation | Invalidate confirmation and regenerate summary in code |
| Research underway | Block context mutation; worker uses its accepted snapshot |
| Research finds new ambiguity | Show partial graph with unknowns; no forced post-research wizard |
| No usable sources or all graph candidates invalid | Honest no-graph result with retained findings and explicit retry |
| Provider account credits exhausted | Surface provider limitation; do not increase local caps or purchase credits |
| Existing ready plan | Opens normally without retroactive intake |
| Old pending run without a brief | Compatible legacy worker input path |

## 11. Proposed file change map

Paths are relative to the target checkout. This is the implementation manifest, not a claim that these changes already exist.

| File(s) | Planned work |
|---|---|
| `api/src/config/env.ts`, `api/.env.example` | Restore original defaults; document shared turn accounting |
| `openapi.json`, `openapi.yaml` | Intake types, chat intent/outcome, edit endpoint, partial warning, examples and errors |
| `api/src/modules/civic/contracts.ts`, `schemas.json` | Regenerate from OpenAPI JSON; never hand-edit generated types |
| `api/src/modules/civic/store.ts` | Optional intake/run snapshot metadata and legacy read normalization |
| `api/src/modules/civic/service.ts` | Intake lifecycle, mutations, confirmation, immutable run snapshot, answer transfer and revision checks |
| `api/src/modules/civic/routes.ts` | Intake edit endpoint and explicit plan-summary mapping |
| `api/src/modules/civic/research-brief.ts` (new) | Validated, deterministic brief and search-query assembly |
| `api/src/modules/civic/agent.ts` | Dedicated intake mode/tools; configured limits and finalisation instructions |
| `api/src/modules/civic/worker.ts` | Early intake branch, shared turn accounting, brief-based retrieval and partial finalisation |
| `api/src/inngest/civic.ts` | Compatible dispatch/failure handling for intake and research |
| `api/src/modules/civic/graph.ts` | Only if needed for partial-warning/readiness semantics; retain grounding checks |
| `web/src/lib/api/types.ts`, `client-types.ts`, `http-client.ts` | Matching frontend contracts and intake mutation method |
| `web/src/lib/api/mock/mock-api.ts`, relevant mock fixtures | Intake lifecycle parity |
| `web/src/features/plans/hooks.ts` | Intake-first creation, answer saving, confirmation/start and cache invalidation |
| `web/src/features/plans/components/DraftPlan.tsx` | Intake, review and research screens |
| `web/src/features/plans/components/Questionnaire.tsx` | Reusable explicit unknown-answer UI |
| `web/src/features/plans/components/ResearchBriefReview.tsx` (new) | Editable factual summary and Build action |
| `web/src/routes/plan-page.tsx` | Direct graph display after completion |
| `web/src/features/plans/components/PlanWorkspace.tsx` | Non-blocking questions and partial-result notice |
| `api/test/civic.test.ts`, `api/test/clerk.test.ts`, focused new test files if needed | Contract, ownership, lifecycle, budget and compatibility checks |
| `api/README.md`, `FRONTEND_API_REFERENCE.md` | Updated flow, endpoints, limits and verification instructions |

No new database table, framework, model provider or external service is proposed. Do not modify generated schema files independently of their source. Review all consumers of `Run.intent`/`outcome`, including smoke scripts, before finalizing the contract change.

## 12. Implementation order after approval

1. Recheck working-tree changes and preserve unrelated edits. Restore the original budget defaults selectively.
2. Define the intake/brief contracts in OpenAPI and regenerate backend types/schemas.
3. Add compatible storage, intake mutations and the pure brief builder.
4. Add the single-call intake worker path and shared budget accounting.
5. Pass the accepted brief into retrieval and research; improve partial finalisation within existing limits.
6. Implement frontend intake/review and matching mock/API methods.
7. Remove the automatic post-research question gate and show unresolved details in the graph.
8. Run the targeted checks below, inspect the complete flow visually, and document actual results.

Verify each changed code file compiles before moving to the next file. For inseparable generated contract updates, treat source and generated outputs as one atomic contract change, then compile immediately. Keep a change manifest in implementation updates. No commit, push or deployment is implied by this plan.

## 13. Verification and acceptance criteria

### Backend and contract tests

- Intake uses no source-registry, search or extraction call.
- Every AI mode uses the same configured provider/model factory, including intake and verification; no task silently selects a different model.
- Intake consumes one of eight ordinary turns; research cannot use eight additional turns.
- Initial prefetch counts toward 3 searches/4 URLs; closing turns cannot retrieve more.
- Replay and duplicate submissions preserve the same intake result and budget.
- Answers survive reload, accept explicit unknown, reject invalid IDs/types/options and reject other users.
- Stale edits and mutations during active runs return conflicts.
- Brief snapshot includes confirmed location/stage and remains unchanged during a run.
- Initial search receives the enriched query, not only `originalQuery`.
- Compatible intake answers transfer to graph conditions; incompatible ones are not silently applied.
- A supported partial graph is saved with correct uncertainty; invalid/unsupported claims still fail validation.
- Cancellation, existing ready plans, old records and pending legacy runs remain supported.
- OpenAPI JSON/YAML, generated schemas and frontend types agree.

### UI acceptance

- New query opens Q&A before research progress.
- Known query facts are not needlessly re-asked; no more than five questions appear.
- "Not sure," backward navigation, corrections and page refresh work.
- Summary is readable, editable and requires one explicit Build action.
- Completion opens the graph even when new questions remain unanswered.
- User can view sources, switch to checklist, edit answers and return to the graph.
- Partial/failed/cancelled states do not show false success or an endless spinner.

### Commands

Run from the repository root, using a supported installed Node runtime:

```powershell
npm run contracts:generate -w api
npm run typecheck -w api
npm run build -w api
npm test -w api
npm run lint -w api
npm run build -w web
npm run lint -w web
git diff --check
```

Backend typecheck includes tests/scripts. Frontend build is necessary because its `tsc -b` path provides a stronger check than relying only on the current no-emit script. Use mocked providers for automated tests; do not spend real API credits merely to validate intake state transitions.

Known baseline: before this document, the local budget-only edits passed API typecheck/build and 15 tests. API lint reported six existing `no-explicit-any` errors in `api/.e2e.ts`; report these separately from new failures. Installed Node was `22.19.0`, while the pulled frontend dependency reported a `>=22.22.0` requirement. Resolve runtime availability before frontend validation; do not silently upgrade the user's global Node installation.

A live end-to-end run requires configured Clerk/database/model/retrieval services. Mark it unverified unless actually exercised with user-authorized provider usage. Code tests alone do not establish research quality or live deployment success.

## 14. Completion and rollback

Done means: the approved flow is implemented, original caps are restored, budget accounting is tested, a confirmed brief drives initial search, graphs are displayed without mandatory post-research Q&A, compatibility tests pass, and UI inspection is recorded.

For rollback, preserve user data and reverse only this feature's implementation changes after inspecting the current diff. Optional intake metadata may remain in JSONB. Do not deploy an older worker while new intake jobs are queued; first cancel or finish those jobs. Do not run historical database migrations or reset the separate checkout.

## 15. Review decisions

The user approved these defaults:

1. Original retrieval and turn limits, with **one of the eight ordinary turns allocated to intake**.
2. One set of up to five questions, explicit unknown answers, and a summary before research.
3. No second AI call to rewrite the prompt; brief construction is deterministic.
4. Direct graph display, with unresolved questions available inside the workspace.
5. Source-grounded partial graphs where possible; no invented procedural fallback when evidence is absent.
6. One shared model for every AI task, currently AI Gateway `openai/gpt-5-nano`; no separate intake/verifier model.

These choices are implemented. Richer input does not guarantee a complete graph or lower monetary cost.

## Document change manifest

| Artifact | Action in this planning turn |
|---|---|
| `QNA_FIRST_RESEARCH_PLAN.md` | Created this technical plan for review |
| Application/configuration/test files | No changes in this planning turn |
| Prior uncommitted budget edits | Preserved; restoration planned after approval |

Subsequent authorized configuration update: created the ignored `api/.env` with the user's settings and original budget overrides, and added the shared-model requirement to this plan. At that stage, Q&A implementation had not begun. After approval, the complete Q&A flow and budget accounting were implemented and verified locally; the linked implementation report contains the final change manifest and remaining live-service checks.
