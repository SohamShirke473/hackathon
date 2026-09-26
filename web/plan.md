# Plans UI — frontend plan

**Status: implemented** (typecheck, lint, build pass; evaluator checked against sample scenarios). Browser pass still to do.

Scope: `web/` only. No `api/` changes. Data comes from a **mock API** that follows
`FRONTEND_API_REFERENCE.md` / `openapi.json` (contract 0.2.1-draft) so the real
API can be swapped in later by replacing one file.

Design reference: `Civic_Task_Navigator_Minimalist_Accessibility_Design_Concise.md`.

## 1. User flow

```
Home ──► My Plans (/plans) ──► New plan dialog ──► Plan (/plans/:planId)
                                                     │
                                  unanswered questions? ── yes ──► Questionnaire (one question per screen)
                                                     │ no
                                                     ▼
                                     Workspace: Graph (left) + Details drawer (right)
                                                Checklist tab as the accessible alternative
```

1. **My Plans** — list of saved plans (title, procedure, progress, last updated), empty
   state, "New plan" as the one primary action, delete with confirmation.
2. **New plan** — dialog: pick a procedure (fake templates) and optional title.
3. **Questionnaire** — shown until every *required* question is answered.
   - One question at a time, "Question 2 of 3" + progress bar.
   - Each question is flagged **Required** or **Optional – you can skip**.
   - "Why are we asking?" uses `Question.why`.
   - Back / Skip (optional only) / Continue. Keyboard friendly.
   - Graph and tasks are **hidden** until the questionnaire is finished.
   - "Change answers" in the workspace reopens it.
4. **Workspace**
   - Header: plan title, procedure, progress, "Next action" line, change answers.
   - **Map tab** (default): React Flow graph ~75% width on the left; clicking a node
     opens the **details drawer on the right** (~320px). Selected node highlights its
     prerequisites and dependents and dims the rest. Mobile: drawer becomes a bottom sheet.
   - **Checklist tab**: same steps as a list (graph must never be the only way).
   - Drawer: status (text + icon + colour), overview, blocker with "View prerequisite",
     documents to prepare (AND / ANY groups, "I have this"), office, fee ("Not published"
     when unknown), sources with type badges, primary action **Mark step complete**.

## 1b. AI chat (per plan)

- "Ask a question" button in the plan header opens a chat panel on the right.
- Follows the contract: `POST /api/plans/{id}/chat` (`intent: ask`) → 202 run →
  poll `GET /runs/{runId}` → `GET /messages`. Messages saved in localStorage.
- Mock assistant answers only from the plan's graph/evaluation (next steps, why
  blocked, documents, fees, where to go, progress), cites evidence, and says
  "not published" instead of inventing fees or timings.
- Suggested questions when the chat is empty; Enter to send.
- Real AI replaces the mock when the backend chat route exists.

## 2. Data layer

| File | Purpose |
|---|---|
| `src/lib/api/types.ts` | TS types mirroring the OpenAPI schemas we use (Plan, PlanSummary, Graph v2, Question, Condition, StepNode, RequirementNode, RequirementGroup, Edge, Evidence, EvaluatedStep, Navigator subset, StateOperation). |
| `src/lib/api/mock/fixtures.ts` | Fake procedure templates (BMC building approval, Shop & Establishment registration) and seed plans. Clearly labelled synthetic. |
| `src/lib/api/mock/evaluate.ts` | Simulates the server's single evaluator (applicability, AND/ANY groups, traffic lights, next actions, progress, inconsistency warnings). React never computes readiness itself. |
| `src/lib/api/mock/mock-api.ts` | Implements `listPlans`, `getPlan`, `createPlan`, `deletePlan`, `updatePlanState`, `getNavigator` with small latency, revisions and **localStorage persistence** (answers, completion, declared documents survive reloads). |
| `src/lib/api/client.ts` | `plansApi` export — points at the mock now, real `fetch` client later. |
| `src/features/plans/hooks.ts` | TanStack Query hooks + mutations. |

Frontend-only extension (not in the API yet): `Question.required?: boolean`.
**Ask backend to add it** so the server decides which questions can be skipped.

## 3. UI components (shadcn/ui, base-nova style)

Add via CLI: card, badge, progress, tabs, radio-group, input, label, separator, sheet,
dialog, alert, skeleton, checkbox, tooltip, dropdown-menu.

## 4. Design tokens

- Warm neutral background, bright neutral graph canvas, deep indigo primary.
- State colours (always with icon + text, never colour alone):
  Done = green ✓ · Ready = indigo ▶ · Prepare = indigo outline · Blocked = red ⚠ ·
  Needs info = amber ? · Not needed = gray –.
- Dashed edges for conditional relationships, solid for normal.
- Light / Dark / System theme switch. `prefers-reduced-motion` respected.
- 44px touch targets, visible focus rings, labels above inputs.

## 5. Routes

- `/` home · `/plans` My Plans · `/plans/:planId` plan · `/roadmap` → redirects to `/plans`.
- Nav label "Plans". "Back to plans" link on plan page.

## 6. Clean-up

Remove the old single-page sandbox (`GraphSandbox`, old fixture/evaluator/types,
list components, `roadmap-page.tsx`). Keep and adapt graph primitives
(`RoadmapGraph`, `StepNode`, `DependencyEdge`, dagre layout).

## 7. Done when

- `tsc -b`, `eslint .`, `vite build` pass.
- Questionnaire → workspace flow works; completion survives reload (localStorage).
- Node click opens right drawer; checklist shows the same information.

## 7b. Connected to the real API (contract 0.2.3)

- `src/lib/api/http-client.ts` calls the backend at `VITE_API_URL` with the Clerk
  session token; `VITE_USE_MOCK_API=true` switches back to sample data.
- New plan = user's own words → `POST /api/plans` (Idempotency-Key) → `chat` with
  `intent: generate` → live research progress (SSE, polling fallback).
- Draft plans: research progress → AI clarification questions (from navigator,
  saved with `set_answer`) → "Continue research"; failed/unsupported/stopped runs
  show the assistant's message and a retry box.
- Ready plans: questionnaire → map/checklist workspace; state saved on the server.
  `RUN_IN_PROGRESS` / `REVISION_CONFLICT` shown as friendly messages + refetch.
- 0.2.3 fields shown: variable fees, timing windows, office counter / what to ask
  for, recommended/informational document groups.

## 8. Later (needs backend)

Replace mock with real `fetch` client (Clerk bearer token, `Idempotency-Key`,
`expectedRevision`, 409 handling), chat/research runs, explanations, recovery.
