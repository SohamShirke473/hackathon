import { createUIMessageStream, pipeUIMessageStreamToResponse } from "ai";
import type { Response } from "express";
import { CivicError } from "./domain.ts";
import { terminal, type CivicService } from "./service.ts";

/** Relay resumable Inngest output using the AI SDK UI stream protocol. */
export async function pipePlanChat(
  service: CivicService,
  owner: string,
  planId: string,
  runId: string,
  res: Response,
) {
  let record = await service.run(owner, planId, runId);
  if (record.run.intent !== "ask")
    throw new CivicError(400, "VALIDATION_ERROR", "Only follow-up answers can be streamed here");
  let closed = false;
  res.on("close", () => {
    closed = true;
  });
  const stream = createUIMessageStream({
    onError: () => "The answer stream disconnected. Reconnect to recover the saved answer.",
    execute: async ({ writer }) => {
      writer.write({ type: "start", messageId: runId });
      let previous = "",
        previousStage = "",
        ticks = 0;
      while (!closed) {
        const message = [...record.events].reverse().find((e) => e.type === "message")?.data;
        if (message && "parts" in message) {
          const snapshot = JSON.stringify(message);
          if (snapshot !== previous) {
            writer.write({
              type: "data-answer",
              id: runId,
              data: {
                text: message.parts
                  .filter((p) => p.type === "text")
                  .map((p) => p.text)
                  .join("\n"),
                state: message.metadata.completionState,
              },
            });
            writer.write({ type: "message-metadata", messageMetadata: message.metadata });
            previous = snapshot;
          }
        }
        const progressSnapshot = JSON.stringify([record.run.stage, record.run.progress.research]);
        if (progressSnapshot !== previousStage || ticks++ % 10 === 0) {
          writer.write({ type: "data-run", data: { runId, stage: record.run.stage,
            ...(record.run.progress.research ? { research: record.run.progress.research } : {}) }, transient: true });
          previousStage = progressSnapshot;
        }
        if (terminal(record.run)) {
          if (record.run.status !== "completed") {
            // A cancelled/failed draft must never look like a verified answer.
            writer.write({ type: "data-answer", id: runId, data: { text: "", state: record.run.status } });
            writer.write({
              type: "error",
              errorText: record.run.error?.message ?? "Answer stopped. Send another question when ready.",
            });
          }
          writer.write({
            type: "finish",
            finishReason: record.run.status === "completed" ? "stop" : "error",
          });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (!closed) record = await service.run(owner, planId, runId);
      }
    },
  });
  await pipeUIMessageStreamToResponse({
    response: res,
    stream,
    headers: { "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
