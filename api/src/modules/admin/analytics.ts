import type { RecordState } from "../civic/store.ts";

export type FunnelStage = { key: string; label: string; count: number };
export type Frequency = { text: string; count: number };
export type OutcomeCount = { key: string; count: number };
export type AdminAnalytics = {
  totalPlans: number;
  funnel: FunnelStage[];
  topQueries: Frequency[];
  topKeywords: Frequency[];
  runIntents: OutcomeCount[];
  runOutcomes: OutcomeCount[];
  contentGaps: OutcomeCount[];
  generatedAt: string;
};

const STOPWORDS = new Set([
  "a", "an", "the", "for", "to", "of", "in", "on", "and", "or", "is", "are", "my", "i",
  "how", "do", "does", "can", "get", "with", "from", "want", "need", "please", "help",
  "you", "your", "me", "it", "this", "that", "what", "when", "where", "should", "would",
  "be", "am", "at", "as", "by", "if", "so", "not", "have", "has", "will", "about",
]);

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function tally<T extends string>(values: Iterable<T>): OutcomeCount[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

const CONTENT_GAP_OUTCOMES = new Set(["unsupported", "insufficient_evidence", "needs_clarification"]);

export function computeAdminAnalytics(records: RecordState[]): AdminAnalytics {
  const active = records.filter((r) => !r.deleted);

  // Each predicate implies the previous one, so counts are strictly monotonic
  // and the gaps between stages are real drop-off, not double-counted overlap.
  const reachedIntake = active.filter((r) => r.plan.intake != null);
  const confirmedIntake = reachedIntake.filter((r) => r.plan.intake?.status === "confirmed");
  const roadmapReady = confirmedIntake.filter((r) => r.plan.state === "ready");
  const engaged = roadmapReady.filter((r) => {
    const progress = r.plan.graphJson.evaluation?.progress;
    const askedAndAnswered = Object.values(r.runs).some(
      (run) => run.run.intent === "ask" && run.run.status === "completed",
    );
    return askedAndAnswered || (progress?.completed ?? 0) > 0;
  });
  const completedAll = engaged.filter((r) => {
    const progress = r.plan.graphJson.evaluation?.progress;
    return !!progress && progress.total > 0 && progress.completed === progress.total;
  });

  const funnel: FunnelStage[] = [
    { key: "created", label: "Plan created", count: active.length },
    { key: "intake_started", label: "Started intake questions", count: reachedIntake.length },
    { key: "intake_confirmed", label: "Confirmed context", count: confirmedIntake.length },
    { key: "roadmap_ready", label: "Roadmap built", count: roadmapReady.length },
    { key: "engaged", label: "Asked a question or completed a step", count: engaged.length },
    { key: "completed", label: "Completed every step", count: completedAll.length },
  ];

  const queryCounts = new Map<string, number>();
  const keywordCounts = new Map<string, number>();
  for (const r of active) {
    const raw = r.plan.originalQuery ?? (r.plan.title !== "Civic research" ? r.plan.title : null);
    if (!raw) continue;
    const text = normalize(raw);
    if (!text) continue;
    queryCounts.set(text, (queryCounts.get(text) ?? 0) + 1);
    for (const token of text.split(/[^a-z0-9]+/i))
      if (token.length >= 3 && !STOPWORDS.has(token))
        keywordCounts.set(token, (keywordCounts.get(token) ?? 0) + 1);
  }
  const toFrequency = (counts: Map<string, number>, limit: number): Frequency[] =>
    [...counts.entries()]
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
      .slice(0, limit);

  const allRuns = active.flatMap((r) => Object.values(r.runs).map((x) => x.run));
  const runOutcomes = tally(allRuns.map((run) => run.outcome ?? "none"));

  return {
    totalPlans: active.length,
    funnel,
    topQueries: toFrequency(queryCounts, 10),
    topKeywords: toFrequency(keywordCounts, 15),
    runIntents: tally(allRuns.map((run) => run.intent)),
    runOutcomes,
    contentGaps: runOutcomes.filter((o) => CONTENT_GAP_OUTCOMES.has(o.key)),
    generatedAt: new Date().toISOString(),
  };
}
