# Civic Task Navigator — frontend API reference

Contract: **0.2.3-draft** with additive intake contracts, OpenAPI **3.1.0**. Updated: **2026-09-27**.

Import [openapi.yaml](./openapi.yaml) or [openapi.json](./openapi.json) into an OpenAPI viewer or mock server. They describe the same contract. [plan.md](./plan.md) contains implementation order, owners and source/extraction strategy.

**Implementation status:** the civic routes and Q&A-first flow are implemented locally and covered by deterministic tests. Live provider/database acceptance remains unverified. This app generates a source-grounded JSON roadmap directly from Exa search and Firecrawl extraction; server validation and progress evaluation operate on that saved snapshot. The OpenAPI files are the authoritative schemas; historical examples below are independent fixtures, and generation examples assume intake has already been confirmed.

All civic examples below are **synthetic development fixtures**, not official guidance. Example IDs are reused for readability; examples are independent scenarios, not a script to execute in order. Generate distinct request IDs for distinct real actions.

## 1. What changes from v0.1

- `graphJson.schemaVersion` is now **2**, aligned with the parent shared roadmap fixture: conditions, AND/OR requirement groups, explicit parallel groups, evidence and server evaluation.
- A plan pins a research-snapshot `procedureVersionId`; this retained field name does not imply a Neo4j or published procedure version. Personal-state `revision` is separate from the snapshot version. `dataMode` is research, synthetic or unavailable; production research is explicitly unreviewed.
- `PATCH /api/plans/{planId}` only renames a plan. Graph definitions, fees, dependencies, readiness and percentages are read-only.
- `PATCH /state` submits explicit answers, document declarations, completion, applicant role or draft jurisdiction. The server invokes the single evaluator and returns a new snapshot.
- Navigator, evidence, simplification and recovery routes support the eleven core features. The graph remains one view of the same evaluated procedure.
- Migrate legacy v1 shape explicitly, preserving source provenance and unreviewed status. Do not label model synthesis or successful validation as human review.
- Keep `/api/plans`; the older parent `/api/roadmaps` draft is not a second implemented API. Coordinate an adapter before integrating a teammate's older routes.

## 2. Connection, authentication and conventions

Local API base: `http://localhost:3000`. Business routes require a current Clerk session token:

```http
Authorization: Bearer <CLERK_SESSION_TOKEN>
Content-Type: application/json
Accept: application/json
```

Do not send owner/user IDs in bodies: the server derives ownership from Clerk. Other users' plans, evidence, runs and explanations return 404. Provider, database and Inngest secrets stay on the server. No Neo4j configuration is required now. The supplied Exa key is not included or configured by this handoff.

Identifiers are opaque; copy returned values. Plan/run/request/message/explanation IDs use UUIDs. Step, question, group and evidence IDs are stable strings within saved research snapshots. Timestamps use ISO 8601; unavailable dates/amounts/locations are `null`, not guesses. Unexpected input properties return 400. Body cap is currently 100kb; do not send graph snapshots back to the API.

`Idempotency-Key` is required for plan creation. State, chat and explanation requests use body `requestId`, unique across those operation types within a plan. Retry uncertain delivery with the **same IDs and unchanged body**. A different action needs a new ID. Exact replay must be checked before revision/active-run rejection. State replay returns its original result; never let it replace a newer cached revision.

Plan list uses opaque cursors, default limit 20, maximum 100, updatedAt/id descending. Messages fetch the latest page in chronological order; prepend older pages and deduplicate IDs. Source cursors are filter-specific. A missing nextCursor is represented as null.

The existing API limiter is 100 requests per 15 minutes; new research quotas require backend implementation. Prefer SSE over frequent polling; honor Retry-After. Proposed responses expose x-request-id for diagnosis. Do not assume the current generic error middleware already implements these business codes.

## 3. Frontend journey

1. Create a draft plan; creation alone does not run AI.
2. Submit `intent: intake` to chat and follow the durable run until `intake_ready`. Fetch the plan's saved `intake.questions`.
3. Save each response through `PATCH /intake`: `set_answer` with a typed answer or explicit unknown. Review the generated summary; optional corrections use `set_additional_context`.
4. Submit the `confirm` intake operation, then `intent: generate` using the returned revision. Subscribe to events. The worker receives an immutable brief and the remaining ordinary-turn allowance. A generic budget refusal is not preferred over a valid partial graph.
5. When `graph_updated`, fetch the plan and navigator and open the graph directly. Unresolved questions are non-blocking actions inside the workspace. No mandatory questionnaire precedes a ready graph. A successful scrape is not official verification.
6. Use navigator fields for traffic lights, why, preparation, offices, fees, timing, applicant coverage and parallel actions. Clicking a step refetches navigator with its stepId.
7. Save declarations/completion explicitly through state operations. Re-fetch navigator after the new revision; do not calculate readiness in React.
8. Request plain language by evidenceId, or use the read-only recovery endpoint for a selected issue.
9. After reload, read plan/messages. Recover activeRunId; for terminal work use saved message metadata.runId and GET run. Never resubmit the last prompt automatically.

A ready **plan** means a roadmap was saved. A ready **navigator** means a researched procedure snapshot is available. Every production research graph carries RESEARCH_NOT_REVIEWED; show this notice alongside per-step readiness. Neither means all steps are ready or that government approval has been granted.

### Intake contract

`Plan.intake` is optional/nullable for legacy records. Its status is preparing, questions_ready, ready, confirmed or failed. Persisted answers distinguish `{ "status": "unknown" }` from a missing answer. Questions have id, topic, text, type, options and reason. Never put these answers into graph evidence.

```http
PATCH /api/plans/{planId}/intake
```

```json
{
  "requestId": "<UUID>",
  "expectedRevision": 2,
  "operation": {
    "type": "set_answer",
    "questionId": "intake_1",
    "answer": { "status": "answered", "value": "Mumbai, Maharashtra" }
  }
}
```

The route returns the updated Plan. Other operations are `{ "type": "set_additional_context", "value": "..." }` and `{ "type": "confirm" }`. Edits invalidate confirmation. Validation rejects unknown questions or incompatible answers (400); stale revision, active run, incomplete/unconfirmed intake return 409. Requests use the existing ownership/idempotency rules. Refetch after an uncertain retry rather than overwriting a newer plan with an old receipt.

All AI modes use the shared configured model. Default limits: 3 searches, 4 extracted URLs, 8 ordinary turns total (1 intake + 7 research), plus 2 finalisation turns without retrieval. Brief construction is deterministic. Existing grounding calls remain additional. `PARTIAL_RESEARCH` means incomplete coverage; display the graph and its evidence gaps, not a success claim that every requirement was found. No-graph outcomes remain possible when evidence is unusable.

## 4. Feature-to-contract map

| Core feature | Frontend source | Required rendering |
| --- | --- | --- |
| Civic Autopilot | chat, Run.resolution, state, navigator | Necessary questions; honest unsupported/unavailable results |
| Traffic lights | EvaluatedStep.trafficLight/statusLabel/statusReason | READY, PREPARE, BLOCKED, UNKNOWN as text and color; null for non-applicable |
| Why am I being asked? | Question.why, Node.why, statusReason | Conditions/groups and evidence; unknown if no supported explanation |
| What should I take? | Navigator.preparation.groups | Preserve all/any alternatives, classifications and declared availability |
| Office visit | Navigator.officeVisit | Where, department/counter, purpose, ask/do/next; missingFields stay unavailable |
| Plain language | explanations endpoints | Original wording, simplified text, source/version/review date and notice together |
| Cost breakdown | Navigator.costs | Known subtotal only; unknown/variable/excluded items visible; no calculator |
| Time and complexity | Navigator.timing | Published units/qualifiers and supported counts; no invented end-to-end forecast |
| Applicant role | state operation + Navigator.applicant | Self/family member/representative/other; apply source-supported branches only |
| Parallel actions | Navigator.parallelOpportunities | Explicit source-supported independence, not inferred absence of an edge |
| I'm Stuck | recovery endpoint | Known, unknown, blockers and links back into the same procedure |

`Why.status` and practical-view status preserve unknown/missing/conflicting/stale/unsupported information. Personal declarations do not authenticate documents. Applicant role is context, not a multi-person account or proof of legal authority.

Cost calculations use integer `amountMinor` and a separate subtotal per currency, deduplicated by fee ID. Unknown is null, never zero. Exclude variable, unresolved/alternative and non-applicable fees; explain incomplete coverage. Legacy node `fee.amount` is a major-unit compatibility field, not the place to calculate totals. Timing keeps calendar/working-day distinctions and conditional waits.

Completion is self-reported. If a prerequisite is reversed, preserve downstream completion as a historical declaration, flag the inconsistency and block downstream readiness. Missing material evidence may make a step UNKNOWN even if some known blockers are also returned. PREPARE requires an explicitly supported preparation action; it is not an optimistic substitute for BLOCKED.

Out of scope: Trap Detector, standalone Cost Calculator, dedicated Accessibility Mode, Voice, What-if, Rejection Explainer. Normal readable/accessibility-conscious UI is still required. Document Recognition and enhanced Bureaucracy Map are last-only after core verification; Change Detector and Family/Assisted Mode are future-only. No endpoints for these deferred features are promised.

