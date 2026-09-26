# Hackathon — Todos App

Full-stack todos: Clerk auth, Express API, Neon Postgres.

The backend also provides five non-AI roadmap endpoints with saved progress and separate message storage. See [Roadmap API setup and examples](docs/ROADMAP_API.md). No real government procedures or AI endpoints are bundled yet; a labelled development fixture is available for testing.

## Structure

```text
.                  # npm workspaces root (single package-lock.json)
├── api/   # Express + TypeScript + Drizzle ORM + Zod (modular: src/modules/*)
└── web/   # Vite + React 19 + Tailwind v4 + shadcn/ui
```

Install once at root (`npm install`) — never inside `api/` or `web/`.

## Prerequisites

- Node `>= 20.9`
- Neon Postgres database ([neon.tech](https://neon.tech))
- Clerk application ([dashboard.clerk.com](https://dashboard.clerk.com)) — publishable + secret keys

## Setup (npm workspaces — install once at root)

```bash
npm install
cp api/.env.example api/.env   # fill DATABASE_URL, CLERK_* keys
cp web/.env.example web/.env   # set VITE_API_URL, VITE_CLERK_PUBLISHABLE_KEY
npm run db:push
SEED_CLERK_ID=user_xxx npm run db:seed # optional demo data for your Clerk user
```

## Run

```bash
npm run dev          # api :3000 + web :5173 together
npm run dev:api      # api only
npm run dev:web      # web only
```

API `CORS_ORIGIN` already allows `http://localhost:5173`.

## API

| Method | Route             | Auth | Description                          |
| ------ | ----------------- | ---- | ------------------------------------ |
| GET    | `/health`         | no   | liveness                             |
| GET    | `/ready`          | no   | readiness (DB ping)                  |
| GET    | `/api/todos`      | yes  | list own todos (`page,limit,completed`) |
| GET    | `/api/todos/:id`  | yes  | get one own todo                     |
| POST   | `/api/todos`      | yes  | create `{title}`                     |
| PATCH  | `/api/todos/:id`  | yes  | update `{title?, completed?}`        |
| DELETE | `/api/todos/:id`  | yes  | delete                               |

Auth = Clerk session (cookie/header); unauthenticated → `401` JSON. Todos are scoped per user via `clerk_id` — no local users table.

## API database workflow

```bash
npm run db:generate   # new migration from schema changes
npm run db:migrate    # apply migrations (prod)
npm run db:push       # push schema directly (dev)
npm run db:studio     # browse data
npm run db:seed       # demo todos (SEED_CLERK_ID=...)
```

New module: copy `api/src/modules/todos/` → `api/src/modules/<name>/`, re-export from `src/db/schema.ts` and mount in `src/app.ts`.

## Checks

```bash
npm run typecheck  # tsc in both workspaces
npm run lint       # eslint in both workspaces
npm run build      # build api + web
```

CI (`.github/workflows/ci.yml`) runs all three on push/PR.

## Troubleshooting

- `API listening on :3000` never appears + Zod error on boot → `api/.env` missing/invalid (`DATABASE_URL`, `CLERK_*`). Compare with `api/.env.example`.
- Web shows `VITE_CLERK_PUBLISHABLE_KEY is required` → `web/.env` missing. Compare with `web/.env.example`.
- `401 Unauthorized` from `/api/todos` → sign in first; todos are scoped per Clerk user (`clerk_id`).
