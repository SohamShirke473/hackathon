# Hackathon Starter

Full-stack starter with Clerk authentication, an Express API, Neon Postgres, and Inngest.

## Structure

```text
.                  # npm workspaces root (single package-lock.json)
├── api/            # Express + TypeScript + Drizzle ORM + Zod
└── web/            # Vite + React 19 + Tailwind v4 + shadcn/ui
```

Install once at root with `npm install`.

## Prerequisites

- Node `>= 22.22` or Node 24 (required by the current frontend dependencies)
- Neon Postgres database ([neon.tech](https://neon.tech))
- Clerk application ([dashboard.clerk.com](https://dashboard.clerk.com))

Copy `api/.env.example` to `api/.env` and `web/.env.example` to `web/.env`, then set the database, Clerk, and API URL values.

## Run

```bash
npm run dev          # api :3000 + web :5173 together
npm run dev:api      # api only
npm run dev:web      # web only
```

The API includes health and readiness endpoints, Clerk middleware, and an Inngest endpoint. Add new API modules under `api/src/modules/` and mount them in `api/src/app.ts`.

New plans follow **query → contextual Q&A → summary review → research → graph**. All AI tasks use the configured shared model. The doubled default allowance is 6 searches, 8 URLs and 16 ordinary turns shared between intake and research, plus 4 finalisation turns. Research seeks cited prerequisites before finalising a connected roadmap. See [the API README](api/README.md) and [the example research prompt](PASSPORT_RESEARCH_PROMPT.md).

## Database

```bash
npm run db:generate
npm run db:migrate
npm run db:push
npm run db:studio
```

## Checks

```bash
npm run typecheck
npm run lint
npm run build
```
