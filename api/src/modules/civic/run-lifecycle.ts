import { CivicError } from "./domain.ts";
import { terminal, type CivicService } from "./service.ts";
import type { Checkpoint } from "./worker.ts";

class InactiveRun extends Error {}
const inactive = { civicRunInactive: true } as const;

/** A late delivery or cancelled step is a normal stop, not a retryable worker failure. */
export async function withRunLifecycle(
  service: CivicService,
  planId: string,
  runId: string,
  checkpoint: Checkpoint,
  work: (checkpoint: Checkpoint) => Promise<unknown>,
) {
  const stopped = async () => {
    const record = await service.store.read(planId);
    return !record || record.deleted || !record.runs[runId] ||
      terminal(record.runs[runId].run) || record.plan.activeRunId !== runId;
  };
  if (await stopped()) return inactive;
  const guarded: Checkpoint = async <T>(name: string, task: () => Promise<T>) => {
    const result = await checkpoint<T | typeof inactive>(name, async () => {
      if (await stopped()) return inactive;
      try {
        return await task();
      } catch (error) {
        if (error instanceof CivicError && error.code === "RUN_INACTIVE" && await stopped()) return inactive;
        throw error;
      }
    });
    if (result && typeof result === "object" && "civicRunInactive" in result) throw new InactiveRun();
    return result as T;
  };
  try {
    return await work(guarded);
  } catch (error) {
    if (error instanceof InactiveRun) return inactive;
    throw error;
  }
}
