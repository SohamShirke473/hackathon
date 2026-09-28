import { z } from "zod";
import { loadEnv } from "../../config/env.ts";
import { logger } from "../../config/logger.ts";
import type { ModelDriver, ModelMode } from "./agent.ts";
import type { Graph, Run } from "./contracts.ts";
import { CivicError, fingerprint } from "./domain.ts";
import { findingsGraph, retainValidFindings, modelSourcePassages, sourcePassages } from "./findings.ts";
import { draftRoadmap, savedDraftProposal } from "./draft-roadmap.ts";
import type { ExtractedSource } from "./graph.ts";
import type { Retrieval } from "./providers.ts";
import { ResearchLedger } from "./research-ledger.ts";
import { answerSchema, gapSchema, normalizeResearchReport, researchPlanSchema, selectionSchema,
  type ResearchReport, type ResearchTask } from "./research-types.ts";
import type { CivicService } from "./service.ts";
import type { Checkpoint } from "./worker.ts";

const canonical = (raw: string) => { const url = new URL(raw); url.hash = ""; return url.href; };
const readable = (source: ExtractedSource) => source.extractionStatus !== "failed" && !!source.markdown.trim();
const verdictSchema = z.object({ supported: z.boolean(), reasons: z.array(z.string()) });

/** Evidence sent to synthesis is bounded, with task-cited passages ahead of page prefixes. */
export function researchSourceView(sources: ExtractedSource[], reports: ResearchReport[] = []) {
  let remaining = 48000;
  const selected = new Set(reports.flatMap(r => r.findings.flatMap(f => f.citations.map(c => `${c.sourceId}:${c.passageId}`))));
  return sources.filter(readable).slice(0, 24).map(source => {
    const all = sourcePassages(source);
    const preferred = all.filter(p => selected.has(`${source.id}:${p.id}`));
    const candidates = [...preferred, ...modelSourcePassages(source, 6000).filter(p => !preferred.some(x => x.id === p.id))];
    const passages = candidates.filter(p => {
      if (p.text.length > remaining) return false;
      remaining -= p.text.length;
      return true;
    });
    return { id: source.id, title: source.title, url: source.finalUrl ?? source.url,
      authority: source.authority, retrievedAt: source.retrievedAt, publishedAt: source.publishedAt,
      partial: source.partial, passages };
  }).filter(source => source.passages.length);
}

