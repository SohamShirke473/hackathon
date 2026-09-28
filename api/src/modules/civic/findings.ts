import { z } from "zod";
import type { Graph, Plan, StepNode } from "./contracts.ts";
import { CivicError, emptyGraph, fingerprint, id, unknownWhy } from "./domain.ts";
import { validateGraph, type ExtractedSource } from "./graph.ts";

const citation = z.object({
  sourceId: z.string(),
  passageId: z.string().min(1).optional(),
  excerpt: z.string().min(1).max(1200).optional(),
}).refine(ref => !!ref.passageId || !!ref.excerpt, "Select a passageId or supply an exact excerpt");

export const documentGroupSchema = z.object({
  mode: z.enum(["all", "any"]),
  classification: z.enum(["required", "recommended", "informational"]),
  items: z.array(z.object({
    title: z.string().min(1).max(150),
    description: z.string().min(1).max(1800),
    citation,
  })).min(1).max(12),
});
export const documentFields = {
  documentGroups: z.array(documentGroupSchema).max(8).optional(),
  noDocumentsCitation: citation.optional(),
};
export const documentRefreshSchema = z.object({
  steps: z.array(z.object({ stepId: z.string(), ...documentFields })).max(12),
});

/** Stable server-owned quotations avoid asking the model to retype PDF/Markdown formatting. */
export function sourcePassages(source: ExtractedSource, maxChars = Infinity) {
  const passages: Array<{ id: string; text: string }> = [];
  for (let offset = 0; offset < source.markdown.length;) {
    let end = Math.min(offset + 1100, source.markdown.length);
    if (end < source.markdown.length) {
      const window = source.markdown.slice(offset, end);
      const boundary = window.lastIndexOf("\n\n");
      if (boundary > 300) end = offset + boundary + 2;
      else if (window.lastIndexOf(" ") > 300) end = offset + window.lastIndexOf(" ") + 1;
    }
    if (end > maxChars) break;
    const text = source.markdown.slice(offset, end).trim();
    if (text) passages.push({ id: `passage_${fingerprint([source.id, source.versionId, offset]).slice(0, 16)}`, text });
    offset = end;
  }
  return passages;
}

/** RAG hits come first, including relevant passages beyond the old prefix window. */
export function modelSourcePassages(source: ExtractedSource, maxChars: number) {
  const all = sourcePassages(source);
  const selected = source.excerpts.flatMap(excerpt =>
    all.filter(passage => passage.id === excerpt.id && passage.text === excerpt.text));
  const ordered = [...selected, ...all.filter(passage => !selected.some(p => p.id === passage.id))];
  let size = 0;
  return ordered.filter(passage => {
    if (size + passage.text.length > maxChars) return false;
    size += passage.text.length;
    return true;
  });
}
export const findingsSchema = z.object({
  summary: z.string().min(1).max(1800),
  steps: z
    .array(
      z.object({
        title: z.string().min(1).max(150),
        description: z.string().min(1).max(1800),
        citation,
        supportingCitations: z.array(citation).max(3).optional(),
        ...documentFields,
      }),
    )
    .max(12),
  // Relations must have their own quotation; array order never implies a dependency.
  dependencies: z
    .array(z.object({ before: z.number().int().min(0), after: z.number().int().min(0), citation }))
    .max(20),
  unknowns: z.array(z.string().min(1).max(350)).max(12),
});
export type Findings = z.infer<typeof findingsSchema>;

/** Keep independently valid entries; never turn malformed text into an uncited step. */
export function retainValidFindings(input: unknown): Findings {
  const strict = findingsSchema.safeParse(input);
  if (strict.success) return strict.data;
  const raw = z.object({ steps: z.array(z.unknown()) }).passthrough().parse(input);
  const indexMap = new Map<number, number>();
  const steps = raw.steps.flatMap((step, index) => {
    const parsed = findingsSchema.shape.steps.element.safeParse(step);
    if (!parsed.success || indexMap.size >= 12) return [];
    indexMap.set(index, indexMap.size);
    return [parsed.data];
  });
  // An explicit, well-formed empty result is allowed above. Malformed entries
  // are still errors when nothing can be salvaged, rather than a silent success.
  if (!steps.length) throw new CivicError(400, "INVALID_GRAPH", "No valid finding entries remain");
  const dependencies = (Array.isArray(raw.dependencies) ? raw.dependencies : []).flatMap(value => {
    const parsed = findingsSchema.shape.dependencies.element.safeParse(value);
    if (!parsed.success || !indexMap.has(parsed.data.before) || !indexMap.has(parsed.data.after)) return [];
    return [{ ...parsed.data, before: indexMap.get(parsed.data.before)!, after: indexMap.get(parsed.data.after)! }];
  }).slice(0, 20);
  const unknowns = (Array.isArray(raw.unknowns) ? raw.unknowns : []).filter((x): x is string => typeof x === "string" && !!x.trim())
    .slice(0, 11).map(x => x.slice(0, 350));
  unknowns.push("Some generated entries were malformed and omitted. The remaining steps still require source-grounding verification; process coverage may be incomplete.");
  return findingsSchema.parse({ summary: "Partial findings retained from valid cited entries.", steps, dependencies, unknowns });
}

