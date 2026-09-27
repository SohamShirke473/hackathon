import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

// Deliberately separate from historical migrations, which include destructive statements.
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in api/.env");
const sql = neon(process.env.DATABASE_URL);
const extension = await sql`select extversion from pg_extension where extname='vector'`;
if (!extension.length) throw new Error("Enable pgvector on this database before running RAG setup. No schema changed.");
const existing = await sql`select table_name,column_name,udt_name from information_schema.columns
  where table_schema='public' and table_name in ('civic_rag_documents','civic_rag_chunks')`;
const expected: Record<string, Record<string, string>> = {
  civic_rag_documents: { id: "text", url: "text", source: "jsonb", embedding_model: "text", status: "text",
    event_id: "uuid", dispatched_at: "timestamptz", indexed_at: "timestamptz", fetched_at: "timestamptz", expires_at: "timestamptz", error: "text" },
  civic_rag_chunks: { id: "text", document_id: "text", passage_id: "text", ordinal: "int4", content: "text", embedding: "vector" },
};
for (const [table, columns] of Object.entries(expected)) {
  const rows = existing.filter(row => row.table_name === table);
  if (rows.length && Object.entries(columns).some(([name, type]) =>
    !rows.some(row => row.column_name === name && row.udt_name === type))) {
    throw new Error(`Existing ${table} differs from the expected schema. No schema changed.`);
  }
}
const dimensions = await sql`select format_type(a.atttypid,a.atttypmod) as type
  from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='civic_rag_chunks' and a.attname='embedding'`;
if (dimensions.length && dimensions[0].type !== "vector(1024)") throw new Error("Existing vector dimensions differ. No schema changed.");
const migration = await readFile(new URL("../drizzle/0003_civic_rag.sql", import.meta.url), "utf8");
await sql.transaction(migration.split(";").map(statement => statement.trim()).filter(Boolean).map(statement => sql.query(statement)));
console.log(`RAG tables and cosine HNSW index ready; pgvector ${extension[0].extversion}. Existing tables preserved.`);
