// Manual live-provider smoke check. Run only when intentionally spending provider credits.
import { CivicService } from "./src/modules/civic/service.ts";
import { MemoryStore } from "./src/modules/civic/store.ts";
import { AiSdkDriver } from "./src/modules/civic/agent.ts";
import { WebRetrieval } from "./src/modules/civic/providers.ts";
import { researchWorkflow, type Checkpoint } from "./src/modules/civic/worker.ts";
import { randomUUID } from "node:crypto";

const service = new CivicService(new MemoryStore(), 180_000);
const owner = "e2e-check";
const query =
  "How do I register a new shop (Shop and Establishment registration) in Mumbai, Maharashtra? I am the owner and have not applied yet.";
const retrieval = new WebRetrieval({
  exaKey: process.env.EXA_API_KEY,
  firecrawlKey: process.env.FIRECRAWL_API_KEY,
  databaseUrl: process.env.DATABASE_URL,
});
const checkpoint: Checkpoint = async (_name, task) => task();
let plan = await service.create(owner, randomUUID(), { query, title: "E2E shop registration" });
try {
  const intake = await service.start(owner, plan.id, {
    requestId: randomUUID(),
    expectedRevision: plan.revision,
    intent: "intake",
    message: { id: randomUUID(), role: "user", parts: [{ type: "text", text: query }] },
  });
  await researchWorkflow(service, new AiSdkDriver(), retrieval, checkpoint, plan.id, intake.runId);
  plan = (await service.get(owner, plan.id)).plan;
  // The fictional query is explicit. Any remaining model questions stay unknown.
  for (const q of plan.intake?.questions ?? [])
    plan = await service.intake(owner, plan.id, {
      requestId: randomUUID(),
      expectedRevision: plan.revision,
      operation: { type: "set_answer", questionId: q.id, answer: { status: "unknown" } },
    });
  plan = await service.intake(owner, plan.id, {
    requestId: randomUUID(),
    expectedRevision: plan.revision,
    operation: { type: "confirm" },
  });
  const accepted = await service.start(owner, plan.id, {
    requestId: randomUUID(),
    expectedRevision: plan.revision,
    intent: "generate",
    message: { id: randomUUID(), role: "user", parts: [{ type: "text", text: query }] },
  });
  await researchWorkflow(service, new AiSdkDriver(), retrieval, checkpoint, plan.id, accepted.runId);
  const record = await service.get(owner, plan.id);
  const run = record.runs[accepted.runId].run;
  console.log(
    JSON.stringify({
      status: run.status,
      outcome: run.outcome,
      state: record.plan.state,
      steps: record.plan.graphJson.nodes.filter((n) => n.kind === "step").length,
      evidence: record.plan.graphJson.evidence.length,
      warnings: record.plan.graphJson.evaluation.warnings.map((w) => w.code),
    }),
  );
  if (run.outcome !== "graph_updated") process.exitCode = 1;
} catch {
  console.error("Live workflow failed; inspect configuration privately.");
  process.exitCode = 1;
}