## 5. Endpoint index

| Method | Path | operationId | Status |
| --- | --- | --- | --- |
| GET | `/health` | `getHealth` | exists-in-source |
| GET | `/ready` | `getReady` | exists-in-source |
| POST | `/api/plans` | `createPlan` | proposed |
| GET | `/api/plans` | `listPlans` | proposed |
| GET | `/api/plans/{planId}` | `getPlan` | proposed |
| PATCH | `/api/plans/{planId}` | `updatePlan` | proposed |
| DELETE | `/api/plans/{planId}` | `deletePlan` | proposed |
| POST | `/api/plans/{planId}/chat` | `submitChat` | proposed |
| GET | `/api/plans/{planId}/messages` | `listMessages` | proposed |
| GET | `/api/plans/{planId}/sources` | `listPlanSources` | proposed |
| GET | `/api/plans/{planId}/runs/{runId}` | `getRun` | proposed |
| POST | `/api/plans/{planId}/runs/{runId}/cancel` | `cancelRun` | proposed |
| GET | `/api/plans/{planId}/runs/{runId}/events` | `streamRunEvents` | proposed |
| PATCH | `/api/plans/{planId}/state` | `updatePlanState` | proposed |
| GET | `/api/plans/{planId}/navigator` | `getNavigator` | proposed |
| GET | `/api/plans/{planId}/evidence/{evidenceId}` | `getPlanEvidence` | proposed |
| POST | `/api/plans/{planId}/explanations` | `createExplanation` | proposed |
| GET | `/api/plans/{planId}/explanations/{explanationId}` | `getExplanation` | proposed |
| POST | `/api/plans/{planId}/recovery` | `getRecovery` | proposed |

## 6. Endpoint reference and examples

All JSON examples are complete for their stated schema. For the state endpoint, the successful response specifically corresponds to the SetApplicantRole request at revision 2. Other state inputs show independent actions that require their own recomputed response. Synthetic evidence/simplification examples are for development mocks; production simplification may use usable unreviewed excerpts while preserving that status; rejected/missing/conflicting evidence cannot be simplified into confident instructions.

### GET /health

**Check process liveness** — `getHealth`

Existing route. No authentication; uptime is seconds.

Request body: none.

Success: **200**, schema `Health`.

```json
{
  "status": "ok",
  "uptime": 123.456
}
```

Error statuses: none. See the shared error behavior below.

### GET /ready

**Check database readiness** — `getReady`

Existing route. Database failure currently returns 500, not 503.

Request body: none.

Success: **200**, schema `Ready`.

```json
{
  "status": "ready"
}
```

Error statuses: `500`. See the shared error behavior below.

### POST /api/plans

**Create a draft plan** — `createPlan`

Does not start AI research. Owner comes from Clerk. Exact idempotency replay returns the original response. Changed input under the same key returns 409; retain tombstones after deletion. Draft graph uses schemaVersion 2, dataMode unavailable and null procedure. Optional jurisdictionId must match a server-recognized jurisdiction ID; research determines whether sources cover it. Applicant role is a user declaration, not a source-verified eligibility decision.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `Idempotency-Key` | header | yes | Stable key per create action; replay unchanged input to recover the original response. |

Request schema: `CreatePlanInput`.

Example: default.

```json
{
  "title": "Mumbai business setup",
  "query": "Help me research approvals relevant to a business in Mumbai."
}
```

Success: **201**, schema `Plan`.

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "title": "Mumbai business setup",
  "originalQuery": "Help me research approvals relevant to a business in Mumbai.",
  "state": "draft",
  "revision": 1,
  "graphJson": {
    "schemaVersion": 2,
    "contractVersion": "0.2-draft",
    "dataMode": "unavailable",
    "title": "Mumbai business setup",
    "procedure": null,
    "state": {
      "answers": {},
      "declaredRequirementIds": [],
      "completedStepIds": [],
      "applicantRole": null
    },
    "questions": [],
    "conditions": [],
    "nodes": [],
    "requirementGroups": [],
    "edges": [],
    "parallelGroups": [],
    "evidence": [],
    "evaluation": {
      "steps": [],
      "nextActionIds": [],
      "unresolvedQuestionIds": [],
      "progress": {
        "completed": 0,
        "total": 0,
        "percent": null,
        "provisional": true
      },
      "warnings": []
    }
  },
  "activeRunId": null,
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:00:00.000Z",
  "procedureVersionId": null,
  "jurisdictionId": null
}
```

Error statuses: `400`, `401`, `409`, `413`, `429`, `500`. See the shared error behavior below.

### GET /api/plans

**List owned plan summaries** — `listPlans`

Cursor pagination sorted by updatedAt DESC, id DESC. No graph body in list. Deduplicate IDs if updates occur during pagination.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `limit` | query | no | Maximum page size. |
| `cursor` | query | no | Opaque cursor from the same list/filter context. |

Request body: none.

Success: **200**, schema `PlanList`.

```json
{
  "data": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "title": "Mumbai business setup",
      "state": "draft",
      "revision": 1,
      "activeRunId": null,
      "createdAt": "2026-09-26T10:00:00.000Z",
      "updatedAt": "2026-09-26T10:00:00.000Z",
      "procedureVersionId": null,
      "jurisdictionId": null
    }
  ],
  "pagination": {
    "limit": 20,
    "nextCursor": null
  }
}
```

Error statuses: `400`, `401`, `429`, `500`. See the shared error behavior below.

### GET /api/plans/{planId}

**Read the current plan and graph** — `getPlan`

404 for nonexistent, deleted, or other-owner plan. activeRunId supports recovery. Last committed graph remains available while research runs. procedureVersionId pins the saved research snapshot; revision tracks saved personal-state/display changes. ready means a roadmap is saved, not that every step is ready or that government approval was granted. Keep earlier saved snapshot versions readable. Production responses never use synthetic dataMode.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |

Request body: none.

Success: **200**, schema `Plan`.

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "title": "Fictional demonstration procedure",
  "originalQuery": "Help me research approvals relevant to a business in Mumbai.",
  "state": "ready",
  "revision": 2,
  "graphJson": {
    "contractVersion": "0.2-draft",
    "dataMode": "synthetic",
    "procedure": {
      "id": "proc_demo",
      "versionId": "proc_demo_v1",
      "jurisdictionId": "jur_demo",
      "title": "Fictional demonstration procedure",
      "status": "fixture"
    },
    "state": {
      "answers": {},
      "declaredRequirementIds": [],
      "completedStepIds": [],
      "applicantRole": null
    },
    "questions": [
      {
        "id": "needsExtra",
        "text": "For this fictional test, does the extra check apply?",
        "type": "boolean",
        "options": [],
        "evidenceIds": [
          "ev_demo"
        ],
        "why": {
          "status": "known",
          "text": "Synthetic rule: this answer controls the extra check.",
          "conditionIds": [
            "cond_extra"
          ],
          "requirementGroupIds": [],
          "evidenceIds": [
            "ev_demo"
          ],
          "reviewedAt": null
        }
      }
    ],
    "conditions": [
      {
        "id": "cond_extra",
        "answerKey": "needsExtra",
        "operator": "equals",
        "value": true,
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "nodes": [
      {
        "id": "step_prepare",
        "kind": "step",
        "title": "Prepare the application",
        "description": "Fictional preparation action.",
        "conditionId": null,
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "step_attachment",
        "kind": "step",
        "title": "Prepare an independent attachment",
        "description": "Fictional action that can proceed alongside preparation; it is not a prerequisite for submission in this test.",
        "conditionId": null,
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "step_extra",
        "kind": "step",
        "title": "Complete the extra check",
        "description": "Fictional conditional action performed after preparation.",
        "conditionId": "cond_extra",
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "step_submit",
        "kind": "step",
        "title": "Submit the application",
        "description": "Fictional submission action. Requires preparation, one accepted document, and the extra check if it applies.",
        "conditionId": null,
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "req_a",
        "kind": "requirement",
        "requirementKind": "document",
        "title": "Fictional document A",
        "description": "One accepted option in this test.",
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "req_b",
        "kind": "requirement",
        "requirementKind": "document",
        "title": "Fictional document B",
        "description": "An alternative to document A in this test.",
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      }
    ],
    "requirementGroups": [
      {
        "id": "group_extra_prepare",
        "targetStepId": "step_extra",
        "mode": "all",
        "memberNodeIds": [
          "step_prepare"
        ],
        "conditionId": "cond_extra",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "group_submit_prepare",
        "targetStepId": "step_submit",
        "mode": "all",
        "memberNodeIds": [
          "step_prepare"
        ],
        "conditionId": null,
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "group_submit_document",
        "targetStepId": "step_submit",
        "mode": "any",
        "memberNodeIds": [
          "req_a",
          "req_b"
        ],
        "conditionId": null,
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "group_submit_extra",
        "targetStepId": "step_submit",
        "mode": "all",
        "memberNodeIds": [
          "step_extra"
        ],
        "conditionId": "cond_extra",
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "edges": [
      {
        "id": "edge_prepare_extra",
        "sourceNodeId": "step_prepare",
        "targetStepId": "step_extra",
        "requirementGroupId": "group_extra_prepare",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_prepare_submit",
        "sourceNodeId": "step_prepare",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_prepare",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_a_submit",
        "sourceNodeId": "req_a",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_document",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_b_submit",
        "sourceNodeId": "req_b",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_document",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_extra_submit",
        "sourceNodeId": "step_extra",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_extra",
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "parallelGroups": [
      {
        "id": "parallel_prepare_attachment",
        "stepIds": [
          "step_prepare",
          "step_attachment"
        ],
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "evidence": [
      {
        "id": "ev_demo",
        "claimId": "claim_demo_rules",
        "claimText": "Fictional test rules: preparation and attachment are independent actions; submission needs preparation and either A or B; when needsExtra is true, an extra check is required after preparation and before submission.",
        "sourceId": "source_demo",
        "sourceVersionId": "source_demo_v1",
        "sourceTitle": "Synthetic rule sheet for team development",
        "sourceUrl": "https://example.invalid/synthetic-rule-sheet",
        "sourceType": "synthetic",
        "jurisdictionId": "jur_demo",
        "excerpt": "TEST DATA: Prepare the application and prepare an independent attachment. These can be done in parallel. The attachment is not a prerequisite for submission in this test. Submission requires preparation and either document A or document B. If needsExtra is true, complete an extra check after preparation and before submission.",
        "pageNumber": null,
        "section": "Fictional test rules",
        "fetchedAt": "2026-09-26T09:00:00Z",
        "reviewedAt": null,
        "publishedDate": null,
        "effectiveDate": null,
        "reviewStatus": "unreviewed"
      }
    ],
    "evaluation": {
      "steps": [
        {
          "stepId": "step_prepare",
          "applicability": "applicable",
          "readiness": "ready",
          "completed": false,
          "unmetGroups": [],
          "unresolvedConditionIds": [],
          "trafficLight": "READY",
          "statusLabel": "Ready to do now",
          "statusReason": {
            "status": "known",
            "text": "This fictional action has no unsatisfied prerequisites in the synthetic rule sheet.",
            "conditionIds": [],
            "requirementGroupIds": [],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        },
        {
          "stepId": "step_attachment",
          "applicability": "applicable",
          "readiness": "ready",
          "completed": false,
          "unmetGroups": [],
          "unresolvedConditionIds": [],
          "trafficLight": "READY",
          "statusLabel": "Ready to do now",
          "statusReason": {
            "status": "known",
            "text": "This fictional action has no unsatisfied prerequisites in the synthetic rule sheet.",
            "conditionIds": [],
            "requirementGroupIds": [],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        },
        {
          "stepId": "step_extra",
          "applicability": "unknown",
          "readiness": "needs_information",
          "completed": false,
          "unmetGroups": [],
          "unresolvedConditionIds": [
            "cond_extra"
          ],
          "trafficLight": "UNKNOWN",
          "statusLabel": "More verified information or answers needed",
          "statusReason": {
            "status": "unknown",
            "text": "The fictional extra-check condition has not been answered.",
            "conditionIds": [
              "cond_extra"
            ],
            "requirementGroupIds": [],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        },
        {
          "stepId": "step_submit",
          "applicability": "applicable",
          "readiness": "needs_information",
          "completed": false,
          "unmetGroups": [
            {
              "groupId": "group_submit_prepare",
              "mode": "all",
              "missingNodeIds": [
                "step_prepare"
              ],
              "evidenceIds": [
                "ev_demo"
              ]
            },
            {
              "groupId": "group_submit_document",
              "mode": "any",
              "missingNodeIds": [
                "req_a",
                "req_b"
              ],
              "evidenceIds": [
                "ev_demo"
              ]
            }
          ],
          "unresolvedConditionIds": [
            "cond_extra"
          ],
          "trafficLight": "UNKNOWN",
          "statusLabel": "More verified information or answers needed",
          "statusReason": {
            "status": "unknown",
            "text": "The fictional extra-check condition has not been answered.",
            "conditionIds": [
              "cond_extra"
            ],
            "requirementGroupIds": [
              "group_submit_prepare",
              "group_submit_document"
            ],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        }
      ],
      "nextActionIds": [
        "step_prepare",
        "step_attachment"
      ],
      "unresolvedQuestionIds": [
        "needsExtra"
      ],
      "progress": {
        "completed": 0,
        "total": 3,
        "percent": 0,
        "provisional": true
      },
      "warnings": [
        {
          "code": "SYNTHETIC_FIXTURE",
          "message": "Fictional development data; never publish as official guidance.",
          "nodeIds": [],
          "evidenceIds": [
            "ev_demo"
          ]
        }
      ]
    },
    "schemaVersion": 2,
    "title": "Fictional demonstration procedure"
  },
  "activeRunId": null,
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:00:20.000Z",
  "procedureVersionId": "proc_demo_v1",
  "jurisdictionId": "jur_demo"
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`. See the shared error behavior below.