export async function multiAgentWorkflow(
  service: CivicService, model: ModelDriver, retrieval: Retrieval, checkpoint: Checkpoint,
  planId: string, runId: string,
): Promise<Run> {
  const env = loadEnv();
  const ledger = new ResearchLedger(service, planId, runId, env);
  await checkpoint("multi-init", async () => { await ledger.init(); return true; });
  const context = await checkpoint("multi-context", async () => {
    const record = await service.workerRecord(planId, runId);
    const job = record.runs[runId];
    const recentChatSources = Object.values(record.runs).filter(r => r.run.intent === "ask" && r.run.status === "completed")
      .slice(-3).flatMap(r => r.sources);
    const saved = [...job.sources, ...(record.sourcesByRevision[String(record.plan.revision)] ?? []), ...recentChatSources]
      .filter(s => readable(s) && s.retrievedAt && Date.parse(s.retrievedAt) > Date.now() - env.SOURCE_CACHE_TTL_HOURS * 3600000);
    await service.saveSources(planId, runId, [...new Map(saved.map(s => [s.id, s])).values()].slice(0, 24));
    return {
      plan: record.plan, intent: job.run.intent,
      request: job.input?.message.parts.map(p => p.text).join("\n") ?? record.plan.originalQuery ?? record.plan.title,
      brief: job.researchBrief ?? record.plan.intake?.brief,
      history: record.messages.filter(m => m.id !== job.input?.message.id && m.metadata.completionState === "complete")
        .slice(-6).map(m => ({ role: m.role, content: m.parts.map(p => p.type === "text" ? p.text : "").join("\n").slice(0, 5000) })),
    };
  });
  const sources = async () => (await service.workerRecord(planId, runId)).runs[runId].sources.filter(readable);
  const call = async (key: string, mode: ModelMode, input: unknown, final = false) =>
    ledger.operation(key, "model", async signal => {
      const decision = await model.decide([{ role: "user", content: JSON.stringify(input) }], signal, mode);
      logger.info({ runId, mode, inputTokens: decision.usage?.inputTokens, outputTokens: decision.usage?.outputTokens }, "multi-agent model usage");
      // Delegated calls are independent: checkpoint only the structured output and usage.
      // Provider response messages can contain large reasoning payloads and are never replayed here.
      return { calls: decision.calls, messages: [], text: decision.text, usage: decision.usage };
    }, final);
  const notice = async (text: string) => ledger.update(state => { state.notice = text; });
  const progress = async (taskId: string, status: "searching" | "assessing" | "extracting" | "completed" | "partial" | "failed") => {
    await ledger.update(state => { const task = state.tasks.find(t => t.id === taskId); if (task) task.status = status; });
    await service.progress(planId, runId, status === "extracting" ? "extracting" : "searching");
  };
  const primaryPlan = await checkpoint("multi-primary-plan", async () => {
    try {
      const decision = await call("primary-plan", "research-plan", {
        request: context.request, originalQuery: context.plan.originalQuery, confirmedContext: context.brief,
        history: context.history, intent: context.intent, maxAgents: env.RESEARCH_MAX_AGENTS,
        savedEvidence: context.plan.graphJson.evidence,
        savedSteps: context.intent === "ask" ? context.plan.graphJson.nodes : undefined,
        sources: researchSourceView(await sources()),
      });
      const result = researchPlanSchema.parse(decision.calls.find(c => c.name === "delegateResearch")?.input);
      if (result.tasks.length || context.intent === "ask") return result.tasks.slice(0, env.RESEARCH_MAX_AGENTS);
    } catch { await service.workerRecord(planId, runId); }
    // Safe fallback uses exactly the supplied request; it never guesses jurisdiction or rules.
    return [{ title: "Research the requested procedure", question: context.request.slice(0, 700),
      query: (context.brief?.searchQuery ?? context.request).slice(0, 500) }];
  });
  const tasks = await checkpoint("multi-assign", () => ledger.update(state => {
    if (!state.tasks.length) state.tasks = primaryPlan.map((task, i) => ({ ...task, id: `research_${i + 1}`, status: "queued" }));
    return state.tasks;
  }));
  if (tasks.length && env.RAG_ENABLED && retrieval.searchKnowledge) {
    await checkpoint("multi-knowledge", async () => {
      try {
        const result = await ledger.operation("knowledge", "preview", signal => retrieval.searchKnowledge!(context.brief?.searchQuery ?? context.request, signal));
        await service.saveSources(planId, runId, result.sources.filter(readable));
      } catch { await service.workerRecord(planId, runId); }
      return true;
    });
  }
  const runTask = async (task: ResearchTask): Promise<ResearchReport> => {
    const known = new Map<string, ExtractedSource>();
    const unknowns: string[] = [];
    let query = task.query;
    try {
      for (let round = 0; round < 2; round++) {
        await progress(task.id, "searching");
        const hits = await ledger.operation(`search:${fingerprint(query)}`, "search", signal => retrieval.search(query, [], signal));
        await ledger.update((state, job) => {
          const urls = new Set(Object.values(state.operations).filter(op => op.kind === "search" && op.status === "done")
            .flatMap(op => (op.result as Array<{ url: string }>).map(hit => canonical(hit.url))));
          job.run.progress.sourcesDiscovered = urls.size;
        });
        // Exa assessment always precedes any Firecrawl request, even when another task is still searching.
        const urls = [...new Set(hits.map(hit => canonical(hit.url)))].slice(0, 3);
        const existing = await sources();
        const cachedExa = urls.flatMap(url => existing.filter(s => s.provider === "exa" && canonical(s.url) === url));
        const missing = urls.filter(url => !cachedExa.some(s => canonical(s.url) === url));
        const previews = missing.length ? await ledger.operation(`preview:${fingerprint([...missing].sort())}`, "preview",
          signal => retrieval.preview!(missing, signal)) : [];
        const assessedSources = [...cachedExa, ...previews].filter(source => urls.includes(canonical(source.url)) && readable(source));
        for (const source of assessedSources) {
          known.set(source.id, source);
        }
        await service.saveSources(planId, runId, assessedSources);
        await progress(task.id, "assessing");
        const choice = await call(`${task.id}:select:${round}`, "research-select", {
          task, confirmedContext: context.brief, anotherSearchAllowed: round === 0,
          candidates: researchSourceView([...known.values()]),
        });
        const selection = selectionSchema.parse(choice.calls.find(c => c.name === "selectReferences")?.input);
        const selected = [...new Set(selection.selected.map(s => s.sourceId))].flatMap(id => known.has(id) ? [known.get(id)!] : []);
        if (selected.length) {
          await progress(task.id, "extracting");
          const results = await Promise.allSettled(selected.map(async preview => {
            const url = canonical(preview.url);
            // PDF parsing is disabled in the credit-capped path; paying for base64 adds no evidence.
            if (/\.pdf$/i.test(new URL(url).pathname)) return;
            const cached = (await sources()).find(s => s.provider === "firecrawl" && canonical(s.url) === url);
            if (cached) { known.set(cached.id, cached); return; }
            const source = await ledger.operation(`extract:${fingerprint(url)}`, "extract", signal => retrieval.extract(url, signal, {
              beforeRequest: async () => {
                signal.throwIfAborted();
                if (!(await ledger.reserveFirecrawl(url))) throw new CivicError(429, "FIRECRAWL_PAUSED", "Firecrawl allowance is paused or exhausted");
              },
              onUsage: credits => ledger.settleFirecrawl(url, credits),
            }));
            known.set(source.id, source);
            await service.saveSource(planId, runId, source);
          }));
          if (results.some(result => result.status === "rejected")) unknowns.push("Some selected pages could not be expanded with Firecrawl; only available excerpts were used.");
        }
        if (!selection.nextQuery || round === 1) break;
        query = selection.nextQuery;
      }
    } catch {
      await service.workerRecord(planId, runId);
      unknowns.push("This research branch stopped at a time/call limit or retrieval failure; coverage may be incomplete.");
    }
    let report: ResearchReport = { taskId: task.id, findings: [], conflicts: [], unknowns };
    try {
      const available = [...new Map([...known.values(), ...await sources()].map(s => [s.id, s])).values()];
      const decision = await call(`${task.id}:report`, "research-report", { task, confirmedContext: context.brief, sources: researchSourceView(available) });
      const proposed = normalizeResearchReport(decision.calls.find(c => c.name === "reportResearch")?.input);
      const supported = proposed.findings.filter(f => f.citations.every(c => available.some(s => s.id === c.sourceId && sourcePassages(s).some(p => p.id === c.passageId))));
      report = { ...proposed, taskId: task.id, findings: supported, unknowns: [...proposed.unknowns, ...unknowns] };
      if (supported.length !== proposed.findings.length) report.unknowns.push("Some proposed findings had invalid citations and were omitted.");
    } catch { await service.workerRecord(planId, runId); }
    await ledger.update(state => { state.reports = [...state.reports.filter(r => r.taskId !== task.id), report]; });
    await progress(task.id, report.findings.length ? report.unknowns.length ? "partial" : "completed" : "partial");
    return report;
  };
  await Promise.all(tasks.map(task => checkpoint(`multi-task-${task.id}`, () => runTask(task))));
  const followUp = await checkpoint("multi-gap-review", async () => {
    const state = await ledger.state();
    // Do not spend a model turn on a follow-up that cannot fit in the remaining allowance.
    const modelCalls = Object.values(state.operations).filter(op => op.kind === "model").length;
    const searches = Object.values(state.operations).filter(op => op.kind === "search").length;
    if (!tasks.length || state.deadline - Date.now() < env.RESEARCH_CALL_TIMEOUT_MS * 2 ||
        modelCalls + 3 >= state.limits.modelCalls - 4 || searches >= state.limits.searches) return null;
    try {
      const decision = await call("primary-gap", "research-gaps", { request: context.request,
        confirmedContext: context.brief, reports: state.reports, sources: researchSourceView(await sources(), state.reports) });
      return gapSchema.parse(decision.calls.find(c => c.name === "reviewCoverage")?.input).task;
    } catch { await service.workerRecord(planId, runId); return null; }
  });
  if (followUp) {
    const task = { ...followUp, id: "research_gap" };
    await checkpoint("multi-assign-gap", () => ledger.update(state => {
      if (!state.tasks.some(t => t.id === task.id)) state.tasks.push({ ...task, status: "queued" });
      return true;
    }));
    await checkpoint("multi-task-gap", () => runTask(task));
  }
  await checkpoint("multi-finalise-start", async () => { await ledger.finalise(); return true; });
  const collected = await checkpoint("multi-collected", async () => ({ sources: await sources(), state: await ledger.state() }));
  const view = researchSourceView(collected.sources, collected.state.reports);
  let feedback: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await checkpoint(`multi-finalise-${attempt}`, async () => {
      try {
        await service.progress(planId, runId, "resolving");
        const decision = await call(`final-answer:${attempt}`, context.intent === "ask" ? "research-answer" : "synthesize", {
          request: context.request, goal: context.plan.originalQuery, researchBrief: context.brief, history: context.history,
          savedEvidence: context.plan.graphJson.evidence,
          savedSteps: context.intent === "ask" ? context.plan.graphJson.nodes : undefined,
          sources: view, reports: collected.state.reports,
          limitations: collected.state.notice, feedback,
        }, true);
        let graph: Graph | undefined;
        let answer: string;
        let evidence: unknown;
        if (context.intent === "ask") {
          const parsed = answerSchema.parse(decision.calls.find(c => c.name === "deliverResearchAnswer")?.input);
          // Saved plan evidence has no passage granularity (it was copied verbatim
          // into the roadmap, not chunked into passages), so a citation grounded in
          // it is valid by sourceId alone; only freshly-collected sources need a
          // matching passageId.
          const savedSourceIds = new Set(context.plan.graphJson.evidence.map(e => e.sourceId));
          if (!parsed.citations.every(c =>
            savedSourceIds.has(c.sourceId) ||
            view.some(s => s.id === c.sourceId && s.passages.some(p => p.id === c.passageId))
          ))
            throw new Error("Answer references an unavailable passage");
          answer = parsed.answer;
          evidence = { saved: context.plan.graphJson.evidence, sources: view };
        } else {
          const parsed = retainValidFindings(decision.calls.find(c => c.name === "submitFindings")?.input);
          graph = findingsGraph(context.plan, parsed, collected.sources);
          const steps = graph.nodes.filter(n => n.kind === "step");
          if (steps.length < parsed.steps.length || (steps.length > 1 && !graph.edges.some(e => steps.some(n => n.id === e.sourceNodeId))))
            throw new Error("Preserve the complete proposed workflow as a draft when citation checks leave it incomplete");
          for (const source of collected.sources.filter(s => s.partial && graph!.evidence.some(e => e.sourceId === s.id)))
            graph.evaluation.warnings.push({ code: "INCOMPLETE_SOURCE", message: `Only partial text was available for ${source.title}.`,
              nodeIds: [], evidenceIds: graph.evidence.filter(e => e.sourceId === source.id).map(e => e.id) });
          if (collected.state.notice) graph.evaluation.warnings.push({ code: "RESEARCH_LIMIT", message: collected.state.notice, nodeIds: [], evidenceIds: [] });
          answer = steps.map((node, i) => {
            const links = graph!.evidence.filter(e => node.evidenceIds.includes(e.id));
            return `${i + 1}. **${node.title}**\n\n${node.description}\n\n` +
              [...new Map(links.map(e => [e.sourceUrl, `[${e.sourceTitle.replaceAll("[", "").replaceAll("]", "")}](${e.sourceUrl})`])).values()].join(" · ");
          }).join("\n\n");
          if (parsed.unknowns.length) answer += "\n\n**Still uncertain**\n\n" + parsed.unknowns.map(s => `- ${s}`).join("\n");
          evidence = graph;
        }
        const incomplete = collected.state.tasks.filter(task => ["partial", "failed"].includes(task.status));
        if (incomplete.length) answer += "\n\n**Coverage note:** Some research branches finished with gaps: " + incomplete.map(task => task.title).join(", ") + ".";
        if (collected.state.notice) answer += `\n\n**Research limit:** ${collected.state.notice}`;
        await service.progress(planId, runId, "validating");
        const verification = await call(`final-verify:${attempt}`, "verify", {
          task: "Check EVERY factual claim, requirement, exception, fee, timeline and dependency against the cited passages, including the final answer and unknowns. For a roadmap, each step must be a concrete applicant action or decision milestone, not a resource summary, website title, or generic instruction to review a source. Check that dependencies point from prerequisite to dependent and that distinct actions have not been duplicated by source. Enforce the confirmed user context: do not present steps for other application stages or categories as current next actions. Reject unsupported or inapplicable claims, invented URLs, and obligations inferred from menus or directories. Reports are not evidence. This is source grounding, not official verification.",
          request: context.request, confirmedContext: context.brief, answer, evidence,
        }, true);
        const verdict = verdictSchema.parse(verification.calls.find(c => c.name === "verify")?.input);
        return verdict.supported ? { graph: graph ?? null, answer, error: null } : { graph: null, answer: null, error: verdict.reasons };
      } catch (error) {
        await service.workerRecord(planId, runId);
        const issues = error instanceof z.ZodError ? error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`)
          : error instanceof CivicError ? [error.code, error.message]
          : [error instanceof Error ? error.name : "UnknownError"];
        logger.warn({ runId, issues }, "Research finalization needs repair");
        return { graph: null, answer: null, error: issues };
      }
    });
    if (result.answer) {
      await checkpoint(`multi-saving-${attempt}`, () => service.progress(planId, runId, "saving"));
      return checkpoint(`multi-commit-${attempt}`, () => service.finish(planId, runId, {
        outcome: result.graph ? "graph_updated" : "answer_only", text: result.answer!,
        ...(result.graph ? { graph: result.graph } : {}),
      }));
    }
    feedback = result.error;
    // The saved proposal can be shown immediately as a draft; do not spend the
    // remaining window repeating synthesis after a verifier or citation failure.
    if (context.intent !== "ask") break;
  }
  await notice(context.intent === "ask"
    ? "A complete answer could not be grounded within the finalization allowance. Available source text was preserved."
    : "A draft roadmap is available. Some details still need review.");
  return checkpoint("multi-partial-commit", async () => {
    const graph = context.intent === "ask" ? null : draftRoadmap(context.plan,
      savedDraftProposal((await ledger.state()).operations), collected.sources);
    return service.finish(planId, runId, {
      outcome: graph ? "graph_updated" : "insufficient_evidence",
      text: graph ? "Your draft roadmap is ready. Steps and arrows show a suggested workflow that still needs review.\n\n" + graph.nodes.filter(n => n.kind === "step").map((node, i) => `${i + 1}. **${node.title}**\n\n${node.description}`).join("\n\n")
        : context.intent === "ask"
          ? "Sorry, I can't currently process this question — live research didn't finish in time. Please try again, or check the source links on the relevant step."
          : "I could not verify a complete answer within this research allowance. The saved plan remains unchanged; missing details should be checked in the original sources.",
      ...(graph ? { graph } : {}),
    });
  });
}
