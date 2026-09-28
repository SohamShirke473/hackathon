import { z } from "zod";
import type { ResearchProgress, ResearchTaskProgress } from "./contracts.ts";

export const taskSchema = z.object({
  title: z.string().min(1).max(100),
  question: z.string().min(3).max(700),
  query: z.string().min(3).max(500),
});
export const researchPlanSchema = z.object({
  tasks: z.array(taskSchema).max(3),
  reason: z.string().min(1).max(700),
});
export const selectionSchema = z.object({
  selected: z.array(z.object({ sourceId: z.string(), reason: z.string().min(10).max(500) })).max(2),
  nextQuery: z.string().min(3).max(500).nullable(),
});
export const reportSchema = z.object({
  findings: z.array(z.object({
    claim: z.string().min(1).max(1200),
    citations: z.array(z.object({ sourceId: z.string(), passageId: z.string() })).min(1).max(4),
  })).max(12),
  unknowns: z.array(z.string().max(500)).max(8),
  conflicts: z.array(z.string().max(500)).max(6),
});
/** A missing optional notes array must not discard independently valid findings. */
export function normalizeResearchReport(input: unknown): z.infer<typeof reportSchema> {
  const raw = z.object({ findings: z.array(z.unknown()) }).passthrough().parse(input);
  const notes = (value: unknown, limit: number) => (Array.isArray(value) ? value : [])
    .map(item => typeof item === "string" ? item : item && typeof item === "object"
      ? Object.values(item).filter(v => typeof v === "string").join("; ") : "")
    .filter(Boolean).slice(0, limit).map(item => item.slice(0, 500));
  return reportSchema.parse({
    findings: raw.findings.flatMap(item => {
      const parsed = reportSchema.shape.findings.element.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }).slice(0, 12),
    unknowns: notes(raw.unknowns, 8), conflicts: notes(raw.conflicts, 6),
  });
}
export const gapSchema = z.object({ task: taskSchema.nullable(), reason: z.string().max(700) });
export const answerSchema = z.object({
  answer: z.string().min(1).max(12000),
  citations: z.array(z.object({ sourceId: z.string(), passageId: z.string() })).max(30),
});
export type ResearchTask = z.infer<typeof taskSchema> & { id: string };
export type ResearchReport = z.infer<typeof reportSchema> & { taskId: string };
export type ResearchOperation = {
  status: "running" | "done" | "failed";
  kind: "search" | "preview" | "extract" | "model" | "firecrawl";
  reserved: number;
  result?: unknown;
};
export type ResearchState = {
  startedAt: number;
  deadline: number;
  finalDeadline?: number;
  limits: { searches: number; previews: number; extractions: number; modelCalls: number; firecrawlCredits: number };
  tasks: Array<ResearchTask & { status: ResearchTaskProgress["status"] }>;
  reports: ResearchReport[];
  operations: Record<string, ResearchOperation>;
  firecrawlPaused: boolean;
  firecrawlCreditsReported: number;
  notice: string | null;
};
export function researchProgress(state: ResearchState): ResearchProgress {
  const operations = Object.values(state.operations);
  return {
    tasks: state.tasks.map(({ id, title, status }) => ({ id, title, status })),
    searches: operations.filter(op => op.kind === "search").length,
    modelCalls: operations.filter(op => op.kind === "model").length,
    firecrawlCreditsReserved: operations.filter(op => op.kind === "firecrawl").reduce((sum, op) => sum + op.reserved, 0),
    firecrawlCreditsReported: state.firecrawlCreditsReported,
    firecrawlCreditLimit: state.limits.firecrawlCredits,
    firecrawlPaused: state.firecrawlPaused,
    notice: state.notice,
    elapsedMs: Math.max(0, Date.now() - state.startedAt),
  };
}
