# Admin analytics definitions

`GET /api/admin/analytics?days=30` accepts 7, 14, 30 or 90 days; default 30.
The existing Clerk session and admin allow-list are required. Unknown query
parameters and unsupported ranges return 400. No new tables or writes are used.

## Time and scope

Days are calendar dates in Asia/Kolkata. The selected range starts at midnight
on its first date and ends at the response's `generatedAt`; today is partial.
The previous comparison covers the preceding equally sized calendar-day window.
Retained, non-deleted plans are included, including team testing. Do not describe
this as unique users, production adoption, or complete historical usage.

- Plan cards, funnel and request/keyword rankings: plans created in the range,
  showing their **current** progress, not progress as it stood at period end.
- AI request bars/statuses: runs submitted in the range, including failures,
  cancellations and separate retry runs. Intake means preparing questions, not
  the number of questions answered by users.
- Outcomes/citation coverage: completed runs whose `finishedAt` is in range.
  A run from an older plan can contribute even if that plan is outside the cohort.
- Activity: plan creation dates; follow-up request submission dates; successful
  generation/revision completion dates. No click/step interaction series is inferred.
- Repeated keywords count once per plan. Unicode scripts are preserved; filler
  removal is currently English only. These are words, not inferred topics.

## Citation coverage

Denominator: completed generate/revise/ask runs in the completion-date range.
Numerator: those with a complete assistant message whose explicit `evidenceIds`
resolve to an HTTP(S) source in that run's committed graph revision, or its base
revision for a follow-up. Missing snapshots do not count as verified references.
Fetched `sourceIds` alone do not count. Missing evidence, unsupported requests and
clarifications remain in the eligible completed-run denominator. Intake, failed,
cancelled and pending runs do not. Empty denominators yield null, displayed as —.
This measures attached citations, not truth, claim-level support, or official review.

Evidence gaps and clarifications are independent outcome counts, shown in a
collapsed Research details section. They must not be added to citation coverage
as mutually exclusive slices, or silently removed from the underlying totals.

## Retrieval and verification

PostgreSQL projects only fields required by analytics; the backend aggregates the
projection. Prompts, scraped text, message bodies, tool logs and embeddings are not
transferred. This remains a bounded hackathon-scale read, not a new event warehouse.

Tests: `node --import tsx --test api/test/admin*.test.ts` from the repository root.
The loopback-only `web/test/admin-analytics-preview.html` seeds synthetic query
responses for rendering checks. It is not used by the production dashboard.

No exact historical step-completion trends or interaction events are claimed.
If those are introduced later, add timestamped, idempotent event storage first.
