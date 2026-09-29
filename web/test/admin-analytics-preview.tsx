// Loopback-only synthetic QA. Query cache is pre-seeded so no real auth/network is used.
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AnalyticsTab } from "../src/routes/admin-page.tsx"
import { adminKeys } from "../src/features/admin/hooks.ts"
import "../src/i18n/config.ts"
import "../src/index.css"

if (!["localhost", "127.0.0.1"].includes(location.hostname))
  throw new Error("This harness requires a loopback server.")

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: Infinity, retry: false, refetchOnMount: false, refetchOnWindowFocus: false } },
})
for (const days of [7, 14, 30, 90]) queryClient.setQueryData([...adminKeys.analytics, days], {
  totalPlans: 42,
  funnel: [
    { key: "created", label: "Plan created", count: 42 },
    { key: "intake_started", label: "Started intake questions", count: 36 },
    { key: "intake_confirmed", label: "Confirmed context", count: 29 },
    { key: "roadmap_ready", label: "Roadmap built", count: 21 },
    { key: "engaged", label: "Asked a question or completed a step", count: 14 },
    { key: "completed", label: "Completed every step", count: 5 },
  ],
  topQueries: [
    {
      text: "i live in mumbai, maharashtra. my passport application stage is i have just taken appointment for police verification, what should i do next and how long will it take",
      count: 10,
    },
    { text: "how do i renew my trade license in mumbai", count: 7 },
    { text: "register a food business under fssai", count: 5 },
    { text: "udyam msme registration steps", count: 4 },
    { text: "property tax payment bmc", count: 3 },
  ],
  topKeywords: [
    { text: "license", count: 9 },
    { text: "trade", count: 7 },
    { text: "food", count: 5 },
    { text: "registration", count: 5 },
    { text: "property", count: 3 },
    { text: "tax", count: 3 },
  ],
  runIntents: [
    { key: "generate", count: 42 },
    { key: "ask", count: 27 },
    { key: "revise", count: 9 },
    { key: "intake", count: 36 },
  ],
  runOutcomes: [
    { key: "graph_updated", count: 30 },
    { key: "answer_only", count: 18 },
    { key: "insufficient_evidence", count: 6 },
    { key: "unsupported", count: 4 },
    { key: "needs_clarification", count: 3 },
  ],
  contentGaps: [
    { key: "insufficient_evidence", count: 6 },
    { key: "unsupported", count: 4 },
    { key: "needs_clarification", count: 3 },
  ],
  generatedAt: new Date().toISOString(),
  period: { days, start: "2026-09-01T00:00:00Z", end: new Date().toISOString(), timezone: "Asia/Kolkata", earliestRecord: "2026-09-27T00:00:00Z" },
  citations: { eligible: 61, cited: 48, percent: 79 },
  previous: { plans: 0, questions: 0, roadmaps: 0, citationPercent: null },
  runStatuses: [{ key: "completed", count: 97 }, { key: "failed", count: 9 }, { key: "cancelled", count: 8 }],
  activity: Array.from({ length: days }, (_, index) => {
    const day = new Date(Date.UTC(2026, 8, 29 - days + 1 + index));
    const offset = days - index;
    return { date: day.toISOString().slice(0, 10), label: day.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }), plans: offset === 3 ? 25 : offset === 2 ? 17 : 0, questions: offset === 3 ? 12 : offset === 2 ? 15 : 0, roadmap: offset === 3 ? 18 : offset === 2 ? 12 : 0 };
  }),
})

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <main className="p-6">
      <h1 className="mb-4 text-xl font-semibold">Admin analytics — synthetic data</h1>
      <AnalyticsTab />
    </main>
  </QueryClientProvider>,
)
