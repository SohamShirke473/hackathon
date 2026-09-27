# Multi-Agent Research Plan

Extend `hackathon` using one Primary Agent and up to three parallel Sub-Agents, with existing Inngest workflows and PostgreSQL storage.

The Primary splits the confirmed request into focused research tasks. Each Sub-Agent searches with Exa and reads bounded page text to compare relevance, authority, freshness, and jurisdiction. Only its selected references proceed to Firecrawl. Retrieve individual pages without recursive crawling; retain Exa text for PDFs instead of paying for PDF parsing.

Sub-Agents return cited findings, conflicts, and unknowns. The Primary can assign one targeted gap task, then combines evidence and checks the final answer against source passages and confirmed context. Unsupported procedures fall back to clearly labelled source cards. Chat can research missing information without changing the saved roadmap.

Reduce waiting through parallel branches, cached source reuse, duplicate-request suppression, bounded excerpts, and limited retries. Default budgets allow 90 seconds for research and 60 seconds for finalization, excluding queue and storage overhead. Stream branch progress throughout.

Reserve Firecrawl credits atomically across agents, with a configurable three-credit per-run allowance; zero disables paid extraction. Pause further requests when the allowance is exhausted or usage is uncertain. Continue with available evidence and disclose gaps.

Update orchestration, retrieval, contracts, and progress UI. Test concurrency, cancellation, replay, citations, partial failures, and credit limits. Measure latency and quality without promising a fixed speedup. Compile after each code change.
