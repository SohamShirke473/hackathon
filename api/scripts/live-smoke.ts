import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { WebRetrieval } from "../src/modules/civic/providers.ts";
import { parse } from "../src/modules/civic/domain.ts";
import type {
  ChatAccepted,
  Plan,
  Run,
  Navigator,
  StateOperation,
  IntakeAnswer,
} from "../src/modules/civic/contracts.ts";

// Exercise the running API + Inngest + real providers. Never substitute fixtures.
const question = "How can I get my passport police verified?";
const base = process.env.LIVE_API_URL ?? "http://127.0.0.1:3000";
if (
  !["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname) ||
  process.env.AUTH_MODE !== "local-test"
)
  throw new Error("Live pre-Clerk checks require a loopback API and AUTH_MODE=local-test");
const provider = process.env.MODEL_PROVIDER ?? "gateway";
const modelKey = provider === "nim" ? "NIM_API_KEY" : "AI_GATEWAY_API_KEY";
const required = ["DATABASE_URL", "EXA_API_KEY", "FIRECRAWL_API_KEY", modelKey];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) throw new Error(`Missing configuration: ${missing.join(", ")}`);
const checks: Array<{ name: string; status: string; detail?: string }> = [];
const created: string[] = [];
let gate = "blocked";
async function call<T>(
  path: string,
  method = "GET",
  body?: unknown,
  status = 200,
  schema?: string,
  headers: Record<string, string> = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (response.status !== status) throw new Error(`${method} ${path}: unexpected HTTP ${response.status}`);
  if (schema) parse(schema, data);
  checks.push({ name: `${method} ${path}`, status: "passed" });
  return data as T;
}
async function wait(accepted: ChatAccepted): Promise<Run> {
  const until = Date.now() + 240000;
  while (Date.now() < until) {
    const run = await call<Run>(accepted.statusUrl, "GET", undefined, 200, "Run");
    if (["completed", "cancelled", "failed"].includes(run.status)) {
      if (run.status !== "completed")
        throw new Error(`Research ${run.status}: ${run.error?.code ?? "no outcome"}`);
      return run;
    }
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }
  throw new Error(
    "Run did not finish within four minutes. Check Inngest registration and provider configuration.",
  );
}
async function research(plan: Plan, text: string) {
  return call<ChatAccepted>(
    `/api/plans/${plan.id}/chat`,
    "POST",
    {
      requestId: randomUUID(),
      expectedRevision: plan.revision,
      intent: plan.state === "ready" ? "revise" : "generate",
      message: { id: randomUUID(), role: "user", parts: [{ type: "text", text }] },
    },
    202,
    "ChatAccepted",
  );
}
try {
  await call("/health", "GET", undefined, 200, "Health");
  await call("/ready", "GET", undefined, 200, "Ready");
  const retrieval = new WebRetrieval({
    databaseUrl: process.env.DATABASE_URL,
    exaKey: process.env.EXA_API_KEY,
    firecrawlKey: process.env.FIRECRAWL_API_KEY,
  });
  const registry = await retrieval.registry();
  if (registry.length < 13) throw new Error("Source registry is missing seed entries");
  checks.push({ name: "seeded registry", status: "passed", detail: `${registry.length} sites` });
  const hits = await retrieval.search(question, ["passportindia.gov.in"], AbortSignal.timeout(30000));
  if (!hits.length) throw new Error("Exa returned no passport search results");
  checks.push({ name: "Exa live discovery", status: "passed" });
  const source = await retrieval.extract(hits[0].url, AbortSignal.timeout(60000));
  checks.push({
    name: "Firecrawl live extraction",
    status: "passed",
    detail: `${source.extractionStatus}: ${source.finalUrl}`,
  });
  let plan = await call<Plan>(
    "/api/plans",
    "POST",
    { query: question, title: "API validation: passport police verification" },
    201,
    "Plan",
    { "Idempotency-Key": randomUUID() },
  );
  created.push(plan.id);
  const path = `/api/plans/${plan.id}`;
  await call("/api/plans", "GET", undefined, 200, "PlanList");
  await call(
    path,
    "PATCH",
    { expectedRevision: plan.revision, title: "Passport API validation" },
    200,
    "PlanMutationReceipt",
  );
  plan = await call<Plan>(path, "GET", undefined, 200, "Plan");
  const intake = await call<ChatAccepted>(
    path + "/chat",
    "POST",
    {
      requestId: randomUUID(),
      expectedRevision: plan.revision,
      intent: "intake",
      message: { id: randomUUID(), role: "user", parts: [{ type: "text", text: question }] },
    },
    202,
    "ChatAccepted",
  );
  await wait(intake);
  plan = await call<Plan>(path, "GET", undefined, 200, "Plan");
  const intakeAnswers = process.env.LIVE_TEST_INTAKE_ANSWERS
    ? (JSON.parse(process.env.LIVE_TEST_INTAKE_ANSWERS) as Record<string, IntakeAnswer>)
    : {};
  for (const q of plan.intake?.questions ?? []) {
    // Missing QA facts remain explicitly unknown; never infer user information.
    plan = await call<Plan>(
      path + "/intake",
      "PATCH",
      {
        requestId: randomUUID(),
        expectedRevision: plan.revision,
        operation: {
          type: "set_answer",
          questionId: q.id,
          answer: intakeAnswers[q.id] ?? { status: "unknown" },
        },
      },
      200,
      "Plan",
    );
  }
  plan = await call<Plan>(
    path + "/intake",
    "PATCH",
    {
      requestId: randomUUID(),
      expectedRevision: plan.revision,
      operation: { type: "confirm" },
    },
    200,
    "Plan",
  );
  let accepted = await research(plan, question),
    run = await wait(accepted);
  // Supply explicit fictional QA context, never infer the user's location or stage.
  // Example format: [{"type":"set_answer","questionId":"...","value":"..."}]
  const answers = process.env.LIVE_TEST_OPERATIONS
    ? (JSON.parse(process.env.LIVE_TEST_OPERATIONS) as StateOperation[])
    : [];
  if (run.outcome === "needs_clarification" && answers.length) {
    plan = await call<Plan>(path, "GET", undefined, 200, "Plan");
    for (const operation of answers)
      plan = await call<Plan>(
        path + "/state",
        "PATCH",
        { requestId: randomUUID(), expectedRevision: plan.revision, operation },
        200,
        "Plan",
      );
    accepted = await research(plan, "Continue with the explicitly supplied test context.");
    run = await wait(accepted);
  }
  const nav = await call<Navigator>(path + "/navigator", "GET", undefined, 200, "Navigator");
  await call(path + "/messages", "GET", undefined, 200, "MessageList");
  await call(path + "/sources", "GET", undefined, 200, "SourceList");
  for (const issue of [
    "missing_document",
    "unclear_step",
    "unknown_destination",
    "website_problem",
    "unknown_next_action",
    "other",
  ])
    await call(
      path + "/recovery",
      "POST",
      { expectedRevision: nav.revision, stepId: nav.selectedStepId, issue },
      200,
      "Recovery",
    );
  const stream = await fetch(base + accepted.eventsUrl, { signal: AbortSignal.timeout(15000) });
  if (!stream.ok) throw new Error("Event replay unavailable");
  for (const line of (await stream.text()).split("\n").filter((s) => s.startsWith("data: ")))
    parse("RunEvent", JSON.parse(line.slice(6)));
  checks.push({ name: "persisted SSE replay", status: "passed" });
  const evidence = nav.evidence[0];
  if (evidence) {
    await call(path + "/evidence/" + encodeURIComponent(evidence.id), "GET", undefined, 200, "Evidence");
    const explanation = await call<ChatAccepted>(
      path + "/explanations",
      "POST",
      { requestId: randomUUID(), expectedRevision: nav.revision, evidenceId: evidence.id },
      202,
      "ChatAccepted",
    );
    const explanationRun = await wait(explanation);
    await call(path + "/explanations/" + explanationRun.explanationId, "GET", undefined, 200, "Explanation");
  }
  plan = await call<Plan>(path, "GET", undefined, 200, "Plan");
  plan = await call<Plan>(
    path + "/state",
    "PATCH",
    {
      requestId: randomUUID(),
      expectedRevision: plan.revision,
      operation: { type: "set_applicant_role", role: "self" },
    },
    200,
    "Plan",
  );
  if (plan.state === "draft")
    plan = await call<Plan>(
      path + "/intake",
      "PATCH",
      {
        requestId: randomUUID(),
        expectedRevision: plan.revision,
        operation: { type: "confirm" },
      },
      200,
      "Plan",
    );
  const cancel = await research(plan, question);
  await call(cancel.cancelUrl, "POST", undefined, 200, "CancelResult");
  if (run.outcome === "graph_updated" && evidence) gate = "passed";
  else
    checks.push({
      name: "complete graph/evidence gate",
      status: "blocked",
      detail: `Outcome: ${run.outcome}. Clarification: ${run.resolution?.message ?? "Inspect saved source coverage."} Supply explicit LIVE_TEST_OPERATIONS for a full-cycle rerun.`,
    });
} catch (error) {
  // Only our sanitized messages are printed; provider exceptions may include requests.
  checks.push({
    name: "live execution",
    status: "failed",
    detail:
      error instanceof Error &&
      /^(GET|POST|PATCH|Run |Research |Source registry|Exa returned|Event replay)/.test(error.message)
        ? error.message
        : "Provider or configuration check failed; inspect configuration privately.",
  });
  gate = "failed";
} finally {
  for (const planId of created) {
    try {
      await call(`/api/plans/${planId}`, "DELETE", undefined, 200, "Deleted");
    } catch {
      checks.push({ name: "test plan cleanup", status: "failed", detail: planId });
      gate = "failed";
    }
  }
  const report = {
    at: new Date().toISOString(),
    mode: "live-pre-clerk",
    model:
      provider === "nim"
        ? (process.env.NIM_MODEL ?? "openai/gpt-oss-20b")
        : (process.env.AI_GATEWAY_MODEL ?? "openai/gpt-5-nano"),
    question,
    gate,
    checks,
  };
  const folder = new URL("../artifacts/", import.meta.url);
  await mkdir(folder, { recursive: true });
  await writeFile(new URL("live-smoke.json", folder), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  if (gate !== "passed") process.exitCode = 1;
}
