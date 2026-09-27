# Run the multi-agent demo

Work in **hackathon**, the newer project folder.

## Start

From PowerShell:

```powershell
cd "C:\Razeen\TE Internal Hackathon\hackathon"
npm run demo
```

Keep the terminal open. The launcher starts the API, frontend, and Inngest worker together:

| Service | Address |
| --- | --- |
| App | http://localhost:5176 |
| Inngest runs | http://127.0.0.1:8296 |
| API readiness | http://127.0.0.1:3006/ready |
| Free UI preview | http://localhost:5176/test/research-preview.html |

Use `localhost` for the app and sign in through Clerk. These ports keep the demo separate from an existing app on port 5173. Stop this launcher's processes with **Ctrl+C**. If a port is occupied, stop the previous demo terminal or set `DEMO_API_PORT`, `DEMO_WEB_PORT`, and `DEMO_INNGEST_PORT` before restarting.

The existing `api/.env` supplies the backend keys and database connection. The launcher passes only the public Clerk key and API URL to Vite. On another checkout, install dependencies with `npm install` and create `api/.env` from `api/.env.example`. Node 22 is recommended for the launcher. No database migration is introduced by this change. The first launch may download the Inngest CLI from npm.

## Walk through it

1. Open the app and sign in. Start a **new plan** so you see the new research flow.
2. Try this explicitly hypothetical request:

   > For a demonstration, explain the process for an adult applying for a fresh ordinary Indian passport in Mumbai, Maharashtra, before submitting any application. Research the steps, documents, prerequisites, fees and published timelines. Keep unsupported details unknown.

3. Answer any intake questions, review the brief, and confirm it to start research.
4. Watch the parallel branches find references, compare Exa text, and read selected pages. Expand **Research usage** for searches, AI calls, elapsed time, and Firecrawl reservations.
5. Inspect the resulting steps and source citations. Expand **How this answer was researched** to review the branch results and limits. Source cards or “finished with gaps” are valid partial outcomes, not a complete procedure.
6. Ask a focused follow-up in chat. Missing information can trigger fresh research; asking a question does not change the saved roadmap.

For an immediate visual walkthrough without login or API spending, use the **Free UI preview** above. Its three buttons display synthetic parallel, credit-limit, and incomplete-result states using the actual research component. It does not demonstrate real research quality.

## Waiting time and credits

Defaults in `api/.env.example` are three parallel agents, six searches, eighteen AI calls, 90 seconds for research, and another 60 seconds for synthesis and checking. These are allowances, not an end-to-end guarantee: queueing, database work, and network overhead add time. Smaller tasks can finish earlier. Source reuse and bounded extraction reduce repeated work.

`FIRECRAWL_MAX_CREDITS_PER_RUN=3` is shared by all agents in one run, not an account-wide limit. Reservations happen before requests. Missing or unexpectedly high billing metadata pauses new extraction; uncertain requests retain their reservations. Known PDFs use Exa text, and guarded Firecrawl requests disable paid PDF parsing and automatic proxy escalation. The UI's reserved count is not a billing receipt.

To disable Firecrawl spending for the demo, add this to `api/.env`, then restart the demo:

```dotenv
FIRECRAWL_MAX_CREDITS_PER_RUN=0
```

Exa and model calls still use their own allowances. Increasing the Firecrawl limit is a deliberate configuration change; the system never increases it automatically.

## Verification and limits

- Automated tests cover parallel execution, shared reservations, duplicate suppression, replay, cancellation, deadlines, grounding failures, follow-up research, and read-only chat.
- Live provider checks used an in-memory store, so they did not create plans in the real database. One run produced a partial source-checked roadmap in about 80 seconds with one Firecrawl credit. A later Exa-only run took about 71 seconds and correctly fell back to source cards after grounding rejection. These are individual measurements, not an A/B speed or quality benchmark.
- The app loads, the database readiness endpoint responds, and Inngest registers the worker functions. The new activity component was checked in the browser. A complete signed-in browser submission has not been verified; use the walkthrough above for that acceptance check.

If research remains queued, check the Inngest terminal/dashboard and confirm the app is registered at `http://127.0.0.1:3006/api/inngest`. If the browser cannot reach the API, check `/ready` and the launcher's terminal. Restart after editing backend environment settings or backend source files.

## Local checks

```powershell
npm run typecheck -w api
npm exec -w web -- tsc -b --pretty false
npm run test -w api
npm run lint
npm run build
```

Verify each code change compiles before moving to the next file. The standalone live-provider smoke script is `api/scripts/multi-agent-smoke.ts`; it costs provider credits and is separate from the ordinary test suite.