export function findingsGraph(plan: Plan, input: unknown, sources: ExtractedSource[]): Graph {
  const findings = findingsSchema.parse(input);
  const resolve = (ref: z.infer<typeof citation>) => {
    const source = sources.find(s => s.id === ref.sourceId);
    if (!source && ref.passageId) {
      // Repair an unknown ID only; a real source paired with another source's passage is rejected.
      const matches = sources.flatMap(s => sourcePassages(s).filter(p => p.id === ref.passageId).map(p => ({ sourceId: s.id, excerpt: p.text })));
      if (matches.length === 1) return matches[0];
    }
    return { sourceId: ref.sourceId, excerpt: ref.passageId
      ? (source && sourcePassages(source).find(p => p.id === ref.passageId)?.text) || ""
      : ref.excerpt ?? "" };
  };
  const steps = findings.steps.map(step => ({ ...step, citation: resolve(step.citation),
    supportingCitations: (step.supportingCitations ?? []).map(resolve) }));
  const dependencies = findings.dependencies.map(dep => ({ ...dep, citation: resolve(dep.citation) }));
  const textKey = (text: string) => text.replace(/\s+/g, " ").trim();
  const grounded = (ref: { sourceId: string; excerpt: string }) =>
    !!ref.excerpt.trim() && sources.some(
      (source) => source.id === ref.sourceId && source.extractionStatus !== "failed" &&
        !!source.retrievedAt && textKey(source.markdown).includes(textKey(ref.excerpt)),
    );
  // A bad quotation must not discard other findings that have exact source support.
  // Claim meaning is still checked by the verifier after assembling this partial graph.
  const kept = steps.map((step, index) => ({ step, index })).filter(({ step }) => grounded(step.citation));
  if (!kept.length) throw new CivicError(400, "INVALID_GRAPH", "No findings have exact source quotations");
  const graph = emptyGraph(plan.title);
  const jurisdictionId = plan.jurisdictionId ?? "unverified-jurisdiction";
  graph.dataMode = "research";
  graph.procedure = {
    id: `research_${plan.id}`,
    versionId: id(),
    jurisdictionId,
    title: plan.title,
    status: "research",
  };
  const cite = (claim: string, ref: { sourceId: string; excerpt: string }) => {
    const source = sources.find(
      (s) => s.id === ref.sourceId && s.extractionStatus !== "failed" && s.markdown.trim(),
    );
    if (!source) throw new CivicError(400, "INVALID_GRAPH", "Finding references an unavailable source");
    const evidenceId = `evidence_${graph.evidence.length + 1}`;
    graph.evidence.push({
      id: evidenceId,
      claimId: evidenceId,
      claimText: claim,
      sourceId: source.id,
      sourceVersionId: source.versionId,
      sourceTitle: source.title,
      sourceUrl: source.finalUrl ?? source.url,
      sourceType:
        source.authority === "official"
          ? "official"
          : source.authority === "community"
            ? "community"
            : "third_party",
      jurisdictionId,
      excerpt: ref.excerpt,
      pageNumber: null,
      section: null,
      fetchedAt: source.retrievedAt!,
      publishedDate: null,
      effectiveDate: null,
      reviewedAt: null,
      reviewStatus: "unreviewed",
    });
    return [evidenceId];
  };
  graph.nodes = kept.map(({ step, index }): StepNode => ({
    id: `step_${index + 1}`,
    kind: "step",
    title: step.title,
    description: step.description,
    evidenceIds: [step.citation, ...step.supportingCitations.filter(grounded)]
      .flatMap(ref => cite(`${step.title}: ${step.description}`, ref)),
    reviewStatus: "unreviewed",
    conditionId: null,
    actionable: false,
    department: null,
    office: null,
    applicationUrl: null,
    formUrl: null,
    fee: { status: "unknown", amount: null, currency: null, note: null, evidenceIds: [] },
    why: unknownWhy(),
  }));
  for (const { step, index } of kept) {
    const targetStepId = `step_${index + 1}`;
    for (const [groupIndex, group] of (step.documentGroups ?? []).entries()) {
      const items = group.items.map(item => ({ ...item, ref: resolve(item.citation) }));
      // Do not silently turn an OR group into a mandatory single document when
      // an alternative loses its citation. Keep the whole group unresolved.
      if (!items.every(item => grounded(item.ref))) continue;
      const groupId = `documents_${index + 1}_${groupIndex + 1}`;
      const memberNodeIds = items.map((item, itemIndex) => {
        const nodeId = `${groupId}_${itemIndex + 1}`;
        graph.nodes.push({ id: nodeId, kind: "requirement", requirementKind: "document",
          title: item.title, description: item.description, reviewStatus: "unreviewed",
          evidenceIds: cite(`${item.title}: ${item.description}`, item.ref), why: unknownWhy() });
        return nodeId;
      });
      graph.requirementGroups.push({ id: groupId, targetStepId, mode: group.mode,
        classification: group.classification, memberNodeIds, conditionId: null,
        evidenceIds: graph.nodes.filter(n => memberNodeIds.includes(n.id)).flatMap(n => n.evidenceIds) });
      for (const member of memberNodeIds) graph.edges.push({ id: `edge_${member}`,
        sourceNodeId: member, targetStepId, requirementGroupId: groupId,
        evidenceIds: graph.nodes.find(n => n.id === member)!.evidenceIds });
    }
  }
  for (const [index, dependency] of dependencies.entries()) {
    const before = graph.nodes.find((node) => node.id === `step_${dependency.before + 1}`),
      after = graph.nodes.find((node) => node.id === `step_${dependency.after + 1}`);
    if (!before || !after || before === after || !grounded(dependency.citation)) continue;
    const evidenceIds = cite(`${before.title} is a prerequisite for ${after.title}`, dependency.citation);
    const groupId = `group_${index + 1}`;
    graph.requirementGroups.push({
      id: groupId,
      targetStepId: after.id,
      mode: "all",
      memberNodeIds: [before.id],
      conditionId: null,
      evidenceIds,
    });
    graph.edges.push({
      id: `edge_${index + 1}`,
      sourceNodeId: before.id,
      targetStepId: after.id,
      requirementGroupId: groupId,
      evidenceIds,
    });
  }
  graph.evaluation.warnings = [
    {
      code: "RESEARCH_NOT_REVIEWED",
      message: "Source-based research; not officially verified.",
      nodeIds: [],
      evidenceIds: [],
    },
    {
      code: "PARTIAL_RESEARCH",
      message: "Showing the findings gathered so far. Only explicitly supported dependencies are connected.",
      nodeIds: [],
      evidenceIds: [],
    },
    {
      code: "MISSING_EVIDENCE",
      message:
        findings.unknowns.join(" ") ||
        "Completeness, local applicability, required documents, fees and timelines need verification.",
      nodeIds: [],
      evidenceIds: [],
    },
  ];
  for (const { step, index } of kept) {
    if (!step.noDocumentsCitation || step.documentGroups?.length) continue;
    const ref = resolve(step.noDocumentsCitation);
    if (grounded(ref)) graph.evaluation.warnings.push({ code: "NO_DOCUMENTS_REQUIRED",
      message: "The cited source explicitly says no documents are required for this step.",
      nodeIds: [`step_${index + 1}`], evidenceIds: cite("No documents required for this step", ref) });
  }
  if (kept.length < steps.length) graph.evaluation.warnings.push({
    code: "CITATIONS_DROPPED",
    message: `${steps.length - kept.length} proposed step(s) could not be matched to source passages and were omitted. This is not a complete procedure.`,
    nodeIds: [], evidenceIds: [],
  });
  return validateGraph(graph, sources);
}

