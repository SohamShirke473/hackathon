import { z } from "zod";
import type { Graph, Plan, StepNode } from "./contracts.ts";
import { emptyGraph, id, unknownWhy } from "./domain.ts";
import { findingsGraph, retainValidFindings } from "./findings.ts";
import { validateGraph, type ExtractedSource } from "./graph.ts";

/** Best-effort roadmap. Missing references never become fabricated evidence. */
export function draftRoadmap(plan: Plan, input: unknown, sources: ExtractedSource[]): Graph {
  const raw = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const stepSchema = z.object({ title: z.string().trim().min(1).max(150), description: z.string().trim().min(1).max(1800) });
  const proposed = (Array.isArray(raw.steps) ? raw.steps : []).flatMap((value, index) => {
    const parsed = stepSchema.safeParse(value);
    return parsed.success ? [{ ...parsed.data, index }] : [];
  }).slice(0, 12);
  const generic = !proposed.length;
  const steps = generic ? [
    { title: "Confirm the application route", description: `Identify the responsible authority and current application route for ${plan.title}.`, index: 0 },
    { title: "Check eligibility and required documents", description: "Check the authority's current eligibility criteria and document checklist for your situation.", index: 1 },
    { title: "Prepare the application", description: "Gather the listed documents and complete the applicable form. Confirm any fee before paying.", index: 2 },
    { title: "Submit through the official channel", description: "Use the authority's confirmed submission channel and keep the acknowledgement or reference number.", index: 3 },
    { title: "Track the outcome and follow up", description: "Track the application, respond to requests for information and save the final outcome.", index: 4 },
  ] : proposed;
  let grounded: Graph | undefined;
  try { grounded = findingsGraph(plan, retainValidFindings(input), sources); } catch { /* Drafts can be uncited. */ }
  const graph = emptyGraph(plan.title);
  graph.dataMode = "research";
  graph.procedure = { id: `research_${plan.id}`, versionId: id(), jurisdictionId: plan.jurisdictionId ?? "unverified-jurisdiction", title: plan.title, status: "research" };
  // Match actual grounded nodes by their full text, since malformed entries may remap indices.
  graph.nodes = steps.map((step): StepNode => {
    const cited = grounded?.nodes.find(n => n.title === step.title && n.description === step.description);
    return { id: `draft_step_${step.index + 1}`, kind: "step", title: step.title, description: step.description,
      evidenceIds: cited?.evidenceIds ?? [], reviewStatus: "unreviewed", conditionId: null, actionable: false,
      department: null, office: null, applicationUrl: null, formUrl: null,
      fee: { status: "unknown", amount: null, currency: null, note: null, evidenceIds: [] }, why: unknownWhy() };
  });
  const used = new Set(graph.nodes.flatMap(n => n.evidenceIds));
  graph.evidence = grounded?.evidence.filter(e => used.has(e.id)) ?? [];
  const byIndex = new Map(steps.map((step, i) => [step.index, graph.nodes[i].id]));
  const reaches = (from: string, to: string): boolean => from === to || graph.edges.some(e => e.sourceNodeId === from && reaches(e.targetStepId, to));
  const connect = (before: string | undefined, after: string | undefined) => {
    if (!before || !after || reaches(after, before) || reaches(before, after)) return;
    const key = `draft_order_${graph.edges.length + 1}`;
    // Suggested order is informational: it must not lock personal completion as a legal prerequisite.
    graph.requirementGroups.push({ id: key, targetStepId: after, mode: "all", memberNodeIds: [before], conditionId: null, evidenceIds: [], classification: "recommended" });
    graph.edges.push({ id: key, sourceNodeId: before, targetStepId: after, requirementGroupId: key, evidenceIds: [] });
  };
  for (const value of Array.isArray(raw.dependencies) ? raw.dependencies : []) {
    const dep = z.object({ before: z.number().int(), after: z.number().int() }).safeParse(value);
    if (dep.success) connect(byIndex.get(dep.data.before), byIndex.get(dep.data.after));
  }
  for (let i = 1; i < graph.nodes.length; i++) connect(graph.nodes[i - 1].id, graph.nodes[i].id);
  graph.evaluation.warnings = [{ code: "DRAFT_PROCEDURE", message: generic
    ? "General application checklist. Procedure-specific research was unavailable; confirm these suggested steps with the responsible authority."
    : "Best-effort draft. Steps and arrows show a suggested workflow; details and dependencies still need review.", nodeIds: [], evidenceIds: [] },
    { code: "RESEARCH_NOT_REVIEWED", message: "Draft research; not officially verified.", nodeIds: [], evidenceIds: [] }];
  return validateGraph(graph, sources);
}

/** Recover an already generated proposal without another model or retrieval request. */
export function savedDraftProposal(operations: Record<string, { result?: unknown }>): unknown {
  return Object.entries(operations).filter(([key]) => key.startsWith("final-answer:"))
    .sort(([a], [b]) => b.localeCompare(a)).flatMap(([, operation]) => {
      const result = operation.result as { calls?: Array<{ name: string; input: unknown }> } | undefined;
      return result?.calls?.filter(call => call.name === "submitFindings").map(call => call.input) ?? [];
    }).find(input => !!input && typeof input === "object" && Array.isArray((input as { steps?: unknown }).steps) && ((input as { steps: unknown[] }).steps.length > 0));
}
