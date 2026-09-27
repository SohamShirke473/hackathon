import type { ModelMessage, JSONValue } from "ai";
import { z } from "zod";
import { loadEnv } from "../../config/env.ts";
import { logger } from "../../config/logger.ts";
import type { Graph, Question, Run } from "./contracts.ts";
import { CivicError, fingerprint, id, now, parse } from "./domain.ts";
import { validateGraph, type ExtractedSource } from "./graph.ts";
import { modelFacingSource, type Retrieval, type SearchHit } from "./providers.ts";
import type { Decision, ModelDriver } from "./agent.ts";
import { CivicService } from "./service.ts";
import { fallbackIntakeQuestions, validateIntakeQuestions } from "./research-brief.ts";
import { findingsGraph, findingsSchema, modelSourcePassages, sourceReviewGraph } from "./findings.ts";
import type { KnowledgeResult } from "./rag.ts";
import { answerPlan } from "./chat.ts";
import { multiAgentWorkflow } from "./multi-agent.ts";

export type Checkpoint = <T>(name: string, task: () => Promise<T>) => Promise<T>;
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as JSONValue;
/** Single place for model calls: runs decide and logs token usage per step. */
async function decided(
  model: ModelDriver,
  label: string,
  messages: ModelMessage[],
  signal: AbortSignal,
  mode: "research" | "simplify" | "verify" | "intake" | "synthesize" = "research",
): Promise<Decision> {
  const decision = await model.decide(messages, signal, mode);
  logger.info(
    {
      label,
      mode,
      calls: decision.calls.map((c) => c.name),
      inputTokens: decision.usage?.inputTokens ?? 0,
      outputTokens: decision.usage?.outputTokens ?? 0,
    },
    "model usage",
  );
  return decision;
}
/** Verify prompts only need claims plus short excerpts, not full source text. */
const leanEvidence = <T extends { excerpt: string }>(evidence: T[]): T[] =>
  evidence.map((e) => ({ ...e, excerpt: e.excerpt.slice(0, 1200) }));
const shortError = (error: unknown) =>
  error instanceof CivicError
    ? { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) }
    : { code: "TOOL_FAILED", message: "Tool failed; do not invent missing source content." };
/**
 * A rejected submitRoadmap resends the whole proposed graph on every later
 * turn, growing history (and provider token usage) with each retry. Only the
 * most recent attempt is useful context for fixing it, so earlier ones are
 * collapsed to a stub once a newer attempt exists.
 */
