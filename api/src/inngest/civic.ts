import type { Inngest } from "inngest";
import { loadEnv } from "../config/env.ts";
import { AiSdkDriver } from "../modules/civic/agent.ts";
import { WebRetrieval } from "../modules/civic/providers.ts";
import { civicService } from "../modules/civic/runtime.ts";
import { researchWorkflow, type Checkpoint } from "../modules/civic/worker.ts";
import { ragRuntime } from "../modules/civic/rag-runtime.ts";
import { dispatchRag } from "./rag.ts";
import { withRunLifecycle } from "../modules/civic/run-lifecycle.ts";

export function civicFunctions(client: Inngest) {
  return [
    client.createFunction(
      {
        id: "civic-research",
        triggers: [{ event: "civic/research.requested" }],
        retries: 2,
        concurrency: [{ limit: 4 }, { limit: 1, key: "event.data.runId" }],
        onFailure: async ({ event }) => {
          const data = event.data.event.data as { planId: string; runId: string };
          await civicService().fail(
            data.planId,
            data.runId,
            "RESEARCH_FAILED",
            "Research failed after bounded retries. Check provider configuration and try again.",
          );
        },
      },
      async ({ event, step }) => {
        const data = event.data as { planId: string; runId: string };
        const env = loadEnv();
        const checkpoint: Checkpoint = async <T>(name: string, task: () => Promise<T>) =>
          (await step.run(name, task)) as T;
        const service = civicService();
        return withRunLifecycle(service, data.planId, data.runId, checkpoint, guarded => researchWorkflow(
          service,
          new AiSdkDriver(),
          new WebRetrieval({
            exaKey: env.EXA_API_KEY,
            firecrawlKey: env.FIRECRAWL_API_KEY,
            databaseUrl: env.DATABASE_URL,
            maxPdfPages: env.RESEARCH_MAX_PDF_PAGES,
            cacheTtlHours: env.SOURCE_CACHE_TTL_HOURS,
            knowledge: ragRuntime()?.store,
          }),
          guarded,
          data.planId,
          data.runId,
        ));
      },
    ),
  ];
}
/** Recoverable dispatch: accepted API requests are already persisted. A send failure
 * leaves the run queued; restart/poll retries the same Inngest event id. */
export function startDispatch(client: Inngest, onError: () => void) {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      // Dispatch only; embedding work executes durably inside Inngest functions.
      await dispatchRag(client).catch(() => onError());
      const service = civicService();
      for (const pending of await service.store.pending()) {
        await client.send({ id: pending.runId, name: "civic/research.requested", data: pending });
        const r = await service.store.read(pending.planId);
        if (r && !r.deleted)
          await service.change(r.owner, pending.planId, (current) => {
            const x = current.runs[pending.runId];
            if (x) x.dispatched = true;
          });
      }
    } catch {
      onError();
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void tick(), 5000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
