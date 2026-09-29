import type { Plan, Run, UIMessage } from "../civic/contracts.ts";

type EvidenceRef = { id: string; sourceUrl: string };
export type AnalyticsRecord = {
  deleted: boolean;
  plan: Pick<Plan, "createdAt" | "originalQuery" | "title" | "state" | "intake"> & {
    graphJson: { evaluation: Plan["graphJson"]["evaluation"]; evidence?: EvidenceRef[] };
  };
  runs: Record<string, { run: Pick<Run, "id" | "intent" | "status" | "outcome" | "createdAt" | "finishedAt" | "baseRevision" | "committedRevision"> }>;
  messages?: Pick<UIMessage, "id" | "role" | "metadata">[];
  snapshots?: Record<string, { evidence?: EvidenceRef[] }>;
};
export type ActivityPoint = { label: string; date: string; plans: number; questions: number; roadmap: number };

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
  period: { days: number | null; start: string; end: string; timezone: string; earliestRecord: string | null };
  activity: ActivityPoint[];
  citations: { eligible: number; cited: number; percent: number | null };
  previous: { plans: number; questions: number; roadmaps: number; citationPercent: number | null };
  runStatuses: OutcomeCount[];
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

const DAY = 86_400_000;
const IST = 19_800_000;
const dateKey = (value: number) => new Date(value + IST).toISOString().slice(0, 10);
const timestamp = (value: string | undefined | null) => value ? Date.parse(value) : NaN;

// Cohort cards show today's progress for plans created in the period. They are
// not historical progress snapshots. Activity instead uses each event's date.
export function computeAdminAnalytics(records: AnalyticsRecord[], days: number | null = null, now = new Date()): AdminAnalytics {
  const retained = records.filter((r) => !r.deleted);
  const end = now.getTime();
  const today = Math.floor((end + IST) / DAY) * DAY - IST;
  const start = days == null ? -Infinity : today - (days - 1) * DAY;
  const inside = (value: string | undefined | null, from = start, to = end) => {
    const time = timestamp(value);
    return days == null && !Number.isFinite(time) ? true : time >= from && time < to;
  };
  const active = retained.filter(r => inside(r.plan.createdAt));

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
    for (const token of new Set(text.split(/[^\p{L}\p{M}\p{N}]+/u)))
      if (token.length >= 3 && !STOPWORDS.has(token))
        keywordCounts.set(token, (keywordCounts.get(token) ?? 0) + 1);
  }
  const toFrequency = (counts: Map<string, number>, limit: number): Frequency[] =>
    [...counts.entries()]
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
      .slice(0, limit);

  const allRuns = retained.flatMap((r) => Object.values(r.runs).map((x) => x.run));
  const startedRuns = allRuns.filter(r => inside(r.createdAt));
  const finishedRuns = allRuns.filter(r => r.status === "completed" && inside(r.finishedAt));
  const runOutcomes = tally(finishedRuns.map((run) => run.outcome ?? "none"));
  const citationsFor = (from: number, to: number) => {
    let eligible = 0, cited = 0;
    for (const record of retained) for (const { run } of Object.values(record.runs)) {
      if (!["ask", "generate", "revise"].includes(run.intent) || run.status !== "completed" || !inside(run.finishedAt, from, to)) continue;
      eligible++;
      const message = record.messages?.find(m => m.role === "assistant" && m.metadata.runId === run.id && m.metadata.completionState === "complete");
      // Retrieved sourceIds are NOT proof of citation. Resolve explicitly cited
      // evidence IDs against the graph revision that this response used/saved.
      const revision = run.committedRevision ?? run.baseRevision;
      const evidence = record.snapshots?.[String(revision)]?.evidence ?? [];
      if (message?.metadata.evidenceIds.some(id => evidence.some(e => e.id === id && /^https?:\/\//i.test(e.sourceUrl)))) cited++;
    }
    return { eligible, cited, percent: eligible ? Math.round(cited / eligible * 100) : null };
  };
  const previousStart = start - (days ?? 30) * DAY;
  const dates = retained.map(r => timestamp(r.plan.createdAt)).filter(Number.isFinite);
  const activityStart = days == null ? today - 29 * DAY : start;
  const activity: ActivityPoint[] = Array.from({ length: days ?? 30 }, (_, index) => {
    const day = activityStart + index * DAY;
    return { date: dateKey(day), label: new Date(day + IST).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }), plans: 0, questions: 0, roadmap: 0 };
  });
  const buckets = new Map(activity.map(p => [p.date, p]));
  const add = (value: string | null | undefined, kind: "plans" | "questions" | "roadmap") => {
    const time = timestamp(value);
    if (!Number.isFinite(time) || time >= end) return;
    const bucket = buckets.get(dateKey(time));
    if (bucket) bucket[kind]++;
  };
  for (const r of retained) add(r.plan.createdAt, "plans");
  for (const run of allRuns) {
    if (run.intent === "ask") add(run.createdAt, "questions");
    if (["generate", "revise"].includes(run.intent) && run.status === "completed" && run.outcome === "graph_updated") add(run.finishedAt, "roadmap");
  }

  return {
    totalPlans: active.length,
    funnel,
    topQueries: toFrequency(queryCounts, 10),
    topKeywords: toFrequency(keywordCounts, 15),
    runIntents: tally(startedRuns.map((run) => run.intent)),
    runOutcomes,
    contentGaps: runOutcomes.filter((o) => CONTENT_GAP_OUTCOMES.has(o.key)),
    generatedAt: now.toISOString(),
    period: { days, start: new Date(Number.isFinite(start) ? start : activityStart).toISOString(), end: now.toISOString(), timezone: "Asia/Kolkata", earliestRecord: dates.length ? new Date(Math.min(...dates)).toISOString() : null },
    activity,
    citations: citationsFor(start, end),
    previous: {
      plans: retained.filter(r => inside(r.plan.createdAt, previousStart, start)).length,
      questions: allRuns.filter(r => r.intent === "ask" && inside(r.createdAt, previousStart, start)).length,
      roadmaps: allRuns.filter(r => ["generate", "revise"].includes(r.intent) && r.status === "completed" && r.outcome === "graph_updated" && inside(r.finishedAt, previousStart, start)).length,
      citationPercent: citationsFor(previousStart, start).percent,
    },
    runStatuses: tally(startedRuns.map(r => r.status)),
  };
}
