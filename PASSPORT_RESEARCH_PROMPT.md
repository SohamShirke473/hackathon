# Passport research prompt

Replace the bracketed stage before submitting. Your previous request said police verification was pending, but your Q&A answer said you had not applied. Those stages need different roadmaps; keep the query and Q&A consistent.

```text
I live in Mumbai, Maharashtra and need help with an Indian passport application and police verification.

My current stage is: [not yet applied / application submitted, PSK appointment pending / PSK visit completed, police verification pending / another stage — explain briefly].

Build a practical roadmap starting from my stated stage. Use current official Passport Seva, MEA and Mumbai Police sources where available.

For each relevant step, show:
- What I need to do and where.
- Required documents, originals/copies, and any case-specific alternatives.
- Which earlier steps must be completed first, with a source supporting each connection.
- Published fees and timelines, or clearly mark them unknown.
- Official links and evidence excerpts.

Distinguish a Passport Seva Kendra appointment, the Regional Passport Office and police verification. Identify which office or police channel is relevant to my stage; do not assume the RPO is where police verification takes place. Include the Mumbai RPO address only if verified from an official source.

Show the final graph and a concise result together. Connect steps where evidence establishes a prerequisite. Explain missing connections and unresolved requirements. If research runs out of budget, show the supported partial graph instead of replacing it with a summary-only answer. Do not request identity numbers or my home address.
```

## Applied configuration

| Limit | Before | Now |
|---|---:|---:|
| Search requests | 3 | 6 |
| Extracted URLs | 4 | 8 |
| Ordinary turns, including intake | 8 | 16 |
| Finalisation turns | 2 | 4 |
| PDF pages per URL | 6 | 12 |
| Model-facing characters per source | 12,000 | 24,000 |

All stages continue using the configured shared model. These allowances do not guarantee twice the cost or latency; early completion is still allowed. Existing saved graphs are not automatically rewritten by changing these settings. Start a new research attempt with the corrected stage to use the updated prompt and limits.

## Graph interaction

- Initial fit is capped at 100%; manual zoom can reach 400%.
- Large + / − / fit controls appear at the top right.
- Ordinary wheel scrolling scrolls the page. Ctrl + wheel or pinch zooms the graph; dragging pans it.
- Model-added number prefixes are removed from displayed titles.
- Missing evidence is labelled "Needs verification"; actual unanswered conditions retain "Needs your answer".

## Verification

32 backend tests pass, including continued research after two extracts, recovery of cited connections and dropped citations, and keeping unsupported relations unconnected without endless retries. API and frontend compilation and lint were checked. Browser testing uses synthetic data and confirms the zoom-in control increases the rendered scale. Automated checks use test doubles; public-document synthesis was separately smoke-tested. Local diagnostics and saved-plan repairs are not included in the repository.
