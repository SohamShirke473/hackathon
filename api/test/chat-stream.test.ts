import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { DefaultChatTransport, readUIMessageStream, type UIMessage } from "ai";
import type { ModelDriver } from "../src/modules/civic/agent.ts";
process.env.NODE_ENV = "test";
process.env.AUTH_MODE = "local-test";
process.env.LOG_LEVEL = "fatal";
const { createApp } = await import("../src/app.ts");
const { MemoryStore } = await import("../src/modules/civic/store.ts");
const { CivicService } = await import("../src/modules/civic/service.ts");
const { id } = await import("../src/modules/civic/domain.ts");
const { researchWorkflow } = await import("../src/modules/civic/worker.ts");
const checkpoint = async <T>(_name: string, task: () => Promise<T>) => task();
const noRetrieval = {
  registry: async () => {
    throw new Error("Chat must not query the registry");
  },
  search: async () => {
    throw new Error("Chat must not browse");
  },
  extract: async () => {
    throw new Error("Chat must not extract");
  },
  searchKnowledge: async () => {
    throw new Error("Chat must not query RAG");
  },
};
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
const verdict = (supported: boolean) => ({
  calls: [
    { id: id(), name: "verify", input: { supported, reasons: supported ? [] : ["Unsupported claim"] } },
  ],
  messages: [],
  text: "",
});

test(
  "SDK stream delivers a draft before verification, persists one answer, and resumes without another run",
  { timeout: 15000 },
  async (t) => {
    const service = new CivicService(new MemoryStore());
    const plan = await service.create("alice", id(), { query: "Help me understand my saved plan" });
    const server = createApp({ service, owner: (req) => req.header("X-Test-Owner") ?? "alice" }).listen(
      0,
      "127.0.0.1",
    );
    await once(server, "listening");
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/plans/${plan.id}/chat-stream`;
    const input = {
      requestId: id(),
      expectedRevision: 1,
      intent: "ask",
      message: { id: id(), role: "user", parts: [{ type: "text", text: "What do we know?" }] },
    };
    const transport = new DefaultChatTransport({ api, prepareSendMessagesRequest: () => ({ body: input }) });
    const stream = await transport.sendMessages({
      trigger: "submit-message",
      chatId: plan.id,
      messageId: undefined,
      messages: [],
      abortSignal: undefined,
    });
    const runId = (await service.get("alice", plan.id)).plan.activeRunId!;
    const release = deferred();
    t.after(release.resolve);
    let draftSeen = false;
    const received: UIMessage[] = [];
    const consume = (async () => {
      for await (const message of readUIMessageStream({ stream, terminateOnError: true })) {
        received.push(structuredClone(message));
        const answer = message.parts.find((p) => p.type === "data-answer") as
          { data: { text: string; state: string } } | undefined;
        if (answer?.data.text === "A **live** draft" && answer.data.state === "streaming") {
          assert.equal((await service.run("alice", plan.id, runId)).run.status, "running");
          draftSeen = true;
          release.resolve();
        }
      }
    })();
    const model: ModelDriver = {
      async streamAnswer(_messages, _signal, publish) {
        await publish("A **live** draft");
        await release.promise;
        await publish("Saved sources do not establish the answer.");
        return "Saved sources do not establish the answer.";
      },
      async decide() {
        return verdict(true);
      },
    };
    await researchWorkflow(service, model, noRetrieval, checkpoint, plan.id, runId);
    await consume;
    assert.ok(draftSeen);
    const saved = await service.get("alice", plan.id);
    assert.equal(saved.messages.filter((m) => m.role === "assistant").length, 1);
    assert.equal(saved.messages.at(-1)!.id, runId);
    assert.equal(saved.messages.at(-1)!.metadata.completionState, "complete");
    assert.equal(received.at(-1)!.id, runId);
    const resume = new DefaultChatTransport({
      api,
      prepareReconnectToStreamRequest: () => ({ api: `${api}?runId=${runId}` }),
    });
    const replay = await resume.reconnectToStream({ chatId: plan.id });
    assert.ok(replay);
    const resumed: UIMessage[] = [];
    for await (const message of readUIMessageStream({ stream: replay!, terminateOnError: true }))
      resumed.push(message);
    assert.equal(resumed.at(-1)!.id, runId);
    assert.equal(Object.keys((await service.get("alice", plan.id)).runs).length, 1);
    assert.equal((await fetch(`${api}?runId=${runId}`, { headers: { "X-Test-Owner": "bob" } })).status, 404);
    assert.equal(
      (
        await fetch(api, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...input, intent: "generate" }),
        })
      ).status,
      400,
    );
  },
);

test("rejected streamed drafts are cleared and never saved as completed answers", async () => {
  const service = new CivicService(new MemoryStore());
  const plan = await service.create("alice", id(), { query: "Help me with this procedure" });
  const accepted = await service.start("alice", plan.id, {
    requestId: id(),
    expectedRevision: 1,
    intent: "ask",
    message: { id: id(), role: "user", parts: [{ type: "text", text: "What is the fee?" }] },
  });
  let calls = 0;
  const model: ModelDriver = {
    async streamAnswer(_m, _s, publish) {
      calls++;
      await publish("An unsupported fee");
      return "An unsupported fee";
    },
    async decide() {
      return verdict(false);
    },
  };
  await researchWorkflow(service, model, noRetrieval, checkpoint, plan.id, accepted.runId);
  const saved = await service.get("alice", plan.id);
  assert.equal(calls, 2);
  assert.equal(saved.runs[accepted.runId].run.outcome, "insufficient_evidence");
  assert.ok(!JSON.stringify(saved.messages).includes("An unsupported fee"));
  assert.ok(
    saved.runs[accepted.runId].events.some(
      (e) => e.type === "message" && e.data.parts[0].type === "text" && e.data.parts[0].text === "",
    ),
  );
});

test("cancelled chat cannot publish more tokens or commit an answer", async () => {
  const service = new CivicService(new MemoryStore());
  const plan = await service.create("alice", id(), { query: "Help with my plan" });
  const accepted = await service.start("alice", plan.id, {
    requestId: id(),
    expectedRevision: 1,
    intent: "ask",
    message: { id: id(), role: "user", parts: [{ type: "text", text: "Explain it" }] },
  });
  await service.activate(plan.id, accepted.runId);
  await service.publishAnswer(plan.id, accepted.runId, "Draft");
  await service.cancel("alice", plan.id, accepted.runId);
  await assert.rejects(service.publishAnswer(plan.id, accepted.runId, "More"));
  await assert.rejects(service.finish(plan.id, accepted.runId, { outcome: "answer_only", text: "Final" }));
  assert.equal(
    (await service.get("alice", plan.id)).messages.filter((m) => m.role === "assistant").length,
    0,
  );
});