function compactRejectedRoadmaps(messages: ModelMessage[]): void {
  const calls: Array<{ content: unknown[]; index: number }> = [];
  for (const m of messages)
    if (m.role === "assistant" && Array.isArray(m.content))
      m.content.forEach((part, index) => {
        if (part.type === "tool-call" && part.toolName === "submitRoadmap")
          calls.push({ content: m.content as unknown[], index });
      });
  for (const { content, index } of calls.slice(0, -1))
    (content[index] as { input: unknown }).input = {
      omitted: "Earlier rejected attempt omitted to save context; see the error that followed it.",
    };
}
export async function researchWorkflow(
  service: CivicService,
  model: ModelDriver,
  retrieval: Retrieval,
  checkpoint: Checkpoint,
  planId: string,
  runId: string,
) {
  const env = loadEnv();
  const initial = await checkpoint("load-run", async () => {
    const record = await service.activate(planId, runId);
    return { plan: record.plan, job: record.runs[runId] };
  });
  const job = initial.job,
    plan = initial.plan;
  if (env.MULTI_AGENT_ENABLED && retrieval.preview && ["generate", "revise", "ask"].includes(job.run.intent))
    return multiAgentWorkflow(service, model, retrieval, checkpoint, planId, runId);
  if (job.run.intent === "ask" && model.streamAnswer)
    return answerPlan(service, model, checkpoint, planId, runId);
  if (job.run.intent === "intake") {
    // No source registry or retrieval is needed to ask for user context.
    const questions = await checkpoint("intake-model", async () => {
      await service.workerRecord(planId, runId);
      if (!(await service.reserveIntakeCall(planId, runId))) return fallbackIntakeQuestions(plan);
      try {
        const result = await decided(
          model,
          "intake-model",
          [
            {
              role: "user",
              content: JSON.stringify({
                originalQuery: plan.originalQuery ?? plan.title,
                jurisdictionId: plan.jurisdictionId,
                applicantRole: plan.graphJson.state.applicantRole,
              }),
            },
          ],
          new AbortController().signal,
          "intake",
        );
        if (result.calls.length !== 1 || result.calls[0].name !== "deliverIntakeQuestions")
          return fallbackIntakeQuestions(plan);
        return validateIntakeQuestions(result.calls[0].input);
      } catch {
        // Preserve cancellation/deletion; ordinary provider/shape errors use a free fallback form.
        await service.workerRecord(planId, runId);
        return fallbackIntakeQuestions(plan);
      }
    });
    return checkpoint("commit-intake", () =>
      service.finish(planId, runId, {
        outcome: "intake_ready",
        intakeQuestions: questions,
        text: questions.length
          ? "Answer a few questions, then review your research summary."
          : "Review your research summary before building the roadmap.",
      }),
    );
  }
  const remainingResearchTurns = Math.max(
    0,
    env.RESEARCH_MAX_TURNS - (job.intakeSnapshot?.intakeTurnsUsed ?? 0),
  );
  const reusedSources = job.sources.filter((s) => s.extractionStatus !== "failed" && s.markdown.trim());
  const sites = reusedSources.length ? [] : await checkpoint("source-registry", () => retrieval.registry());
  // No run-level time budget: research runs until the turn budget ends, the model
  // finishes, or the provider/Inngest layer gives up. The persisted deadline is
  // informational only and is never enforced here.
  const signal = () => new AbortController().signal;
  const check = () => service.workerRecord(planId, runId);
  const stage = async (name: string, value: Run["stage"]) =>
    checkpoint(name, () => service.progress(planId, runId, value));
  const initialMessage = (initialSearches: unknown, initialExtractions: unknown) => ({
    role: "user" as const,
    content: JSON.stringify({
      intent: job.run.intent,
      goal: plan.originalQuery,
      researchBrief: job.researchBrief ?? null,
      intakeQuestions: job.intakeSnapshot?.questions ?? [],
      remainingResearchTurns,
      request: job.input?.message.parts,
      state: plan.graphJson.state,
      jurisdictionId: plan.jurisdictionId,
      savedRoadmap: job.run.intent === "ask" ? plan.graphJson : null,
      sourceRegistry: sites,
      initialSearches,
      initialExtractions,
    }),
  });
  if (job.run.intent === "simplify") {
    const evidence = plan.graphJson.evidence.find((e) => e.id === job.evidenceId)!;
    await stage("simplifying", "simplifying");
    const decision = await checkpoint("simplify-model", async () => {
      await check();
      return decided(
        model,
        "simplify-model",
        [
          {
            role: "user",
            content: JSON.stringify({
              task: "Simplify this exact source excerpt without adding or dropping conditions.",
              excerpt: evidence.excerpt,
            }),
          },
        ],
        signal(),
        "simplify",
      );
    });
    const call = decision.calls.find((c) => c.name === "deliverExplanation");
    const result = z
      .object({ status: z.enum(["available", "unknown"]), plainLanguage: z.string().nullable() })
      .parse(call?.input);
    const verification = await checkpoint("verify-simplification", async () => {
      await check();
      return decided(
        model,
        "verify-simplification",
        [
          {
            role: "user",
            content: JSON.stringify({
              task: "Check semantic equivalence. No changed obligations/alternatives/numbers are allowed.",
              original: evidence.excerpt,
              simplification: result.plainLanguage,
            }),
          },
        ],
        signal(),
        "verify",
      );
    });
    const checked = z
      .object({ supported: z.boolean(), reasons: z.array(z.string()) })
      .parse(verification.calls.find((c) => c.name === "verify")?.input);
    const status =
      result.status === "unknown"
        ? "unknown"
        : checked.supported && result.plainLanguage
          ? "available"
          : "rejected";
    return checkpoint("commit-explanation", () =>
      service.finish(planId, runId, {
        outcome: "explanation_created",
        text:
          status === "available"
            ? "The source explanation is ready."
            : "The excerpt could not be simplified confidently.",
        explanation: {
          id: id(),
          planId,
          runId,
          baseRevision: job.run.baseRevision,
          procedureVersionId: plan.procedureVersionId!,
          evidenceId: evidence.id,
          sourceVersionId: evidence.sourceVersionId,
          officialWording: evidence.excerpt,
          plainLanguage: status === "available" ? result.plainLanguage : null,
          status,
          sourceUrl: evidence.sourceUrl,
          reviewedAt: evidence.reviewedAt,
          generatedAt: now(),
          notice:
            "Source-grounded research, not human review or official verification. Read the original wording alongside this explanation.",
        },
      }),
    );
  }
  let searchCount = 0,
    extractionCount = 0,
    failedExtractions = 0;
  const allowed = new Set(sites.map((s) => new URL(s.url).href));
  const seen = new Set<string>();
  // Shared by the tool-driven extractContent branch below and the speculative prefetch:
  // a per-URL extraction that never throws for an ordinary failure (blocked, empty, etc.),
  // recording a "failed" stub source instead so the run can continue.
  const extractOrFailed = (url: string, checkpointKey: string): Promise<ExtractedSource> =>
    checkpoint(checkpointKey, async () => {
      await check();
      try {
        return await retrieval.extract(url, signal());
      } catch (error) {
        const problem = shortError(error);
        if (problem.code.endsWith("NOT_CONFIGURED")) throw error;
        const failed: ExtractedSource = {
          id: `failed_${fingerprint(url).slice(0, 20)}`,
          url,
          finalUrl: null,
          title: url,
          siteId: null,
          origin: "discovered",
          authority: "unclassified",
          provider: "firecrawl",
          extractionStatus: "failed",
          retrievedAt: null,
          publishedAt: null,
          crawlTime: null,
          partial: false,
          pagesParsed: null,
          totalPages: null,
          ocrUsed: null,
          excerpts: [],
          warnings: [],
          error: problem,
          markdown: "",
          versionId: "failed",
        };
        return failed;
      }
    });
  // Search up front, in parallel, instead of spending the first model turn deciding to search.
  // Failures here are not fatal: the model can still search itself.
  let initialSearches: Array<{ scope: "curated" | "discover"; query: string; results: SearchHit[] }> | null =
    null;
  const goal = job.researchBrief?.searchQuery ?? plan.originalQuery?.trim() ?? "";
  let knowledgeLookups = 0;
  const knowledgeView = (result: KnowledgeResult) => ({
    sources: result.sources.map(source => ({
      id: source.id, title: source.title, url: source.finalUrl ?? source.url,
      authority: source.authority, retrievedAt: source.retrievedAt,
      passages: result.matches.filter(match => match.sourceId === source.id),
    })),
  });
  const lookupKnowledge = async (query: string, key: string) => {
    const result = await checkpoint(key, async () => {
      await check();
      try {
        return await retrieval.searchKnowledge!(query, signal());
      } catch {
        // A vector/provider outage must not prevent existing web research.
        logger.warn({ planId, runId }, "RAG lookup unavailable; web research remains available");
        return { sources: [], matches: [] } satisfies KnowledgeResult;
      }
    });
    await checkpoint(`${key}-save`, async () => {
      for (const source of result.sources) await service.saveSource(planId, runId, source);
      return true;
    });
    for (const source of result.sources) {
      allowed.add(new URL(source.url).href);
      seen.add(new URL(source.url).href);
      if (source.finalUrl) { allowed.add(new URL(source.finalUrl).href); seen.add(new URL(source.finalUrl).href); }
    }
    return result;
  };
  let initialKnowledge: KnowledgeResult = { sources: [], matches: [] };
  if (env.RAG_ENABLED && retrieval.searchKnowledge && !reusedSources.length &&
      ["generate", "revise"].includes(job.run.intent) && remainingResearchTurns > 0 && goal.length >= 3) {
    knowledgeLookups++;
    initialKnowledge = await lookupKnowledge(goal, "initial-knowledge");
  }
  if (!initialKnowledge.sources.length && !reusedSources.length && job.run.intent !== "ask" && remainingResearchTurns > 0 && goal.length >= 3) {
    const query = goal.slice(0, 500);
    const scopes = (["curated", "discover"] as const)
      .filter((scope) => scope === "discover" || sites.length)
      .slice(0, env.RESEARCH_MAX_SEARCHES);
    searchCount = scopes.length;
    await stage("initial-searching", "searching");
    initialSearches = await Promise.all(
      scopes.map(async (scope) => {
        const hits = await checkpoint(`initial-search-${scope}`, async () => {
          await check();
          try {
            return await retrieval.search(
              query,
              scope === "curated" ? sites.map((s) => new URL(s.url).hostname) : [],
              signal(),
            );
          } catch (error) {
            if (shortError(error).code.endsWith("NOT_CONFIGURED")) throw error;
            return [];
          }
        });
        hits.forEach((h) => allowed.add(new URL(h.url).href));
        return { scope, query, results: hits };
      }),
    );
    await checkpoint("initial-search-progress", () =>
      service.progress(planId, runId, "searching", { sourcesDiscovered: allowed.size - sites.length }),
    );
  }
  // Speculatively extract the top hit of each scope, in parallel with dispatching the
  // very first model turn: when the model wants exactly these URLs, the search-decide ->
  // extract-decide -> extract round trip collapses into one turn instead of two or three.
  let initialExtractions: ExtractedSource[] = [];
  if (initialSearches) {
    const candidates: string[] = [];
    for (const scope of initialSearches) {
      const top = scope.results[0];
      if (!top) continue;
      const href = new URL(top.url).href;
      if (!candidates.includes(href)) candidates.push(href);
    }
    const toExtract = candidates.slice(0, 2).filter((url) => !seen.has(url));
    if (toExtract.length && extractionCount + toExtract.length <= env.RESEARCH_MAX_EXTRACT_URLS) {
      await stage("initial-extracting", "extracting");
      toExtract.forEach((url) => seen.add(url));
      extractionCount += toExtract.length;
      initialExtractions = await Promise.all(
        toExtract.map((url, index) => extractOrFailed(url, `initial-extract-${index}`)),
      );
      failedExtractions += initialExtractions.filter((s) => s.extractionStatus === "failed").length;
      await checkpoint("initial-extract-save", async () => {
        for (const source of initialExtractions) await service.saveSource(planId, runId, source);
        return true;
      });
    }
  }
  const messages: ModelMessage[] = [
    initialMessage(
      initialSearches,
      initialExtractions.length
        ? initialExtractions.map((s) => modelFacingSource(s, env.MODEL_SOURCE_CHARS))
        : null,
    ),
  ];
  if (initialKnowledge.sources.length) messages.push({
    role: "user",
    content: JSON.stringify({ initialKnowledge: knowledgeView(initialKnowledge),
      instruction: "These are cached public source passages, not a complete answer. Check applicability, location and coverage. Search the web for missing evidence; do not assume a RAG hit completes research." }),
  });
  // Once the normal turn budget is spent, give the model a couple of extra turns that
  // disallow further searching/extracting: it must synthesize the best possible answer
  // from what was already gathered (a partial roadmap or a concrete finishWithoutGraph
  // summary) instead of the run just going quiet with a generic refusal.
  const wrapUpTurns = env.RESEARCH_FINALISATION_TURNS;
  let partialRequested = false;
  let synthesisTurns = 0;
  let synthesisRequested = reusedSources.length > 0;
  let synthesisFeedback = "";
  let connectionRepairRequested = false;
  let coverageRepairRequested = false;
  let bestVerifiedPartial: Graph | null = null;
  for (let turn = 0; turn < remainingResearchTurns + wrapUpTurns; turn++) {
    // Persist the branch inputs so later source writes cannot change earlier replayed decisions.
    const currentSources = await checkpoint(
      `synthesis-context-${turn}`,
      async () => (await check()).runs[runId].sources,
    );
    const readableSources = currentSources.filter(
      (s) => s.extractionStatus !== "failed" && s.markdown.trim(),
    );
    const synthesize =
      ["generate", "revise"].includes(job.run.intent) &&
      readableSources.length > 0 &&
      (synthesisRequested || turn >= remainingResearchTurns);
    if (synthesize && synthesisTurns >= wrapUpTurns) break;
    if (synthesize) {
      synthesisRequested = true;
      synthesisTurns++;
    }
    const wrapUp = synthesize || turn >= remainingResearchTurns;
    if (turn === remainingResearchTurns)
      messages.push({
        role: "user",
        content:
          "The search and extraction budget is closed; no more searchSites or extractContent calls will run. " +
          "Give the best possible source-grounded answer now from what has already been extracted: call " +
          "submitRoadmap with a partial graph (null/UNKNOWN for anything unverified) if there is enough grounded " +
          "material, or otherwise call finishWithoutGraph and concretely summarize, in the message, what was " +
          "found so far (offices, rules, URLs, what remains unverified) instead of a generic refusal.",
      });
    await stage(`planning-${turn}`, "planning");
    const decision = await checkpoint(`model-${turn}`, async () => {
      await check();
      if (!synthesize) return decided(model, `model-${turn}`, messages, signal());
      try {
        return await decided(
          model,
          `model-${turn}`,
          [
            {
              role: "user",
              content: JSON.stringify({
                goal: plan.originalQuery,
                researchBrief: job.researchBrief ?? plan.intake?.brief,
                request: job.input?.message.parts,
                feedback: synthesisFeedback,
                sources: readableSources.map((s) => ({
                  id: s.id,
                  title: s.title,
                  url: s.finalUrl ?? s.url,
                  authority: s.authority,
                  passages: modelSourcePassages(s, env.MODEL_SOURCE_CHARS),
                })),
              }),
            },
          ],
          signal(),
          "synthesize",
        );
      } catch {
        await check();
        return { calls: [], messages: [], text: "" } satisfies Decision;
      }
    });
    messages.push(...decision.messages);
    // Some models emit several candidate findings in one response. Validate one candidate
    // instead of discarding all usable work as a terminal-call batching violation.
    if (synthesize && decision.calls.length > 1 && decision.calls.every(c => c.name === "submitFindings")) {
      const valid = decision.calls.filter(c => findingsSchema.safeParse(c.input).success);
      decision.calls = [valid[0] ?? decision.calls[0]];
    }
    compactRejectedRoadmaps(messages);
    if (!decision.calls.length) {
      // Text-only reply despite toolChoice "required": nudge and continue; turns stay bounded.
      messages.push({
        role: "user",
        content: "Your last reply contained no tool call. Reply now with exactly one tool call.",
      });
      continue;
    }
    const terminal = decision.calls.filter((c) =>
      ["submitFindings", "submitRoadmap", "requestClarification", "finishWithoutGraph"].includes(c.name),
    );
    if (terminal.length && decision.calls.length !== 1) {
      // A terminal call batched with others is a protocol violation, not a fatal error:
      // reject the whole batch and let the model retry the terminal call alone. This costs
      // a turn but keeps a bundling mistake from crashing an otherwise-successful run.
      decision.calls.forEach((call) =>
        messages.push({
          role: "tool",
          content: [
            {
              type: "tool-result",
              toolCallId: call.id,
              toolName: call.name,
              output: {
                type: "json",
                value: json({
                  error:
                    "submitRoadmap, requestClarification and finishWithoutGraph must be the only call in their turn. Retry with just that one call, with no searchSites/extractContent alongside it.",
                }),
              },
            },
          ],
        }),
      );
      continue;
    }
    // Budgets are reserved in call order below; the searches/extractions of one turn then run in parallel.
    const work: Array<() => Promise<unknown>> = [];
    let searched = false,
      extracting = false;
    for (let index = 0; index < decision.calls.length; index++) {
      const call = decision.calls[index];
      const key = `tool-${turn}-${index}`;
      let output: unknown;
      if (call.name === "requestClarification") {
        if (job.run.intent !== "ask" && readableSources.length) {
          synthesisRequested = true;
          output = {
            error: "Use the saved context to submit a partial graph; keep unresolved facts unknown.",
          };
          work[index] = async () => output;
          continue;
        }
        const parsed = z
          .object({ message: z.string().min(1), questions: z.array(z.unknown()).min(1).max(5) })
          .safeParse(call.input);
        if (!parsed.success) {
          output = {
            error:
              "requestClarification needs a message and 1-5 well-formed questions. Ask only necessary context.",
          };
          work[index] ??= async () => output;
          continue;
        }
        let questions: Question[] | null = null;
        try {
          questions = parsed.data.questions.map((q) => parse<Question>("Question", q));
        } catch {
          output = {
            error: "A question does not match the Question schema. Fix ids, text, type and evidenceIds.",
          };
        }
        if (
          questions &&
          questions.some((q) => q.evidenceIds.some((id) => !plan.graphJson.evidence.some((e) => e.id === id)))
        ) {
          output = {
            error: "Clarification references unknown evidence. Use only evidence IDs from this plan.",
          };
          questions = null;
        }
        if (questions)
          return checkpoint(key, () =>
            service.finish(planId, runId, {
              outcome: "needs_clarification",
              text: parsed.data.message,
              resolution: {
                status: "needs_clarification",
                message: parsed.data.message,
                reasonCode: null,
                procedureVersionId: plan.procedureVersionId,
                questions,
                requirementOptions: [],
              },
            }),
          );
        work[index] ??= async () => output;
        continue;
      }
      if (call.name === "finishWithoutGraph") {
        const parsed = z
          .object({
            outcome: z.enum(["answer_only", "unsupported", "insufficient_evidence"]),
            message: z.string().min(1),
          })
          .safeParse(call.input);
        if (!parsed.success) {
          output = {
            error:
              "finishWithoutGraph needs an outcome (answer_only, unsupported, insufficient_evidence) and a message.",
          };
          work[index] ??= async () => output;
          continue;
        }
        const value = parsed.data;
        if (["generate", "revise"].includes(job.run.intent) && readableSources.length) {
          synthesisRequested = true;
          output = {
            error:
              "Sources have already been extracted. Finish with submitFindings instead of a text-only result.",
          };
          work[index] = async () => output;
          continue;
        }
        if (
          job.run.intent !== "ask" &&
          value.outcome === "insufficient_evidence" &&
          !partialRequested &&
          turn < remainingResearchTurns + wrapUpTurns - 1
        ) {
          const current = await check();
          if (current.runs[runId].sources.some((s) => s.extractionStatus !== "failed" && s.markdown.trim())) {
            partialRequested = true;
            output = {
              error:
                "Before finishing without a graph, use the remaining turns to submit the smallest source-supported partial roadmap. Keep unknown details null and flag incomplete coverage. Only finish without a graph if no procedural structure is supported.",
            };
            work[index] ??= async () => output;
            continue;
          }
        }
        // answer_only only makes sense for "ask" intent (answering from an already-saved
        // roadmap); a generate/revise run must produce a graph, a clarification or an
        // explicit coverage gap. Reject and let the model retry with unsupported or
        // insufficient_evidence instead of crashing the run over its own wording choice.
        if (job.run.intent !== "ask" && value.outcome === "answer_only") {
          output = {
            error:
              'answer_only is only valid for "ask" intent. This run must end with a graph, requestClarification, or finishWithoutGraph using outcome "unsupported" or "insufficient_evidence" — resubmit with one of those and the same message if it still applies.',
          };
          work[index] ??= async () => output;
          continue;
        }
        if (failedExtractions > 0 && extractionCount === failedExtractions)
          throw new CivicError(502, "EXTRACTION_UNAVAILABLE", "No requested source could be extracted");
        if (value.outcome === "answer_only") {
          const verification = await checkpoint(`${key}-answer-grounding`, async () => {
            const current = await check();
            return decided(
              model,
              `${key}-answer-grounding`,
              [
                {
                  role: "user",
                  content: JSON.stringify({
                    task: "Verify this answer uses only the provided saved evidence and extracted sources. Reject invented civic instructions or unsupported fees, offices, conditions, or timelines. General requests for context are allowed.",
                    answer: value.message,
                    evidence: leanEvidence(plan.graphJson.evidence),
                    sources: current.runs[runId].sources.map((s) =>
                      modelFacingSource(s, env.MODEL_SOURCE_CHARS),
                    ),
                  }),
                },
              ],
              signal(),
              "verify",
            );
          });
          const verdict = z
            .object({ supported: z.boolean(), reasons: z.array(z.string()) })
            .parse(verification.calls.find((c) => c.name === "verify")?.input);
          if (!verdict.supported) {
            // Not grounded: reject and let the model retry rather than crashing the run —
            // the grounding guarantee stays intact, but a recoverable disagreement no
            // longer discards everything already found.
            output = {
              error: "This answer could not be grounded in the provided evidence/sources.",
              reasons: verdict.reasons,
            };
            work[index] ??= async () => output;
            continue;
          }
        }
        return checkpoint(key, () =>
          service.finish(planId, runId, {
            outcome: value.outcome,
            text: value.message,
            ...(value.outcome === "unsupported"
              ? {
                  resolution: {
                    status: "unsupported" as const,
                    message: value.message,
                    reasonCode: "TASK_NOT_SUPPORTED",
                    procedureVersionId: plan.procedureVersionId,
                    questions: [],
                    requirementOptions: [],
                  },
                }
              : {}),
          }),
        );
      }
      if (call.name === "submitRoadmap" || call.name === "submitFindings") {
        await stage(`validating-${turn}`, "validating");
        const validation = await checkpoint(key, async () => {
          const current = await check();
          const sources = current.runs[runId].sources;
          try {
            const graph =
              call.name === "submitFindings"
                ? findingsGraph(plan, call.input, sources)
                : validateGraph(call.input, sources);
            if (graph.dataMode !== "research" || !graph.nodes.length || !graph.evidence.length)
              throw new CivicError(
                400,
                "INVALID_GRAPH",
                "Return a nonempty research graph with extracted evidence",
              );
            if (plan.jurisdictionId && graph.procedure?.jurisdictionId !== plan.jurisdictionId)
              throw new CivicError(400, "INVALID_GRAPH", "Research changed the explicit jurisdiction");
            if (
              (wrapUp || partialRequested || job.researchBrief?.unknowns.length) &&
              !graph.evaluation.warnings.some((w) => w.code === "PARTIAL_RESEARCH")
            ) {
              graph.evaluation.warnings.push({
                code: "PARTIAL_RESEARCH",
                message:
                  "This roadmap contains the supported findings so far. Some details may still be unresolved.",
                nodeIds: [],
                evidenceIds: [],
              });
              graph.evaluation.warnings.push({
                code: "MISSING_EVIDENCE",
                message: "Research coverage is incomplete. Verify the unresolved requirements before acting.",
                nodeIds: graph.nodes.filter((n) => n.kind === "step").map((n) => n.id),
                evidenceIds: [],
              });
            }
            for (const source of sources.filter((s) => s.partial))
              if (graph.evidence.some((e) => e.sourceId === source.id))
                graph.evaluation.warnings.push({
                  code: "INCOMPLETE_SOURCE",
                  message: "Cited source extraction is partial.",
                  nodeIds: [],
                  evidenceIds: graph.evidence.filter((e) => e.sourceId === source.id).map((e) => e.id),
                });
            return { graph, error: null };
          } catch (error) {
            return { graph: null, error: shortError(error) };
          }
        });
        if (validation.graph) {
          // Give an unconnected multi-step result one bounded chance to recover omitted links.
          // The next response still needs exact quotations and semantic verification; an
          // unsupported connection is never manufactured just to join the cards.
          if (call.name === "submitFindings" && validation.graph.nodes.length > 1 &&
              !validation.graph.edges.length && !connectionRepairRequested &&
              synthesisTurns < wrapUpTurns && turn + 1 < remainingResearchTurns + wrapUpTurns) {
            connectionRepairRequested = true;
            synthesisRequested = true;
            synthesisFeedback = "The proposed multi-step graph contains no dependencies. Recheck the saved official process instructions for prerequisites between these steps: " +
              validation.graph.nodes.map(node => node.title).join("; ") +
              ". Add every supported connection with its exact quotation. If no connection is supported, retain the steps, leave dependencies empty and explain the missing relationship in unknowns. Do not invent an edge.";
            output = { error: synthesisFeedback };
            work[index] = async () => output;
            continue;
          }
          const checked = await checkpoint(`verify-claims-${turn}`, async () => {
            await check();
            return decided(
              model,
              `verify-claims-${turn}`,
              [
                {
                  role: "user",
                  content: JSON.stringify({
                    task: "Verify each procedure step and summary, requirement, fee, office, condition, AND/OR relation and independence claim against these exact cited excerpts. Detect invented specifics and unsupported relations. Preserve conditional applicability; a directory address does not establish where police verification occurs. This is a source-grounding check, not official verification.",
                    graph: { ...validation.graph, evidence: leanEvidence(validation.graph.evidence) },
                    summary: call.name === "submitFindings"
                      ? validation.graph.nodes.map((node) => `${node.title}: ${node.description}`).join("\n\n")
                      : null,
                  }),
                },
              ],
              signal(),
              "verify",
            ).catch(async (error: unknown) => {
              if (!synthesize) throw error;
              await check();
              return { calls: [], messages: [], text: "" } satisfies Decision;
            });
          });
          const verdictResult = z
            .object({ supported: z.boolean(), reasons: z.array(z.string()) })
            .safeParse(checked.calls.find((c) => c.name === "verify")?.input);
          const verdict = verdictResult.success
            ? verdictResult.data
            : { supported: false, reasons: ["Grounding verification did not return a valid verdict."] };
          if (verdict.supported) {
            if (call.name === "submitFindings") {
              const graph = validation.graph;
              if (!bestVerifiedPartial || graph.nodes.length > bestVerifiedPartial.nodes.length ||
                  (graph.nodes.length === bestVerifiedPartial.nodes.length && graph.edges.length > bestVerifiedPartial.edges.length))
                bestVerifiedPartial = graph;
              const proposed = findingsSchema.parse(call.input);
              const dropped = proposed.steps.filter((_step, index) => !graph.nodes.some(node => node.id === `step_${index + 1}`));
              if ((dropped.length || graph.nodes.length === 1) && !coverageRepairRequested &&
                  synthesisTurns < wrapUpTurns && turn + 1 < remainingResearchTurns + wrapUpTurns) {
                coverageRepairRequested = true;
                synthesisRequested = true;
                synthesisFeedback = JSON.stringify({
                  task: "Recover the incomplete roadmap before finishing. Rebuild all source-supported steps from the supplied passages using citation.sourceId and citation.passageId. The server copies the exact quotation; do not retype it. Cover the full relevant process from the confirmed stage, including supported prerequisites. A single fragment is not adequate when the sources describe several steps. A one-step answer is allowed only if the evidence genuinely supports no more; explain remaining coverage gaps. Never invent steps to reach a count.",
                  retained: graph.nodes.map(node => node.title),
                  omittedForCitationMismatch: dropped.map(step => step.title),
                });
                output = { error: synthesisFeedback };
                work[index] = async () => output;
                continue;
              }
              // A later repair must not replace a richer verified candidate with fewer steps.
              validation.graph = bestVerifiedPartial;
            }
            await stage(`saving-${turn}`, "saving");
            return checkpoint(`commit-${turn}`, () =>
              service.finish(planId, runId, {
                outcome: "graph_updated",
                text:
                  call.name === "submitFindings"
                    ? validation.graph!.nodes.map((node) => `${node.title}: ${node.description}`).join("\n\n")
                    : validation.graph!.evaluation.warnings.some((w) => w.code === "PARTIAL_RESEARCH")
                      ? "Your partial roadmap is ready. Open the graph to review the supported steps and unresolved details."
                      : "Your researched roadmap is ready. Check its sources and unresolved details before acting.",
                graph: validation.graph as Graph,
              }),
            );
          }
          output = {
            error: "Unsupported claims detected. Repair only using extracted evidence.",
            reasons: verdict.reasons,
          };
        } else output = validation.error;
        synthesisFeedback = JSON.stringify(output);
      } else if (call.name === "searchKnowledge") {
        const parsed = z.object({ query: z.string().min(3).max(2000) }).safeParse(call.input);
        if (!env.RAG_ENABLED || !retrieval.searchKnowledge) output = { error: "RAG is disabled. Use web research." };
        else if (job.run.intent === "ask") output = { error: "Answer this follow-up from the saved plan evidence only." };
        else if (wrapUp) output = { error: "Retrieval is closed. Synthesize the saved evidence." };
        else if (!parsed.success) output = { error: "searchKnowledge needs a query of 3-2000 characters." };
        else if (knowledgeLookups >= env.RAG_MAX_LOOKUPS) output = { error: "RAG lookup allowance exhausted. Use saved evidence or remaining web searches." };
        else {
          knowledgeLookups++;
          searched = true;
          work[index] = async () => knowledgeView(await lookupKnowledge(parsed.data.query, key));
        }
      } else if (call.name === "searchSites") {
        if (wrapUp) {
          output = {
            error:
              "Research budget is closed. Call finishWithoutGraph or submitRoadmap now with your best current findings.",
          };
          work[index] ??= async () => output;
          continue;
        }
        const parsed = z
          .object({
            query: z.string().min(3).max(500),
            scope: z.enum(["curated", "discover"]),
            siteIds: z.array(z.string()).max(13),
          })
          .safeParse(call.input);
        if (!parsed.success) {
          output = {
            error:
              "searchSites needs a query (3-500 chars), a scope (curated or discover) and up to 13 site IDs.",
          };
        } else {
          const input = parsed.data;
          const unknownIds = input.siteIds.filter((id) => !sites.some((s) => s.slug === id));
          // Let the model correct a bad site ID instead of failing the whole run; it isn't counted as a search.
          if (unknownIds.length)
            output = {
              error: `Unknown siteIds: ${unknownIds.join(", ")}. Use only these IDs: ${sites.map((s) => s.slug).join(", ")}.`,
            };
          else if (searchCount >= env.RESEARCH_MAX_SEARCHES)
            output = {
              error: "Search budget exhausted. Use existing sources or report insufficient evidence.",
            };
          else {
            searchCount++;
            const domains =
              input.scope === "curated"
                ? sites
                    .filter((s) => !input.siteIds.length || input.siteIds.includes(s.slug))
                    .map((s) => new URL(s.url).hostname)
                : [];
            searched = true;
            work[index] = async () => {
              const hits = await checkpoint(key, async () => {
                await check();
                return retrieval.search(input.query, domains, signal());
              });
              hits.forEach((h) => allowed.add(new URL(h.url).href));
              return { results: hits };
            };
          }
        }
      } else if (call.name === "extractContent") {
        if (wrapUp) {
          output = {
            error:
              "Research budget is closed. Call finishWithoutGraph or submitRoadmap now with your best current findings.",
          };
          work[index] ??= async () => output;
          continue;
        }
        const parsed = z.object({ urls: z.array(z.string().url()).min(1).max(2) }).safeParse(call.input);
        if (!parsed.success) {
          output = {
            error:
              "extractContent needs 1-2 complete URLs already returned by searchSites or listed in the registry; never an empty list.",
          };
        } else {
          const input = parsed.data;
          const fresh = input.urls.filter((url) => !seen.has(new URL(url).href));
          const notAllowed = fresh.filter((url) => !allowed.has(new URL(url).href));
          // Still never fetched; the model is told to use search results instead of failing the run.
          if (!fresh.length) {
            synthesisRequested = readableSources.length > 0;
            output = {
              error: "These URLs were already extracted. Use their saved content to produce the graph now.",
            };
          } else if (notAllowed.length)
            output = {
              error: `Only URLs returned by searchSites or listed in the source registry can be extracted. Not allowed: ${notAllowed.join(", ")}`,
            };
          else if (extractionCount + fresh.length > env.RESEARCH_MAX_EXTRACT_URLS)
            output = { error: "Extraction budget exhausted." };
          else {
            extractionCount += fresh.length;
            fresh.forEach((url) => seen.add(new URL(url).href));
            extracting = true;
            work[index] = async () => {
              const extracted = await Promise.all(
                fresh.map((url, urlIndex) => extractOrFailed(url, `${key}-url-${urlIndex}`)),
              );
              failedExtractions += extracted.filter((s) => s.extractionStatus === "failed").length;
              await checkpoint(`${key}-save`, async () => {
                for (const source of extracted) await service.saveSource(planId, runId, source);
                return true;
              });
              // Full text is saved above; the model only needs a bounded window.
              return { sources: extracted.map((s) => modelFacingSource(s, env.MODEL_SOURCE_CHARS)) };
            };
          }
        }
      } else {
        output = {
          error: `Unknown tool "${call.name}". Use only: searchKnowledge, searchSites, extractContent, requestClarification, submitFindings, submitRoadmap, finishWithoutGraph.`,
        };
      }
      work[index] ??= async () => output;
    }
    const current = extracting ? "extracting" : "searching";
    if (searched || extracting) await stage(`tools-${turn}`, current);
    const outputs = await Promise.all(work.map((run) => run()));
    if (searched)
      await checkpoint(`search-progress-${turn}`, () =>
        service.progress(planId, runId, current, { sourcesDiscovered: allowed.size - sites.length }),
      );
    decision.calls.forEach((call, index) =>
      messages.push({
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: call.id,
            toolName: call.name,
            output: { type: "json", value: json(outputs[index]) },
          },
        ],
      }),
    );
  }
  return checkpoint("budget-exhausted", async () => {
    // Even in this worst case (the model never reached a valid terminal call), surface
    // whatever was actually found instead of a bare refusal.
    const current = await check();
    if (bestVerifiedPartial) return service.finish(planId, runId, {
      outcome: "graph_updated", graph: bestVerifiedPartial,
      text: "Only part of the procedure could be supported. " + bestVerifiedPartial.nodes.map(node => `${node.title}: ${node.description}`).join("\n\n"),
    });
    if (["generate", "revise"].includes(job.run.intent)) {
      const graph = sourceReviewGraph(plan, current.runs[runId].sources);
      if (graph)
        return service.finish(planId, runId, {
          outcome: "graph_updated",
          graph,
          text: "Your research graph is ready. The extracted sources are preserved as review cards because a complete procedure could not be verified. Open each card for its exact source text; document requirements, process order and other gaps remain unverified.",
        });
    }
    const found = current.runs[runId].sources.filter((s) => s.extractionStatus !== "failed");
    const summary = found.length
      ? ` Sources found so far: ${found.map((s) => `${s.title} (${s.finalUrl ?? s.url})`).join("; ")}.`
      : "";
    return service.finish(planId, runId, {
      outcome: "insufficient_evidence",
      text: `Research reached its bounded tool budget without a supported roadmap.${summary} Refine the question or try again.`,
    });
  });
}
