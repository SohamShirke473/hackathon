-- Additive only. pgvector is enabled separately by the database administrator.
CREATE TABLE IF NOT EXISTS civic_rag_documents (
  id text PRIMARY KEY,
  url text NOT NULL,
  source jsonb NOT NULL,
  embedding_model text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CONSTRAINT civic_rag_documents_status CHECK (status IN ('pending','ready','failed')),
  event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  dispatched_at timestamptz,
  indexed_at timestamptz,
  fetched_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  error text
);
CREATE INDEX IF NOT EXISTS civic_rag_documents_url_fetched ON civic_rag_documents(url,fetched_at);
CREATE INDEX IF NOT EXISTS civic_rag_documents_dispatch ON civic_rag_documents(status,dispatched_at);
CREATE TABLE IF NOT EXISTS civic_rag_chunks (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES civic_rag_documents(id) ON DELETE CASCADE,
  passage_id text NOT NULL,
  ordinal integer NOT NULL,
  content text NOT NULL,
  embedding vector(1024) NOT NULL,
  CONSTRAINT civic_rag_chunks_document_passage UNIQUE(document_id,passage_id)
);
CREATE INDEX IF NOT EXISTS civic_rag_chunks_document ON civic_rag_chunks(document_id);
CREATE INDEX IF NOT EXISTS civic_rag_chunks_embedding ON civic_rag_chunks USING hnsw (embedding vector_cosine_ops);
