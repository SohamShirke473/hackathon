import type { ModelMessage, JSONValue } from "ai";
import { z } from "zod";
import type { Graph, Question, Run } from "./contracts.ts";
import { CivicError, fingerprint, id, now, parse } from "./domain.ts";
import { validateGraph, type ExtractedSource } from "./graph.ts";
import { type Retrieval } from "./providers.ts";
import type { ModelDriver } from "./agent.ts";
import { CivicService } from "./service.ts";

export type Checkpoint = <T>(name: string, task: () => Promise<T>) => Promise<T>;
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as JSONValue;
const shortError = (error: unknown) =>
  error instanceof CivicError
    ? { code: error.code, message: error.message }
    : { code: "TOOL_FAILED", message: "Tool failed; do not invent missing source content." };
export async function researchWorkflow(
  service: CivicService,
  model: ModelDriver,
  retrieval: Retrieval,
  checkpoint: Checkpoint,
  planId: string,
  runId: string,
) {
  const initial = await checkpoint("load-run", async () => {
    const record = await service.activate(planId, runId);
    return { plan: record.plan, job: record.runs[runId] };
  });
  const job = initial.job,
    plan = initial.plan;
  const sites = await checkpoint("source-registry", () => retrieval.registry());
  const signal = () => {
    const remaining = Date.parse(job.deadline) - Date.now();
    if (remaining <= 0) throw new CivicError(504, "RESEARCH_TIMEOUT", "Research budget expired");
    return AbortSignal.timeout(remaining);
  };
  const check = () => service.workerRecord(planId, runId);
  const stage = async (name: string, value: Run["stage"]) =>
    checkpoint(name, () => service.progress(planId, runId, value));
  const messages: ModelMessage[] = [
    {
      role: "user",
      content: JSON.stringify({
        intent: job.run.intent,
        goal: plan.originalQuery,
        request: job.input?.message.parts,
        state: plan.graphJson.state,
        jurisdictionId: plan.jurisdictionId,
        savedRoadmap: job.run.intent === "ask" ? plan.graphJson : null,
        sourceRegistry: sites,
      }),
    },
  ];
  if (job.run.intent === "simplify") {
    const evidence = plan.graphJson.evidence.find((e) => e.id === job.evidenceId)!;
    await stage("simplifying", "simplifying");
    const decision = await checkpoint("simplify-model", async () => {
      await check();
      return model.decide(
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
      return model.decide(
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
  for (let turn = 0; turn < 10; turn++) {
    await stage(`planning-${turn}`, "planning");
    const decision = await checkpoint(`model-${turn}`, async () => {
      await check();
      return model.decide(messages, signal());
    });
    messages.push(...decision.messages);
    if (!decision.calls.length)
      throw new CivicError(502, "MODEL_PROTOCOL_ERROR", "The model did not return a tool decision");
    const terminal = decision.calls.filter((c) =>
      ["submitRoadmap", "requestClarification", "finishWithoutGraph"].includes(c.name),
    );
    if (terminal.length && decision.calls.length !== 1)
      throw new CivicError(502, "MODEL_PROTOCOL_ERROR", "A final decision must be a separate tool call");
    for (let index = 0; index < decision.calls.length; index++) {
      const call = decision.calls[index];
      const key = `tool-${turn}-${index}`;
      let output: unknown;
      if (call.name === "requestClarification") {
        const value = z
          .object({ message: z.string().min(1), questions: z.array(z.unknown()).min(1).max(5) })
          .parse(call.input);
        const questions = value.questions.map((q) => parse<Question>("Question", q));
        if (
          questions.some((q) => q.evidenceIds.some((id) => !plan.graphJson.evidence.some((e) => e.id === id)))
        )
          throw new CivicError(400, "INVALID_EVIDENCE", "Clarification references unknown evidence");
        return checkpoint(key, () =>
          service.finish(planId, runId, {
            outcome: "needs_clarification",
            text: value.message,
            resolution: {
              status: "needs_clarification",
              message: value.message,
              reasonCode: null,
              procedureVersionId: plan.procedureVersionId,
              questions,
              requirementOptions: [],
            },
          }),
        );
      }
      if (call.name === "finishWithoutGraph") {
        const value = z
          .object({
            outcome: z.enum(["answer_only", "unsupported", "insufficient_evidence"]),
            message: z.string().min(1),
          })
          .parse(call.input);
        if (job.run.intent !== "ask" && value.outcome === "answer_only")
          throw new CivicError(
            502,
            "MODEL_PROTOCOL_ERROR",
            "Research must produce a graph, clarification or explicit coverage gap",
          );
        if (failedExtractions > 0 && extractionCount === failedExtractions)
          throw new CivicError(502, "EXTRACTION_UNAVAILABLE", "No requested source could be extracted");
        if (value.outcome === "answer_only") {
          const verification = await checkpoint(`${key}-answer-grounding`, async () => {
            const current = await check();
            return model.decide(
              [
                {
                  role: "user",
                  content: JSON.stringify({
                    task: "Verify this answer uses only the provided saved evidence and extracted sources. Reject invented civic instructions or unsupported fees, offices, conditions, or timelines. General requests for context are allowed.",
                    answer: value.message,
                    evidence: plan.graphJson.evidence,
                    sources: current.runs[runId].sources,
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
          if (!verdict.supported)
            throw new CivicError(
              502,
              "ANSWER_NOT_GROUNDED",
              "The answer could not be grounded in available sources",
            );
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
      if (call.name === "submitRoadmap") {
        await stage(`validating-${turn}`, "validating");
        const validation = await checkpoint(key, async () => {
          const current = await check();
          const sources = current.runs[runId].sources;
          try {
            const graph = validateGraph(call.input, sources);
            if (graph.dataMode !== "research" || !graph.nodes.length || !graph.evidence.length)
              throw new CivicError(
                400,
                "INVALID_GRAPH",
                "Return a nonempty research graph with extracted evidence",
              );
            if (plan.jurisdictionId && graph.procedure?.jurisdictionId !== plan.jurisdictionId)
              throw new CivicError(400, "INVALID_GRAPH", "Research changed the explicit jurisdiction");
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
          const checked = await checkpoint(`verify-claims-${turn}`, async () => {
            await check();
            return model.decide(
              [
                {
                  role: "user",
                  content: JSON.stringify({
                    task: "Verify each procedure step, requirement, fee, office, condition, AND/OR relation and independence claim against these exact cited excerpts. Detect invented specifics and unsupported relations. This is a source-grounding check, not official verification.",
                    graph: validation.graph,
                  }),
                },
              ],
              signal(),
              "verify",
            );
          });
          const verdict = z
            .object({ supported: z.boolean(), reasons: z.array(z.string()) })
            .parse(checked.calls.find((c) => c.name === "verify")?.input);
          if (verdict.supported) {
            await stage(`saving-${turn}`, "saving");
            return checkpoint(`commit-${turn}`, () =>
              service.finish(planId, runId, {
                outcome: "graph_updated",
                text: "Your researched roadmap is ready. Check its sources and unresolved details before acting.",
                graph: validation.graph as Graph,
              }),
            );
          }
          output = {
            error: "Unsupported claims detected. Repair only using extracted evidence.",
            reasons: verdict.reasons,
          };
        } else output = validation.error;
      } else if (call.name === "searchSites") {
        const input = z
          .object({
            query: z.string().min(3).max(500),
            scope: z.enum(["curated", "discover"]),
            siteIds: z.array(z.string()).max(13),
          })
          .parse(call.input);
        const unknownIds = input.siteIds.filter((id) => !sites.some((s) => s.slug === id));
        // Let the model correct a bad site ID instead of failing the whole run; it isn't counted as a search.
        if (unknownIds.length)
          output = {
            error: `Unknown siteIds: ${unknownIds.join(", ")}. Use only these IDs: ${sites.map((s) => s.slug).join(", ")}.`,
          };
        else if (++searchCount > 3)
          output = {
            error: "Search budget exhausted. Use existing sources or report insufficient evidence.",
          };
        else {
          const domains =
            input.scope === "curated"
              ? sites
                  .filter((s) => !input.siteIds.length || input.siteIds.includes(s.slug))
                  .map((s) => new URL(s.url).hostname)
              : [];
          await stage(`searching-${turn}-${index}`, "searching");
          const hits = await checkpoint(key, async () => {
            await check();
            return retrieval.search(input.query, domains, signal());
          });
          hits.forEach((h) => allowed.add(new URL(h.url).href));
          output = { results: hits };
          await checkpoint(`${key}-progress`, () =>
            service.progress(planId, runId, "searching", { sourcesDiscovered: allowed.size - sites.length }),
          );
        }
      } else if (call.name === "extractContent") {
        const input = z.object({ urls: z.array(z.string().url()).min(1).max(2) }).parse(call.input);
        const fresh = input.urls.filter((url) => !seen.has(new URL(url).href));
        const notAllowed = fresh.filter((url) => !allowed.has(new URL(url).href));
        // Still never fetched; the model is told to use search results instead of failing the run.
        if (notAllowed.length)
          output = {
            error: `Only URLs returned by searchSites or listed in the source registry can be extracted. Not allowed: ${notAllowed.join(", ")}`,
          };
        else if (extractionCount + fresh.length > 6) output = { error: "Extraction budget exhausted." };
        else {
          extractionCount += fresh.length;
          fresh.forEach((url) => seen.add(new URL(url).href));
          await stage(`extracting-${turn}-${index}`, "extracting");
          const extracted = await Promise.all(
            fresh.map((url, urlIndex) =>
              checkpoint(`${key}-url-${urlIndex}`, async () => {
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
              }),
            ),
          );
          failedExtractions += extracted.filter((s) => s.extractionStatus === "failed").length;
          await checkpoint(`${key}-save`, async () => {
            for (const source of extracted) await service.saveSource(planId, runId, source);
            return true;
          });
          output = { sources: extracted };
        }
      } else throw new CivicError(400, "UNKNOWN_TOOL", "Unknown agent tool");
      messages.push({
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: call.id,
            toolName: call.name,
            output: { type: "json", value: json(output) },
          },
        ],
      });
    }
  }
  return checkpoint("budget-exhausted", () =>
    service.finish(planId, runId, {
      outcome: "insufficient_evidence",
      text: "Research reached its bounded tool budget without a supported roadmap. Refine the question or try again.",
    }),
  );
}
