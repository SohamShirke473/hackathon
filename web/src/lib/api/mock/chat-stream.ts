import { createUIMessageStream, createUIMessageStreamResponse } from "ai"
import { mockPlansApi } from "./mock-api.ts"
import type { ChatInput } from "../types.ts"

/** Synthetic demo adapter; never sends mock plans to the authenticated API. */
export async function mockChatResponse(
  planId: string,
  input: ChatInput | string
) {
  const runId =
    typeof input === "string"
      ? input
      : (await mockPlansApi.submitChat(planId, input)).runId
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: "start", messageId: runId })
      const run = await mockPlansApi.watchRun(planId, runId, (run) => {
        writer.write({
          type: "data-run",
          data: { runId, stage: run.stage },
          transient: true,
        })
      })
      if (run.status !== "completed") throw new Error("Demo answer stopped.")
      const message = (await mockPlansApi.listMessages(planId)).data.find(
        (m) => m.id === run.assistantMessageId
      )
      if (!message) throw new Error("Demo answer unavailable.")
      writer.write({
        type: "data-answer",
        id: runId,
        data: {
          text: message.parts.map((p) => p.text).join("\n"),
          state: "complete",
        },
      })
      writer.write({
        type: "message-metadata",
        messageMetadata: message.metadata,
      })
      writer.write({ type: "finish", finishReason: "stop" })
    },
    onError: () => "The synthetic demo answer could not be completed.",
  })
  return createUIMessageStreamResponse({ stream })
}
