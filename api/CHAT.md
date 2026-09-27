# Plan follow-up chat

The frontend uses `@ai-sdk/react` `useChat` and `DefaultChatTransport`. Markdown is rendered with `react-markdown` and `remark-gfm`; raw HTML and remote images are not rendered. Long URLs and tables wrap within the panel.

## Endpoints

- `POST /api/plans/:planId/chat-stream`: accepts the existing `ChatInput` shape with `intent: ask` only. Ownership, revision, active-run and idempotency checks run before streaming. Returns the AI SDK UI-message SSE protocol, not the research endpoint's 202 JSON receipt.
- `GET /api/plans/:planId/chat-stream?runId=<uuid>`: reconnects to the same owned follow-up run, including completed answers; it never starts another job.
- The existing run cancellation endpoint stops the queued/active answer. Closing the panel only disconnects its stream; Inngest continues and the panel reconnects when reopened.

Inngest remains the primary queue. Its worker calls `streamText` using the same configured `researchModel()` as the other AI tasks. Live text snapshots are coalesced roughly every 750 ms and stored as `message` run events. The HTTP adapter relays these approximately once a second as a replaceable `data-answer` part, with a stable run/message ID. This permits correction/retry without appending rejected text. Transient `data-run` parts carry queue/verification status.

Drafts are explicitly labelled while the model grounding check runs. One correction attempt is allowed. Only the accepted answer, or an insufficient-evidence response, is saved in conversation history. A failed or cancelled draft is never committed as a completed answer. This automatic check is not official/human verification.

## RAG scope

Follow-up chat does **not** query shared pgvector RAG, Exa or Firecrawl. It receives the saved graph, exact evidence and ten recent completed conversation messages. Conversation is context, not evidence. Generate/revise research uses RAG as described in [RAG.md](RAG.md); evidence obtained there can later be reused by chat. The chat does not modify graph structure or user answers.

## Verification

`npm test -w api` covers incremental delivery through the actual SDK protocol consumer, persistence, reconnect, ownership, rejected drafts and cancellation. The loopback-only `web/test/chat-preview.html` harness runs with `VITE_USE_MOCK_API=true` to check Markdown, long links, synthetic chat and reopening history. It is not proof of live provider/Inngest acceptance.

Verify each changed file compiles before moving to the next file.