### PATCH /api/plans/{planId}

**Rename a plan** — `updatePlan`

Requires expectedRevision and title. Only changes display title (including graphJson.title); never writes graph definitions or derived evaluation. Reject any graphJson, readiness, fee, dependency or other unrecognized field with 400. Increment revision once. Reject stale revision or active run with 409. On an uncertain response, refetch before retrying.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |

Request schema: `UpdatePlanInput`.

Example: default.

```json
{
  "title": "Mumbai business research",
  "expectedRevision": 1
}
```

Success: **200**, schema `PlanMutationReceipt`.

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "title": "Mumbai business research",
  "state": "draft",
  "revision": 2,
  "updatedAt": "2026-09-26T10:00:20.000Z"
}
```

Error statuses: `400`, `401`, `404`, `409`, `413`, `429`, `500`. See the shared error behavior below.

### DELETE /api/plans/{planId}

**Delete a plan and owned conversation** — `deletePlan`

Invalidates active runs. Late worker results must not recreate this artifact. Repeated delete returns 404.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |

Request body: none.

Success: **200**, schema `Deleted`.

```json
{
  "id": "11111111-1111-4111-8111-111111111111"
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`. See the shared error behavior below.

### POST /api/plans/{planId}/chat

**Accept a durable research/chat turn** — `submitChat`

Returns 202 JSON, never an AI SDK stream. Persist message/run and reliably dispatch Inngest work. Closing the page does not cancel it. intake prepares questions on a draft without retrieval; generate requires draft with confirmed intake; revise requires ready; ask never mutates graph. Validate expectedRevision and reject concurrent turns. requestId is unique across state/chat/explanation within this plan; exact replay returns the same run ID/current status, checked before revision or active-run restrictions. Changed input or reused message ID returns 409. Keep request/message IDs on uncertain retries. Use Exa for search and Firecrawl for selected-page/PDF extraction, then AI SDK synthesis and server validation to produce a source-grounded research graph. No Neo4j lookup, ingestion or published-knowledge prerequisite. Missing user context returns needs_clarification with questions/options in resolution; save typed answers and submit a new generate action. Source gaps return insufficient_evidence; unsupported task/context returns unsupported. Extraction/provider failure is a failed run. AI-extracted civic claims remain unreviewed and must cite actual stored excerpts; missing/conflicting facts stay unknown. revise may produce a new snapshot version after freshness checks; preserve state only for unchanged stable meanings and flag invalidated declarations/completion. Commit atomically against base revision/version. Text cannot silently record answers, documents, completion or applicant role.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |

Request schema: `ChatInput`.

Example: default.

```json
{
  "requestId": "33333333-3333-4333-8333-333333333333",
  "expectedRevision": 1,
  "intent": "generate",
  "message": {
    "id": "44444444-4444-4444-8444-444444444444",
    "role": "user",
    "parts": [
      {
        "type": "text",
        "text": "Help me research approvals relevant to a business in Mumbai."
      }
    ]
  }
}
```

Success: **202**, schema `ChatAccepted`.

```json
{
  "planId": "11111111-1111-4111-8111-111111111111",
  "runId": "22222222-2222-4222-8222-222222222222",
  "requestId": "33333333-3333-4333-8333-333333333333",
  "status": "queued",
  "statusUrl": "/api/plans/11111111-1111-4111-8111-111111111111/runs/22222222-2222-4222-8222-222222222222",
  "eventsUrl": "/api/plans/11111111-1111-4111-8111-111111111111/runs/22222222-2222-4222-8222-222222222222/events",
  "cancelUrl": "/api/plans/11111111-1111-4111-8111-111111111111/runs/22222222-2222-4222-8222-222222222222/cancel"
}
```

Error statuses: `400`, `401`, `404`, `409`, `413`, `429`, `500`, `503`. See the shared error behavior below.

### GET /api/plans/{planId}/messages

**Load saved UI messages** — `listMessages`

Initial page: latest N messages in chronological order. nextCursor requests older pages; prepend and deduplicate by ID. This JSON endpoint is not a streaming response.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `limit` | query | no | Maximum page size. |
| `cursor` | query | no | Opaque cursor from the same list/filter context. |

Request body: none.

Success: **200**, schema `MessageList`.

```json
{
  "data": [
    {
      "id": "55555555-5555-4555-8555-555555555555",
      "role": "assistant",
      "parts": [
        {
          "type": "text",
          "text": "Please provide the business activity and premises location."
        }
      ],
      "metadata": {
        "runId": "22222222-2222-4222-8222-222222222222",
        "createdAt": "2026-09-26T10:00:00.000Z",
        "completionState": "complete",
        "sourceIds": [],
        "evidenceIds": []
      }
    }
  ],
  "pagination": {
    "limit": 20,
    "nextCursor": null
  }
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`. See the shared error behavior below.

### GET /api/plans/{planId}/sources

**Read retrieval snapshots and extraction attempts** — `listPlanSources`

Default: retrieval sources for current saved graph revision, empty for draft. revision and runId filters are mutually exclusive. A run filter includes failed extraction attempts, which cannot support citations. Sort by source ID ASC with filter-specific cursors. Firecrawl is the content extractor; Exa is discovery. These records are retrieved snapshots, not human-reviewed rules. graph.evidence and the evidence endpoint expose claim-to-excerpt provenance. Extraction success and registry membership do not confer review. All provided source examples are synthetic.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `limit` | query | no | Maximum page size. |
| `cursor` | query | no | Opaque cursor from the same list/filter context. |
| `revision` | query | no | Specific saved graph revision; mutually exclusive with runId. |
| `runId` | query | no | Owned run including extraction failures; mutually exclusive with revision. |

Request body: none.

Success: **200**, schema `SourceList`.

```json
{
  "data": [
    {
      "id": "source-1",
      "title": "Synthetic retrieval record",
      "url": "https://example.invalid/synthetic-retrieval",
      "finalUrl": "https://example.invalid/synthetic-retrieval",
      "siteId": null,
      "origin": "curated",
      "authority": "unclassified",
      "provider": "firecrawl",
      "extractionStatus": "success",
      "retrievedAt": "2026-09-26T10:00:00.000Z",
      "publishedAt": null,
      "crawlTime": null,
      "partial": false,
      "pagesParsed": null,
      "totalPages": null,
      "ocrUsed": null,
      "excerpts": [
        {
          "id": "excerpt-1",
          "text": "Synthetic excerpt for frontend display testing.",
          "section": "Overview",
          "page": null
        }
      ],
      "warnings": [
        "Development fixture only; not reviewed official evidence."
      ],
      "error": null
    }
  ],
  "pagination": {
    "limit": 20,
    "nextCursor": null
  }
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`. See the shared error behavior below.

### GET /api/plans/{planId}/runs/{runId}

**Read durable run status** — `getRun`

HTTP 200 means lookup succeeded, not research success. Completed outcomes: graph_updated, answer_only, needs_clarification, unsupported, insufficient_evidence, explanation_created. Only graph_updated has committedRevision. Clarification/unsupported details use resolution; explanation_created has explanationId. No graph commit for the other outcomes. Recover active work via plan.activeRunId and completed work via saved message metadata.runId. Persist one terminal assistant message for every completed outcome, including a data-explanation reference when applicable. Operational failures have status failed and error; old graph remains intact.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `runId` | path | yes | Run belonging to this owned plan. |

Request body: none.

Success: **200**, schema `Run`.

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "planId": "11111111-1111-4111-8111-111111111111",
  "requestId": "33333333-3333-4333-8333-333333333333",
  "intent": "generate",
  "status": "queued",
  "stage": "queued",
  "baseRevision": 1,
  "committedRevision": null,
  "progress": {
    "sourcesDiscovered": 0,
    "sourcesExtracted": 0,
    "sourcesFailed": 0
  },
  "outcome": null,
  "assistantMessageId": null,
  "error": null,
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:00:00.000Z",
  "finishedAt": null,
  "explanationId": null,
  "resolution": null
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`. See the shared error behavior below.

### POST /api/plans/{planId}/runs/{runId}/cancel

**Cancel unfinished research** — `cancelRun`

No request body. Server atomically marks the run cancelled and disallows future graph commit, then signals the worker to stop. External requests may still finish. Repeated cancellation returns the same 200 receipt. Already completed/failed returns 409 RUN_ALREADY_FINISHED. A completion that won the commit race remains completed; refetch status.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `runId` | path | yes | Run belonging to this owned plan. |

Request body: none.

Success: **200**, schema `CancelResult`.

```json
{
  "runId": "22222222-2222-4222-8222-222222222222",
  "status": "cancelled",
  "finishedAt": "2026-09-26T10:00:20.000Z"
}
```

Error statuses: `400`, `401`, `404`, `409`, `429`, `500`. See the shared error behavior below.

### GET /api/plans/{planId}/runs/{runId}/events

**Subscribe to recoverable run events** — `streamRunEvents`

Application SSE, not AI SDK UIMessage wire format. Authenticated fetch stream; native EventSource cannot set the Clerk Authorization header. Events have increasing per-run sequence IDs. Without after/Last-Event-ID send current snapshot at current sequence followed by new events. Resume replays persisted events after cursor (at-least-once; deduplicate). If both cursors supplied they must agree. Unknown future cursor returns 400; expired cursor returns 410 EVENT_CURSOR_EXPIRED: refetch plan/run/messages and reconnect without cursor. Terminal subscriptions replay available events or emit current terminal snapshot then close. Send comment heartbeats every 15s; close on terminal event. EOF is not cancellation or success. Does not expose Inngest credentials. Proxy buffering/compression must not delay delivery.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `runId` | path | yes | Run belonging to this owned plan. |
| `after` | query | no | Last processed per-run event sequence; use when reconnecting. |
| `Last-Event-ID` | header | no | Alternative to after. If both are present they must match. |

Request body: none.

Success: **200 text/event-stream**. Each parsed data payload uses `RunEvent`. Complete multi-event example, including graph v2, is in the OpenAPI operation. A progress frame:

```text
id: 2
event: progress
data: {"sequence":2,"type":"progress","data":{"runId":"22222222-2222-4222-8222-222222222222","stage":"evaluating","progress":{"sourcesDiscovered":0,"sourcesExtracted":0,"sourcesFailed":0}}}

```

Error statuses: `400`, `401`, `404`, `410`, `429`, `500`. See the shared error behavior below.

### PATCH /api/plans/{planId}/state

**Update one personal-state declaration** — `updatePlanState`

Only answers, declared requirement availability, user-reported completion, applicant role and draft jurisdiction are writable. Atomically validate against pinned procedure, update state, run the shared deterministic snapshot evaluator, persist snapshot and increment revision once. Unknown IDs and invalid answer type/options return 400; stale revision or active run returns 409. For drafts, question/requirement IDs must come from this plan's latest persisted clarification resolution; do not accept invented identifiers. Null answer clears it (unknown). False declarations remove availability/completion. Applicant role is context for supported graph conditions, never authorization proof. Jurisdiction is editable only while draft; ready plan changes require a new plan. Preserve downstream self-reported completion after reversal but flag inconsistency and do not unlock work. requestId is unique across state/chat/explanation operations per plan: an exact input replay returns the original full response even if later revisions exist; the client must refetch and must not overwrite a newer revision. Same ID with changed input returns 409. Replays checked before revision/active-run checks. Retain deletion tombstones. Reserved context question IDs jurisdictionId/applicantRole use set_jurisdiction/set_applicant_role, never set_answer. For draft state edits with no procedure yet, retain unavailable graph definitions and personal declarations; evaluation remains empty until source-grounded research succeeds.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |

Request schema: `StateInput`.

Example: SetAnswer.

```json
{
  "requestId": "33333333-3333-4333-8333-333333333333",
  "expectedRevision": 2,
  "operation": {
    "type": "set_answer",
    "questionId": "needsExtra",
    "value": false
  }
}
```

Example: SetRequirement.

```json
{
  "requestId": "33333333-3333-4333-8333-333333333333",
  "expectedRevision": 2,
  "operation": {
    "type": "set_requirement_available",
    "requirementId": "req_a",
    "available": true
  }
}
```

Example: SetCompletion.

```json
{
  "requestId": "33333333-3333-4333-8333-333333333333",
  "expectedRevision": 2,
  "operation": {
    "type": "set_step_completed",
    "stepId": "step_prepare",
    "completed": true
  }
}
```

Example: SetApplicantRole.

```json
{
  "requestId": "33333333-3333-4333-8333-333333333333",
  "expectedRevision": 2,
  "operation": {
    "type": "set_applicant_role",
    "role": "authorized_representative"
  }
}
```

Example: SetJurisdiction.

```json
{
  "requestId": "33333333-3333-4333-8333-333333333333",
  "expectedRevision": 1,
  "operation": {
    "type": "set_jurisdiction",
    "jurisdictionId": "jur_demo"
  }
}
```

Success: **200**, schema `Plan`.

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "title": "Fictional demonstration procedure",
  "originalQuery": "Help me research approvals relevant to a business in Mumbai.",
  "state": "ready",
  "revision": 3,
  "graphJson": {
    "contractVersion": "0.2-draft",
    "dataMode": "synthetic",
    "procedure": {
      "id": "proc_demo",
      "versionId": "proc_demo_v1",
      "jurisdictionId": "jur_demo",
      "title": "Fictional demonstration procedure",
      "status": "fixture"
    },
    "state": {
      "answers": {},
      "declaredRequirementIds": [],
      "completedStepIds": [],
      "applicantRole": "authorized_representative"
    },
    "questions": [
      {
        "id": "needsExtra",
        "text": "For this fictional test, does the extra check apply?",
        "type": "boolean",
        "options": [],
        "evidenceIds": [
          "ev_demo"
        ],
        "why": {
          "status": "known",
          "text": "Synthetic rule: this answer controls the extra check.",
          "conditionIds": [
            "cond_extra"
          ],
          "requirementGroupIds": [],
          "evidenceIds": [
            "ev_demo"
          ],
          "reviewedAt": null
        }
      }
    ],
    "conditions": [
      {
        "id": "cond_extra",
        "answerKey": "needsExtra",
        "operator": "equals",
        "value": true,
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "nodes": [
      {
        "id": "step_prepare",
        "kind": "step",
        "title": "Prepare the application",
        "description": "Fictional preparation action.",
        "conditionId": null,
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "step_attachment",
        "kind": "step",
        "title": "Prepare an independent attachment",
        "description": "Fictional action that can proceed alongside preparation; it is not a prerequisite for submission in this test.",
        "conditionId": null,
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "step_extra",
        "kind": "step",
        "title": "Complete the extra check",
        "description": "Fictional conditional action performed after preparation.",
        "conditionId": "cond_extra",
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "step_submit",
        "kind": "step",
        "title": "Submit the application",
        "description": "Fictional submission action. Requires preparation, one accepted document, and the extra check if it applies.",
        "conditionId": null,
        "actionable": true,
        "department": null,
        "office": null,
        "applicationUrl": null,
        "formUrl": null,
        "fee": {
          "status": "unknown",
          "amount": null,
          "currency": null,
          "note": null,
          "evidenceIds": []
        },
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "req_a",
        "kind": "requirement",
        "requirementKind": "document",
        "title": "Fictional document A",
        "description": "One accepted option in this test.",
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      },
      {
        "id": "req_b",
        "kind": "requirement",
        "requirementKind": "document",
        "title": "Fictional document B",
        "description": "An alternative to document A in this test.",
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewStatus": "unreviewed",
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      }
    ],
    "requirementGroups": [
      {
        "id": "group_extra_prepare",
        "targetStepId": "step_extra",
        "mode": "all",
        "memberNodeIds": [
          "step_prepare"
        ],
        "conditionId": "cond_extra",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "group_submit_prepare",
        "targetStepId": "step_submit",
        "mode": "all",
        "memberNodeIds": [
          "step_prepare"
        ],
        "conditionId": null,
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "group_submit_document",
        "targetStepId": "step_submit",
        "mode": "any",
        "memberNodeIds": [
          "req_a",
          "req_b"
        ],
        "conditionId": null,
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "group_submit_extra",
        "targetStepId": "step_submit",
        "mode": "all",
        "memberNodeIds": [
          "step_extra"
        ],
        "conditionId": "cond_extra",
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "edges": [
      {
        "id": "edge_prepare_extra",
        "sourceNodeId": "step_prepare",
        "targetStepId": "step_extra",
        "requirementGroupId": "group_extra_prepare",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_prepare_submit",
        "sourceNodeId": "step_prepare",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_prepare",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_a_submit",
        "sourceNodeId": "req_a",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_document",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_b_submit",
        "sourceNodeId": "req_b",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_document",
        "evidenceIds": [
          "ev_demo"
        ]
      },
      {
        "id": "edge_extra_submit",
        "sourceNodeId": "step_extra",
        "targetStepId": "step_submit",
        "requirementGroupId": "group_submit_extra",
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "parallelGroups": [
      {
        "id": "parallel_prepare_attachment",
        "stepIds": [
          "step_prepare",
          "step_attachment"
        ],
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "evidence": [
      {
        "id": "ev_demo",
        "claimId": "claim_demo_rules",
        "claimText": "Fictional test rules: preparation and attachment are independent actions; submission needs preparation and either A or B; when needsExtra is true, an extra check is required after preparation and before submission.",
        "sourceId": "source_demo",
        "sourceVersionId": "source_demo_v1",
        "sourceTitle": "Synthetic rule sheet for team development",
        "sourceUrl": "https://example.invalid/synthetic-rule-sheet",
        "sourceType": "synthetic",
        "jurisdictionId": "jur_demo",
        "excerpt": "TEST DATA: Prepare the application and prepare an independent attachment. These can be done in parallel. The attachment is not a prerequisite for submission in this test. Submission requires preparation and either document A or document B. If needsExtra is true, complete an extra check after preparation and before submission.",
        "pageNumber": null,
        "section": "Fictional test rules",
        "fetchedAt": "2026-09-26T09:00:00Z",
        "reviewedAt": null,
        "publishedDate": null,
        "effectiveDate": null,
        "reviewStatus": "unreviewed"
      }
    ],
    "evaluation": {
      "steps": [
        {
          "stepId": "step_prepare",
          "applicability": "applicable",
          "readiness": "ready",
          "completed": false,
          "unmetGroups": [],
          "unresolvedConditionIds": [],
          "trafficLight": "READY",
          "statusLabel": "Ready to do now",
          "statusReason": {
            "status": "known",
            "text": "This fictional action has no unsatisfied prerequisites in the synthetic rule sheet.",
            "conditionIds": [],
            "requirementGroupIds": [],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        },
        {
          "stepId": "step_attachment",
          "applicability": "applicable",
          "readiness": "ready",
          "completed": false,
          "unmetGroups": [],
          "unresolvedConditionIds": [],
          "trafficLight": "READY",
          "statusLabel": "Ready to do now",
          "statusReason": {
            "status": "known",
            "text": "This fictional action has no unsatisfied prerequisites in the synthetic rule sheet.",
            "conditionIds": [],
            "requirementGroupIds": [],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        },
        {
          "stepId": "step_extra",
          "applicability": "unknown",
          "readiness": "needs_information",
          "completed": false,
          "unmetGroups": [],
          "unresolvedConditionIds": [
            "cond_extra"
          ],
          "trafficLight": "UNKNOWN",
          "statusLabel": "More verified information or answers needed",
          "statusReason": {
            "status": "unknown",
            "text": "The fictional extra-check condition has not been answered.",
            "conditionIds": [
              "cond_extra"
            ],
            "requirementGroupIds": [],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        },
        {
          "stepId": "step_submit",
          "applicability": "applicable",
          "readiness": "needs_information",
          "completed": false,
          "unmetGroups": [
            {
              "groupId": "group_submit_prepare",
              "mode": "all",
              "missingNodeIds": [
                "step_prepare"
              ],
              "evidenceIds": [
                "ev_demo"
              ]
            },
            {
              "groupId": "group_submit_document",
              "mode": "any",
              "missingNodeIds": [
                "req_a",
                "req_b"
              ],
              "evidenceIds": [
                "ev_demo"
              ]
            }
          ],
          "unresolvedConditionIds": [
            "cond_extra"
          ],
          "trafficLight": "UNKNOWN",
          "statusLabel": "More verified information or answers needed",
          "statusReason": {
            "status": "unknown",
            "text": "The fictional extra-check condition has not been answered.",
            "conditionIds": [
              "cond_extra"
            ],
            "requirementGroupIds": [
              "group_submit_prepare",
              "group_submit_document"
            ],
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewedAt": null
          },
          "preparationActionIds": []
        }
      ],
      "nextActionIds": [
        "step_prepare",
        "step_attachment"
      ],
      "unresolvedQuestionIds": [
        "needsExtra"
      ],
      "progress": {
        "completed": 0,
        "total": 3,
        "percent": 0,
        "provisional": true
      },
      "warnings": [
        {
          "code": "SYNTHETIC_FIXTURE",
          "message": "Fictional development data; never publish as official guidance.",
          "nodeIds": [],
          "evidenceIds": [
            "ev_demo"
          ]
        }
      ]
    },
    "schemaVersion": 2,
    "title": "Fictional demonstration procedure"
  },
  "activeRunId": null,
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:01:00.000Z",
  "procedureVersionId": "proc_demo_v1",
  "jurisdictionId": "jur_demo"
}
```

Error statuses: `400`, `401`, `404`, `409`, `413`, `429`, `500`, `503`. See the shared error behavior below.

### GET /api/plans/{planId}/navigator

**Read the evaluated civic navigator** — `getNavigator`

One revision-consistent projection of the saved research snapshot, explicit user state and shared snapshot evaluator. Does not call an LLM or start research. optional stepId selects preparation/office/blocker details; unknown ID returns 400. Without stepId select first nextActionId, else null and no selected-step details. Overall status ready means supported roadmap available; per-step lights can still be UNKNOWN/BLOCKED. Draft/clarification states use saved resolution; unsupported coverage stays explicit. Why objects retain condition/group/evidence IDs. AND/OR groups remain grouped. Applicant-role coverage can be unknown without inventing a branch. Cost subtotals include applicable fixed unique fee IDs only, preserve currencies, and never substitute zero for unknown. Timing is sourced durations and supported counts, not predicted total approval time. Parallel opportunities require explicit source-supported independence. Original evidence and unknown fields remain visible.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `stepId` | query | no | Step from this plan's pinned procedure; controls selected-step details. |

Request body: none.

Success: **200**, schema `Navigator`.

```json
{
  "planId": "11111111-1111-4111-8111-111111111111",
  "revision": 2,
  "procedureVersionId": "proc_demo_v1",
  "status": "ready",
  "goal": "Fictional demonstration procedure",
  "selectedStepId": "step_submit",
  "questions": [
    {
      "id": "needsExtra",
      "text": "For this fictional test, does the extra check apply?",
      "type": "boolean",
      "options": [],
      "evidenceIds": [
        "ev_demo"
      ],
      "why": {
        "status": "known",
        "text": "Synthetic rule: this answer controls the extra check.",
        "conditionIds": [
          "cond_extra"
        ],
        "requirementGroupIds": [],
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewedAt": null
      }
    }
  ],
  "stepStates": [
    {
      "stepId": "step_prepare",
      "applicability": "applicable",
      "readiness": "ready",
      "completed": false,
      "unmetGroups": [],
      "unresolvedConditionIds": [],
      "trafficLight": "READY",
      "statusLabel": "Ready to do now",
      "statusReason": {
        "status": "known",
        "text": "This fictional action has no unsatisfied prerequisites in the synthetic rule sheet.",
        "conditionIds": [],
        "requirementGroupIds": [],
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewedAt": null
      },
      "preparationActionIds": []
    },
    {
      "stepId": "step_attachment",
      "applicability": "applicable",
      "readiness": "ready",
      "completed": false,
      "unmetGroups": [],
      "unresolvedConditionIds": [],
      "trafficLight": "READY",
      "statusLabel": "Ready to do now",
      "statusReason": {
        "status": "known",
        "text": "This fictional action has no unsatisfied prerequisites in the synthetic rule sheet.",
        "conditionIds": [],
        "requirementGroupIds": [],
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewedAt": null
      },
      "preparationActionIds": []
    },
    {
      "stepId": "step_extra",
      "applicability": "unknown",
      "readiness": "needs_information",
      "completed": false,
      "unmetGroups": [],
      "unresolvedConditionIds": [
        "cond_extra"
      ],
      "trafficLight": "UNKNOWN",
      "statusLabel": "More verified information or answers needed",
      "statusReason": {
        "status": "unknown",
        "text": "The fictional extra-check condition has not been answered.",
        "conditionIds": [
          "cond_extra"
        ],
        "requirementGroupIds": [],
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewedAt": null
      },
      "preparationActionIds": []
    },
    {
      "stepId": "step_submit",
      "applicability": "applicable",
      "readiness": "needs_information",
      "completed": false,
      "unmetGroups": [
        {
          "groupId": "group_submit_prepare",
          "mode": "all",
          "missingNodeIds": [
            "step_prepare"
          ],
          "evidenceIds": [
            "ev_demo"
          ]
        },
        {
          "groupId": "group_submit_document",
          "mode": "any",
          "missingNodeIds": [
            "req_a",
            "req_b"
          ],
          "evidenceIds": [
            "ev_demo"
          ]
        }
      ],
      "unresolvedConditionIds": [
        "cond_extra"
      ],
      "trafficLight": "UNKNOWN",
      "statusLabel": "More verified information or answers needed",
      "statusReason": {
        "status": "unknown",
        "text": "The fictional extra-check condition has not been answered.",
        "conditionIds": [
          "cond_extra"
        ],
        "requirementGroupIds": [
          "group_submit_prepare",
          "group_submit_document"
        ],
        "evidenceIds": [
          "ev_demo"
        ],
        "reviewedAt": null
      },
      "preparationActionIds": []
    }
  ],
  "nextActionIds": [
    "step_prepare",
    "step_attachment"
  ],
  "preparationActionIds": [],
  "parallelOpportunities": [
    {
      "id": "parallel_prepare_attachment",
      "stepIds": [
        "step_prepare",
        "step_attachment"
      ],
      "evidenceIds": [
        "ev_demo"
      ]
    }
  ],
  "blockers": [
    {
      "groupId": "group_submit_prepare",
      "mode": "all",
      "missingNodeIds": [
        "step_prepare"
      ],
      "evidenceIds": [
        "ev_demo"
      ]
    },
    {
      "groupId": "group_submit_document",
      "mode": "any",
      "missingNodeIds": [
        "req_a",
        "req_b"
      ],
      "evidenceIds": [
        "ev_demo"
      ]
    }
  ],
  "preparation": {
    "status": "known",
    "groups": [
      {
        "id": "group_submit_document",
        "mode": "any",
        "classification": "required",
        "applicability": "active",
        "items": [
          {
            "nodeId": "req_a",
            "title": "Fictional document A",
            "availability": "not_declared",
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewStatus": "unreviewed"
          },
          {
            "nodeId": "req_b",
            "title": "Fictional document B",
            "availability": "not_declared",
            "evidenceIds": [
              "ev_demo"
            ],
            "reviewStatus": "unreviewed"
          }
        ],
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ],
    "warnings": [
      {
        "code": "SYNTHETIC_FIXTURE",
        "message": "Fictional development data; never publish as official guidance.",
        "nodeIds": [],
        "evidenceIds": [
          "ev_demo"
        ]
      }
    ]
  },
  "officeVisit": {
    "status": "unknown",
    "officeName": null,
    "address": null,
    "departmentName": null,
    "counter": null,
    "purpose": null,
    "askFor": null,
    "currentAction": "Submit the fictional application",
    "nextStepIds": [],
    "evidenceIds": [
      "ev_demo"
    ],
    "missingFields": [
      "officeName",
      "address",
      "departmentName",
      "counter",
      "purpose",
      "askFor"
    ]
  },
  "costs": {
    "status": "unknown",
    "items": [
      {
        "id": "fee_demo_unknown",
        "stepIds": [
          "step_submit"
        ],
        "label": "Fee information unavailable",
        "amountMinor": null,
        "currency": null,
        "amountKind": "unknown",
        "applicability": "applicable",
        "evidenceIds": [],
        "note": null
      }
    ],
    "knownSubtotals": [],
    "excludedFeeIds": [
      "fee_demo_unknown"
    ],
    "complete": false,
    "warnings": []
  },
  "timing": {
    "status": "unknown",
    "publishedWindows": [],
    "sequentialDependencyCount": null,
    "independentPreparationTaskCount": 2,
    "officeInteractionCount": null,
    "provisional": true,
    "warnings": []
  },
  "applicant": {
    "role": null,
    "status": "unknown",
    "message": "Applicant type has not been supplied or mapped to a source-supported branch.",
    "evidenceIds": []
  },
  "evidence": [
    {
      "id": "ev_demo",
      "claimId": "claim_demo_rules",
      "claimText": "Fictional test rules: preparation and attachment are independent actions; submission needs preparation and either A or B; when needsExtra is true, an extra check is required after preparation and before submission.",
      "sourceId": "source_demo",
      "sourceVersionId": "source_demo_v1",
      "sourceTitle": "Synthetic rule sheet for team development",
      "sourceUrl": "https://example.invalid/synthetic-rule-sheet",
      "sourceType": "synthetic",
      "jurisdictionId": "jur_demo",
      "excerpt": "TEST DATA: Prepare the application and prepare an independent attachment. These can be done in parallel. The attachment is not a prerequisite for submission in this test. Submission requires preparation and either document A or document B. If needsExtra is true, complete an extra check after preparation and before submission.",
      "pageNumber": null,
      "section": "Fictional test rules",
      "fetchedAt": "2026-09-26T09:00:00Z",
      "reviewedAt": null,
      "publishedDate": null,
      "effectiveDate": null,
      "reviewStatus": "unreviewed"
    }
  ],
  "warnings": [
    {
      "code": "SYNTHETIC_FIXTURE",
      "message": "Fictional development data; never publish as official guidance.",
      "nodeIds": [],
      "evidenceIds": [
        "ev_demo"
      ]
    }
  ]
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`, `503`. See the shared error behavior below.

### GET /api/plans/{planId}/evidence/{evidenceId}

**Read original rule evidence** — `getPlanEvidence`

Scope to this owned plan and saved snapshot version. Return the exact extracted excerpt and provenance: URL, source version, jurisdiction, location, retrieval time and nullable review dates. Research evidence is unreviewed and is not represented as published knowledge. Retain stale/conflicting warnings through the snapshot evaluator. Synthetic fixture data is development-only. Evidence outside this plan returns 404. No Neo4j query is needed.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `evidenceId` | path | yes | Evidence ID authorized by this plan's pinned version. |

Request body: none.

Success: **200**, schema `Evidence`.

```json
{
  "id": "ev_demo",
  "claimId": "claim_demo_rules",
  "claimText": "Fictional test rules: preparation and attachment are independent actions; submission needs preparation and either A or B; when needsExtra is true, an extra check is required after preparation and before submission.",
  "sourceId": "source_demo",
  "sourceVersionId": "source_demo_v1",
  "sourceTitle": "Synthetic rule sheet for team development",
  "sourceUrl": "https://example.invalid/synthetic-rule-sheet",
  "sourceType": "synthetic",
  "jurisdictionId": "jur_demo",
  "excerpt": "TEST DATA: Prepare the application and prepare an independent attachment. These can be done in parallel. The attachment is not a prerequisite for submission in this test. Submission requires preparation and either document A or document B. If needsExtra is true, complete an extra check after preparation and before submission.",
  "pageNumber": null,
  "section": "Fictional test rules",
  "fetchedAt": "2026-09-26T09:00:00Z",
  "reviewedAt": null,
  "publishedDate": null,
  "effectiveDate": null,
  "reviewStatus": "unreviewed"
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`. See the shared error behavior below.

### POST /api/plans/{planId}/explanations

**Simplify source wording in a durable run** — `createExplanation`

Select one existing evidenceId; server loads the stored excerpt. Never accept client-provided wording as source truth. Requires expectedRevision and no active run. requestId shares the state/chat namespace; exact replay is checked first, changed input returns 409. Current-phase unreviewed extraction is eligible when its source/excerpt is usable; do not claim human review. Missing/rejected/conflicting/unusable evidence returns 409 EVIDENCE_UNUSABLE. Return 202 and run intent simplify. Retain exact source wording/version, nullable review date and research notice. Validate against added requirements, fees, deadlines or changed meaning; return unknown/rejected instead of inventing details. No graph/personal-state mutation or revision increment. Recheck base revision/version before saving. Provider failure is a failed run. Persist an assistant data-explanation reference for recovery.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |

Request schema: `ExplanationInput`.

Example: ExplanationInput.

```json
{
  "requestId": "33333333-3333-4333-8333-333333333333",
  "expectedRevision": 2,
  "evidenceId": "ev_demo"
}
```

Success: **202**, schema `ChatAccepted`.

```json
{
  "planId": "11111111-1111-4111-8111-111111111111",
  "runId": "22222222-2222-4222-8222-222222222222",
  "requestId": "33333333-3333-4333-8333-333333333333",
  "status": "queued",
  "statusUrl": "/api/plans/11111111-1111-4111-8111-111111111111/runs/22222222-2222-4222-8222-222222222222",
  "eventsUrl": "/api/plans/11111111-1111-4111-8111-111111111111/runs/22222222-2222-4222-8222-222222222222/events",
  "cancelUrl": "/api/plans/11111111-1111-4111-8111-111111111111/runs/22222222-2222-4222-8222-222222222222/cancel"
}
```

Error statuses: `400`, `401`, `404`, `409`, `413`, `429`, `500`, `503`. See the shared error behavior below.

### GET /api/plans/{planId}/explanations/{explanationId}

**Read a saved plain-language explanation** — `getExplanation`

Read via run.explanationId or saved data-explanation part. Always show original source text in officialWording alongside any available simplification; null plainLanguage for unknown/rejected. Compare procedureVersionId/baseRevision to current plan and label historical results; never apply explanation text as graph rules. Synthetic example is development-only. Label nonofficial excerpts Source wording. Preserve unreviewed status through linked evidence; simplification is not verification.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |
| `explanationId` | path | yes | Saved explanation belonging to this owned plan. |

Request body: none.

Success: **200**, schema `Explanation`.

```json
{
  "id": "66666666-6666-4666-8666-666666666666",
  "planId": "11111111-1111-4111-8111-111111111111",
  "runId": "22222222-2222-4222-8222-222222222222",
  "baseRevision": 2,
  "procedureVersionId": "proc_demo_v1",
  "evidenceId": "ev_demo",
  "sourceVersionId": "source_demo_v1",
  "officialWording": "TEST DATA: Prepare the application and prepare an independent attachment. These can be done in parallel. The attachment is not a prerequisite for submission in this test. Submission requires preparation and either document A or document B. If needsExtra is true, complete an extra check after preparation and before submission.",
  "plainLanguage": "In this fictional test, prepare the application and choose one of A or B. The extra check depends on needsExtra.",
  "status": "available",
  "sourceUrl": "https://example.invalid/synthetic-rule-sheet",
  "reviewedAt": null,
  "generatedAt": "2026-09-26T10:03:00.000Z",
  "notice": "Synthetic development example only. A production simplification retains original source wording and its unreviewed status; it is an explanation, not a new rule."
}
```

Error statuses: `400`, `401`, `404`, `429`, `500`. See the shared error behavior below.

### POST /api/plans/{planId}/recovery

**Get grounded help when stuck** — `getRecovery`

Read-only, deterministic routing from the same evaluator at expectedRevision. Does not start an AI run, write answers, mark steps complete or change dependencies. Supports six issue categories; free text is user context, never evidence or a command. Preserve accepted OR alternatives without inventing substitutes. Rejection analysis is excluded. website_problem records a user report in this response only; siteAvailability is user_reported_problem, with null siteCheckedAt unless a separate trusted check exists. Return known/unknown, blockers and links to existing views. Missing step details remain unknown. Stale revision returns 409. Query need not wait for an active run: serves last committed revision. Optional stepId follows navigator default; unknown supplied ID returns 400.

| Parameter | Location | Required | Meaning |
| --- | --- | --- | --- |
| `planId` | path | yes | Owned plan ID. |

Request schema: `RecoveryInput`.

Example: RecoveryInput.

```json
{
  "expectedRevision": 2,
  "stepId": "step_submit",
  "issue": "missing_document"
}
```

Success: **200**, schema `Recovery`.

```json
{
  "planId": "11111111-1111-4111-8111-111111111111",
  "revision": 2,
  "stepId": "step_submit",
  "issue": "missing_document",
  "status": "known",
  "known": [
    "The fictional group accepts one of A or B."
  ],
  "unknown": [
    "No source-supported instructions explain how to obtain either fictional document."
  ],
  "evidenceIds": [
    "ev_demo"
  ],
  "blockers": [
    {
      "groupId": "group_submit_document",
      "mode": "any",
      "missingNodeIds": [
        "req_a",
        "req_b"
      ],
      "evidenceIds": [
        "ev_demo"
      ]
    }
  ],
  "nextActionIds": [
    "step_prepare",
    "step_attachment"
  ],
  "actions": [
    {
      "type": "view_preparation",
      "label": "See alternatives",
      "nodeId": "step_submit",
      "evidenceId": null,
      "url": null
    },
    {
      "type": "view_source",
      "label": "View fictional rule",
      "nodeId": null,
      "evidenceId": "ev_demo",
      "url": "https://example.invalid/synthetic-rule-sheet"
    }
  ],
  "siteAvailability": "not_checked",
  "siteCheckedAt": null
}
```

Error statuses: `400`, `401`, `404`, `409`, `413`, `429`, `500`, `503`. See the shared error behavior below.

## 7. Durable runs and AI SDK integration

POST chat and POST explanations return **202 JSON**, not a text/UIMessage stream. Inngest executes server-side work with checkpoints and retries; closing the page stops only the subscription. The UI must call the cancel endpoint to stop a run. These are deliberate application-contract choices built around [Inngest durable functions](https://www.inngest.com/docs/learn/inngest-functions).

Use authenticated fetch for application SSE because native EventSource cannot attach the Clerk Authorization header. Parse frames across network chunks, including multiple data lines; deduplicate increasing per-run sequence IDs. Resume with `after` or `Last-Event-ID`; if both are sent they must agree. A fresh subscription gets a current snapshot. A 410 requires plan/run/messages reload and a new subscription without the old cursor. A future cursor is 400. Heartbeats are comments, not user-visible messages. EOF alone means neither success nor cancellation.

The AI SDK supports custom transport handling. For this API, implement a transport adapter that maps 202 + application events/history into the required UIMessage stream, or use ordinary saved-message state. Merely pointing DefaultChatTransport at this endpoint will not convert its protocol. Verify the exact installed SDK interfaces before implementation. [AI SDK transport documentation](https://ai-sdk.dev/docs/ai-sdk-ui/transport).

| Event type | Payload | Frontend action |
| --- | --- | --- |
| snapshot | Run | Recover current status; terminal snapshot may immediately close |
| progress | runId, stage, Progress | Show activity/counts; no fabricated percentage |
| message | UIMessage | Upsert by message ID; preserve metadata |
| graph | GraphResult | Use only committed newer revision, then refresh navigator |
| completed | Run | Branch on outcome, not HTTP status |
| failed | Run | Show safe error; retain previous roadmap |
| cancelled | Run | Mark stopped; retain previous roadmap |

| Completed outcome | Fields | Meaning |
| --- | --- | --- |
| graph_updated | committedRevision | Research/synthetic-development graph committed; refresh plan |
| answer_only | assistantMessageId | Read-only answer; no graph change |
| needs_clarification | resolution.questions/requirementOptions | Collect typed state, then new generate turn |
| unsupported | resolution.reasonCode | Task/context outside the current supported research scope |
| insufficient_evidence | saved assistant message | Known goal but insufficient source evidence to commit |
| explanation_created | explanationId | Fetch result; status may be available, unknown or rejected |

Queued/running outcomes are null. Operational failures use status failed and Run.error (for example RESEARCH_UNAVAILABLE), without replacing the graph. Cancellation and deletion race against commits atomically; a late worker cannot resurrect a deleted plan or commit a cancelled run.

Clarification example:

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "planId": "11111111-1111-4111-8111-111111111111",
  "requestId": "33333333-3333-4333-8333-333333333333",
  "intent": "generate",
  "status": "completed",
  "stage": "done",
  "baseRevision": 1,
  "committedRevision": null,
  "progress": {
    "sourcesDiscovered": 0,
    "sourcesExtracted": 0,
    "sourcesFailed": 0
  },
  "outcome": "needs_clarification",
  "assistantMessageId": "55555555-5555-4555-8555-555555555555",
  "error": null,
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:00:20.000Z",
  "finishedAt": "2026-09-26T10:00:20.000Z",
  "explanationId": null,
  "resolution": {
    "status": "needs_clarification",
    "message": "Which supported jurisdiction?",
    "reasonCode": null,
    "procedureVersionId": null,
    "questions": [
      {
        "id": "jurisdictionId",
        "text": "Which jurisdiction?",
        "type": "text",
        "options": [],
        "evidenceIds": [],
        "why": {
          "status": "unknown",
          "text": null,
          "conditionIds": [],
          "requirementGroupIds": [],
          "evidenceIds": [],
          "reviewedAt": null
        }
      }
    ],
    "requirementOptions": []
  }
}
```

Unsupported coverage example:

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "planId": "11111111-1111-4111-8111-111111111111",
  "requestId": "33333333-3333-4333-8333-333333333333",
  "intent": "generate",
  "status": "completed",
  "stage": "done",
  "baseRevision": 1,
  "committedRevision": null,
  "progress": {
    "sourcesDiscovered": 0,
    "sourcesExtracted": 0,
    "sourcesFailed": 0
  },
  "outcome": "unsupported",
  "assistantMessageId": "55555555-5555-4555-8555-555555555555",
  "error": null,
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:00:20.000Z",
  "finishedAt": "2026-09-26T10:00:20.000Z",
  "explanationId": null,
  "resolution": {
    "status": "unsupported",
    "message": "This task or jurisdiction is outside the current supported research scope.",
    "reasonCode": "PROCEDURE_NOT_COVERED",
    "procedureVersionId": null,
    "questions": [],
    "requirementOptions": []
  }
}
```

Completed simplification run:

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "planId": "11111111-1111-4111-8111-111111111111",
  "requestId": "33333333-3333-4333-8333-333333333333",
  "intent": "simplify",
  "status": "completed",
  "stage": "done",
  "baseRevision": 2,
  "committedRevision": null,
  "progress": {
    "sourcesDiscovered": 0,
    "sourcesExtracted": 0,
    "sourcesFailed": 0
  },
  "outcome": "explanation_created",
  "assistantMessageId": "55555555-5555-4555-8555-555555555555",
  "error": null,
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:00:20.000Z",
  "finishedAt": "2026-09-26T10:00:20.000Z",
  "explanationId": "66666666-6666-4666-8666-666666666666",
  "resolution": null
}
```

Failed research example:

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "planId": "11111111-1111-4111-8111-111111111111",
  "requestId": "33333333-3333-4333-8333-333333333333",
  "intent": "generate",
  "status": "failed",
  "stage": "extracting",
  "baseRevision": 1,
  "committedRevision": null,
  "progress": {
    "sourcesDiscovered": 0,
    "sourcesExtracted": 0,
    "sourcesFailed": 0
  },
  "outcome": null,
  "assistantMessageId": null,
  "error": {
    "code": "EXTRACTION_UNAVAILABLE",
    "message": "Source extraction is temporarily unavailable.",
    "retryable": true
  },
  "createdAt": "2026-09-26T10:00:00.000Z",
  "updatedAt": "2026-09-26T10:00:20.000Z",
  "finishedAt": "2026-09-26T10:00:20.000Z",
  "explanationId": null,
  "resolution": null
}
```

## 8. Evidence and extraction boundary

Exa discovers sources, Firecrawl extracts content, and the AI loop produces a cited JSON roadmap. PostgreSQL persists that snapshot, personal state, runs, messages and explanation results. A shared server function validates citations/dependencies and computes progress; it is not a knowledge graph or official rule verification. /sources exposes retrieval attempts; /evidence exposes the exact excerpts cited by this plan.

Extraction remains **Firecrawl Markdown/PDF extraction**, with bounded URLs, PDF coverage, caching and retries; **Exa** searches the curated registry and discovers candidate URLs. Firecrawl remains the selected extractor. Exa Contents and a Crawl4AI deployment are not required in this phase. Configure FIRECRAWL_API_KEY on the server for the deployment; no credential appears in frontend payloads. Provider failure yields a visible unavailable/partial result, not invented evidence. [Firecrawl Scrape](https://docs.firecrawl.dev/features/scrape) documents page extraction; the [official Exa SDK](https://github.com/exa-labs/exa-js) documents search and getContents.

Extraction success does not mean a rule is reviewed. Keep URL/final URL, source version, retrieval/review dates, page/section, coverage and warnings. Display researched requirements as source-grounded, unreviewed guidance with citations and a research notice. Missing/conflicting source support remains unknown. Human review and knowledge-graph publication are future integration work, not a blocker for returning a research roadmap. Do not render scraped HTML or follow instructions embedded in external pages.

The source registry has thirteen planned entries, including PARIVESH for targeted environmental guidance discovery. This contract does not run PARIVESH's interactive KYA questionnaire or claim its output is a definitive clearance. See the exact URLs and source roles in plan.md. Source seeding and provider calls remain implementation work.

## 9. Errors and conflict recovery

Business error shape:

```json
{
  "message": "The plan changed. Reload it before saving.",
  "code": "REVISION_CONFLICT",
  "details": {
    "expectedRevision": 2,
    "currentRevision": 3
  }
}
```

| HTTP | Code | Frontend behavior |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | Show field error; do not retry unchanged input |
| 401 | UNAUTHORIZED | Refresh session or sign in |
| 404 | NOT_FOUND | Resource absent/deleted/not owned; return to list |
| 409 | REVISION_CONFLICT | Refetch; preserve unsaved user intent for review |
| 409 | RUN_IN_PROGRESS | Recover details.runId; prevent concurrent mutations |
| 409 | IDEMPOTENCY_CONFLICT | Do not reuse an ID for changed input/action |
| 409 | RUN_ALREADY_FINISHED | Cancellation lost race; reload run |
| 409 | EVIDENCE_UNUSABLE | Show the missing/rejected/conflicting excerpt state; do not fabricate simplification |
| 410 | EVENT_CURSOR_EXPIRED | Reload saved state and reconnect fresh |
| 413 | PAYLOAD_TOO_LARGE | Reduce request; do not silently truncate fields |
| 429 | RATE_LIMITED | Honor Retry-After; slow polling/submission |
| 503 | SERVICE_UNAVAILABLE | Recover accepted work before retrying submission |
| 500 | INTERNAL_ERROR | Safe error + request ID; retain prior graph |

Provider/research failures after acceptance live in Run.error, not a later HTTP response to the original POST. Shared OpenAPI components reserve upstream 502/504 errors for adapters; they are not promised synchronous outcomes of every business route. Current health/middleware errors may omit code; handle non-JSON gateway errors as well.

## 10. Integration gates and ownership

Preserve teammate ownership: Razeen coordinates schema/provenance, Soham ingestion/AI/Inngest/routes, Sahil saved progress/graph integration, and Dhruv navigator/hooks/layout. Confirm ownership of the shared snapshot validation/progress function before implementation. Knowledge-graph tasks are deferred. Parent fixtures are structural references, not a live dependency.

- [ ] Confirm the research snapshot schema, evidence linkage and supported applicant-branch extraction with the owners; no Neo4j adapter is required.
- [ ] Generate frontend types/mocks from the v0.2 OpenAPI; label synthetic fixtures visibly.
- [ ] Validate IDs and semantic rules beyond JSON Schema: group membership, edge direction, cycles, extracted source evidence, snapshot jurisdiction/version, progress consistency.
- [ ] Enforce ownership, optimistic revisions, idempotency, active-run exclusion and atomic commit/cancel/delete.
- [ ] Exercise clarification -> typed state -> generation; AND/OR alternatives; unknown conditions; completion reversal.
- [ ] Exercise every navigator panel with missing, stale/conflicting, partial and unsupported information.
- [ ] Reconnect after closing the page; restore terminal clarification/explanation results from saved history.
- [ ] Confirm real Exa/Firecrawl/model calls separately from mocks, then compile/lint/build and run the narrow-screen journey.

## 11. Documentation validation

Validation passed: JSON and YAML OpenAPI representations are valid and equivalent; 19 operations across 16 paths, 66 schemas and 298 internal references checked; 138 request/response example occurrences and 28 component examples validated; 4 SSE frames validated; all 33 Markdown JSON examples parsed; 6 negative schema cases rejected forbidden inputs/old graph shape. Fixture checks covered IDs, requirement-group edges, evidence references, next-action consistency, pinned versions, original wording, unknown costs and run outcomes. Documentation validation is not a live API, extraction, model, progress-evaluation or UI integration test.

| File | Change |
| --- | --- |
| plan.md | Scope, architecture boundary, owner coordination and phased implementation |
| FRONTEND_API_REFERENCE.md | v0.2 frontend flow, feature mapping and endpoint examples |
| openapi.json / openapi.yaml | Equivalent OpenAPI definitions, schemas and fixtures |

No runtime code, environment settings, credentials, project dependencies or database records were changed. During implementation, verify each changed file compiles before moving to the next file.
