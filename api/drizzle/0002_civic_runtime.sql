-- Additive migration only. Apply after the existing plans migration has been verified.
CREATE TABLE IF NOT EXISTS civic_plan_runtime (
  id uuid PRIMARY KEY REFERENCES plans(id),
  owner_id text NOT NULL,
  create_key uuid NOT NULL,
  version integer NOT NULL DEFAULT 0,
  deleted boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL,
  UNIQUE(owner_id, create_key)
);
CREATE INDEX IF NOT EXISTS civic_runtime_owner ON civic_plan_runtime(owner_id, deleted);
CREATE TABLE IF NOT EXISTS civic_source_registry (
  slug text PRIMARY KEY,
  url text NOT NULL,
  authority text NOT NULL,
  description text NOT NULL
);
CREATE TABLE IF NOT EXISTS civic_source_cache (
  cache_key text PRIMARY KEY,
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