/** Last resort: show the actual extracts, never turn an unverified summary into rules. */
export function sourceReviewGraph(plan: Plan, sources: ExtractedSource[]): Graph | null {
  const readable = sources
    .filter((s) => s.extractionStatus !== "failed" && s.markdown.trim() && s.retrievedAt)
    .slice(0, 6);
  if (!readable.length) return null;
  const graph = findingsGraph(
    plan,
    {
      summary: "Extracted sources are available; procedural details could not be verified.",
      steps: readable.map((s) => {
        // RAG-selected passages may contain the answer beyond the portal's navigation prefix.
        const excerpt = modelSourcePassages(s, 1200)[0]?.text ?? s.markdown.trim().slice(0, 1200);
        return {
          title: `Review source: ${s.title}`.slice(0, 150),
          description: excerpt,
          citation: { sourceId: s.id, excerpt },
        };
      }),
      dependencies: [],
      unknowns: [
        "These cards show source extracts, not verified procedure steps. No process order or document requirements have been inferred.",
      ],
    },
    readable,
  );
  graph.evaluation.warnings.push({
    code: "SOURCE_REVIEW_ONLY",
    message: "Research could not verify a procedure. This graph preserves the extracted sources for review.",
    nodeIds: [],
    evidenceIds: [],
  });
  for (const node of graph.nodes) if (node.kind === "step") node.actionable = false;
  return graph;
}
