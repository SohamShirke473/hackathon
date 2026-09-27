-- Additive only: adds optimistic-locking version columns to the existing
-- content and civic_source_registry tables for the new /api/admin module.
-- No tables are dropped or renamed; existing rows default to version 0.
ALTER TABLE content ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 0;
ALTER TABLE civic_source_registry ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 0;
