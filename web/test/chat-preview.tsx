// Loopback-only synthetic QA. No production auth or real plan data is bypassed.
import { createRoot } from "react-dom/client"
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query"
import { PlanChat } from "../src/features/plans/components/PlanChat.tsx"
import { mockPlansApi } from "../src/lib/api/mock/mock-api.ts"
import { env } from "../src/env.ts"
import "../src/index.css"

if (
  !env.VITE_USE_MOCK_API ||
  !["localhost", "127.0.0.1"].includes(location.hostname)
)
  throw new Error(
    "This harness requires a loopback server and VITE_USE_MOCK_API=true."
  )
const planId = "a1b2c3d4-0000-4000-8000-000000000002"
const originalMessages = mockPlansApi.listMessages
mockPlansApi.listMessages = async (id) => {
  const result = await originalMessages(id)
  return {
    ...result,
    data: [
      {
        id: "chat-markdown-fixture",
        role: "assistant" as const,
        parts: [
          {
            type: "text" as const,
            text: `## Your next steps\n\n**Synthetic layout example — not civic advice.**\n\n1. Review the saved source.\n2. Check the document list.\n\n- Keep your application reference ready.\n- Use the [example portal](https://example.invalid/portal).\n\nLong link wrapping test:\nhttps://example.invalid/${"very-long-government-document-path-".repeat(10)}\n\n| Item | Status |\n| --- | --- |\n| Documents | Needs verification |\n| Fees | Unknown |\n\n> Only saved evidence is used.\n\n\`No horizontal scrolling required\``,
          },
        ],
        metadata: {
          createdAt: "2026-09-27T00:00:00Z",
          completionState: "complete" as const,
          sourceIds: [],
          evidenceIds: [],
        },
      },
      ...result.data,
    ],
  }
}
export function Preview() {
  const plan = useQuery({
    queryKey: ["preview-plan"],
    queryFn: () => mockPlansApi.getPlan(planId),
  })
  return (
    <main className="p-6">
      <h1 className="mb-4 text-xl font-semibold">
        Chat UI verification — synthetic data
      </h1>
      <p className="mb-4">
        Test Markdown, long links, history, and the chat controls.
      </p>
      {plan.data && <PlanChat planId={planId} graph={plan.data.graphJson} />}
    </main>
  )
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <Preview />
  </QueryClientProvider>
)
