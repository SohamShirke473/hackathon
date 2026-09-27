/** Bounded real-provider smoke check. No live database writes or user plans are involved. */
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { log } from "node:console";
process.env.AUTH_MODE = "local-test";
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "warn";
process.env.RAG_ENABLED = "false";
process.env.MULTI_AGENT_ENABLED = "true";
process.env.FIRECRAWL_MAX_CREDITS_PER_RUN = process.env.SMOKE_FIRECRAWL_CREDITS === "0" ? "0" : "1";
const { CivicService } = await import("../src/modules/civic/service.ts");
const { MemoryStore } = await import("../src/modules/civic/store.ts");
const { WebRetrieval, sites } = await import("../src/modules/civic/providers.ts");
const { AiSdkDriver } = await import("../src/modules/civic/agent.ts");
const { researchWorkflow } = await import("../src/modules/civic/worker.ts");
const { loadEnv } = await import("../src/config/env.ts");
const { id } = await import("../src/modules/civic/domain.ts");
const env = loadEnv();
if (!env.EXA_API_KEY || !(env.MODEL_PROVIDER === "gateway" ? env.AI_GATEWAY_API_KEY : env.NIM_API_KEY))
  throw new Error("Configure Exa and the model provider in api/.env before this smoke check.");
class SmokeRetrieval extends WebRetrieval { override async registry() { return sites; } }
const retrieval = new SmokeRetrieval({ exaKey: env.EXA_API_KEY, firecrawlKey: env.FIRECRAWL_API_KEY });
const service = new CivicService(new MemoryStore());
const question = "For a demonstration: explain the process for an adult applying for a fresh ordinary Indian passport in Mumbai, Maharashtra, before submitting any application. Research the steps, documents, prerequisites, fees and published timelines. Keep unsupported details unknown.";
let plan = await service.create("local-multi-agent-smoke", id(), { query: question });
const input = (intent: "intake" | "generate") => ({ requestId: id(), expectedRevision: plan.revision, intent,
  message: { id: id(), role: "user" as const, parts: [{ type: "text" as const, text: question }] } });
const intake = await service.start("local-multi-agent-smoke", plan.id, input("intake"));
await service.activate(plan.id, intake.runId);
await service.finish(plan.id, intake.runId, { outcome: "intake_ready", intakeQuestions: [], text: "Explicit demonstration context supplied." });
plan = (await service.get("local-multi-agent-smoke", plan.id)).plan;
plan = await service.intake("local-multi-agent-smoke", plan.id, { requestId: id(), expectedRevision: plan.revision, operation: { type: "confirm" } });
const run = await service.start("local-multi-agent-smoke", plan.id, input("generate"));
const started = performance.now();
const timer = setInterval(() => {
  void service.get("local-multi-agent-smoke", plan.id).then(record => {
    const active = record.runs[run.runId].run;
    log(JSON.stringify({ elapsedSeconds: Math.round((performance.now() - started) / 1000), stage: active.stage,
      tasks: active.progress.research?.tasks.map(task => ({ title: task.title, status: task.status })) }));
  });
}, 10000);
try {
  await researchWorkflow(service, new AiSdkDriver(), retrieval, async (_name, task) => task(), plan.id, run.runId);
  const record = await service.get("local-multi-agent-smoke", plan.id);
  const saved = record.runs[run.runId];
  const summary = { elapsedSeconds: Math.round((performance.now() - started) / 1000),
    outcome: saved.run.outcome, steps: record.plan.graphJson.nodes.length, dependencies: record.plan.graphJson.edges.length,
    sourceReviewOnly: record.plan.graphJson.evaluation.warnings.some(w => w.code === "SOURCE_REVIEW_ONLY"),
    progress: saved.run.progress, warnings: record.plan.graphJson.evaluation.warnings,
    answer: record.messages.at(-1)?.parts, sources: saved.sources.map(s => ({ url: s.url, provider: s.provider, status: s.extractionStatus })),
    reports: saved.research?.reports,
    operations: Object.entries(saved.research?.operations ?? {}).map(([key, op]) => ({ key, kind: op.kind, status: op.status,
      ...(key.startsWith("final-") ? { result: op.result } : {}) })),
  };
  await mkdir("artifacts", { recursive: true });
  await writeFile("artifacts/multi-agent-live.json", JSON.stringify(summary, null, 2) + "\n");
  log(JSON.stringify({ ...summary, answer: undefined, sources: undefined, operations: undefined, warnings: undefined, reports: undefined }, null, 2));
} catch (error) {
  log("Live research check failed:", error instanceof Error ? error.name : "UnknownError");
  process.exitCode = 1;
} finally { clearInterval(timer); }
