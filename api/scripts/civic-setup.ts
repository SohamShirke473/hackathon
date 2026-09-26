import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";
import sites from "../src/modules/civic/sites.json" with { type: "json" };

// Additive, idempotent setup. Deliberately does not execute migration 0001,
// whose DROP TABLE todos is unsafe for an existing teammate's database.
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in api/.env");
const sql = neon(process.env.DATABASE_URL);
const existing =
  await sql`select column_name,data_type from information_schema.columns where table_schema='public' and table_name='plans'`;
const required: Record<string, string> = {
  id: "uuid",
  clerk_user_id: "text",
  title: "character varying",
  graph_json: "jsonb",
  revision: "integer",
  created_at: "timestamp with time zone",
  updated_at: "timestamp with time zone",
};
if (
  existing.length &&
  Object.entries(required).some(
    ([name, type]) => !existing.some((c) => c.column_name === name && c.data_type === type),
  )
)
  throw new Error(
    "Existing plans schema differs. Reconcile its migration history before running civic setup. No tables changed.",
  );
const bootstrap = `CREATE TABLE IF NOT EXISTS plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clerk_user_id text NOT NULL,
 title varchar(255) NOT NULL, graph_json jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 1 CONSTRAINT plans_positive_revision CHECK (revision>0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
)`;
const migration = await readFile(new URL("../drizzle/0002_civic_runtime.sql", import.meta.url), "utf8");
await sql.transaction([
  sql.query(bootstrap),
  sql.query("CREATE INDEX IF NOT EXISTS plans_owner_updated_idx ON plans(clerk_user_id,updated_at,id)"),
  ...migration
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => sql.query(s)),
  ...sites.map(
    (site) => sql`insert into civic_source_registry(slug,url,authority,description)
    values(${site.slug},${site.url},${site.authority},${site.description})
    on conflict(slug) do update set url=excluded.url,authority=excluded.authority,description=excluded.description`,
  ),
]);
console.log(
  `Civic tables ready; ${sites.length} source registry entries seeded. Existing plans and Todos preserved.`,
);
