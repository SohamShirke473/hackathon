import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";
import sites from "../src/modules/civic/sites.json" with { type: "json" };

// Additive, idempotent setup for the /api/admin module. Only touches the two
// existing tables it manages (content, civic_source_registry) via
// ALTER TABLE ... ADD COLUMN IF NOT EXISTS; never drops or overwrites rows.
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in api/.env");
const sql = neon(process.env.DATABASE_URL);
const migration = await readFile(new URL("../drizzle/0004_admin_existing_tables.sql", import.meta.url), "utf8");
await sql.transaction([
  ...migration
    .split("\n")
    .filter((line) => line.trim() && !line.trim().startsWith("--"))
    .map((line) => sql.query(line)),
  // Seed missing default sources only; never overwrite an edited or deleted default.
  ...sites.map(
    (site) => sql`insert into civic_source_registry(slug,url,authority,description)
    values(${site.slug},${site.url},${site.authority},${site.description})
    on conflict(slug) do nothing`,
  ),
]);
console.log("Admin tables ready. Existing content and source registry rows preserved.");
