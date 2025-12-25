-- RAG Database Initialization Script
-- This runs automatically when the Docker container starts for the first time

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Documents table - stores the full LaTeX documents
CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    document_type TEXT NOT NULL DEFAULT 'custom',
    prompt TEXT NOT NULL,
    latex_content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- LaTeX chunks table - stores parsed chunks with embeddings
CREATE TABLE IF NOT EXISTS latex_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    node_type TEXT NOT NULL,
    section_path TEXT,
    start_offset INTEGER NOT NULL,
    end_offset INTEGER NOT NULL,
    start_line INTEGER NOT NULL,
    end_line INTEGER NOT NULL,
    embedding VECTOR(1024),  -- BGE-M3 produces 1024-dimensional embeddings
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_latex_chunks_document_id ON latex_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_latex_chunks_node_type ON latex_chunks(node_type);

-- HNSW index for fast vector similarity search
-- m = 16: number of bi-directional links (higher = better recall, more memory)
-- ef_construction = 64: size of dynamic candidate list during construction
CREATE INDEX IF NOT EXISTS idx_latex_chunks_embedding ON latex_chunks 
USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

-- Function to search for similar chunks
CREATE OR REPLACE FUNCTION search_similar_chunks(
    query_embedding VECTOR(1024),
    target_document_id UUID DEFAULT NULL,
    match_threshold FLOAT DEFAULT 0.5,
    match_count INT DEFAULT 10
)
RETURNS TABLE (
    chunk_id UUID,
    document_id UUID,
    content TEXT,
    node_type TEXT,
    section_path TEXT,
    start_offset INTEGER,
    end_offset INTEGER,
    start_line INTEGER,
    end_line INTEGER,
    similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        lc.id as chunk_id,
        lc.document_id,
        lc.content,
        lc.node_type,
        lc.section_path,
        lc.start_offset,
        lc.end_offset,
        lc.start_line,
        lc.end_line,
        1 - (lc.embedding <=> query_embedding) as similarity
    FROM latex_chunks lc
    WHERE 
        lc.embedding IS NOT NULL
        AND (target_document_id IS NULL OR lc.document_id = target_document_id)
        AND 1 - (lc.embedding <=> query_embedding) > match_threshold
    ORDER BY lc.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- Function to update document timestamp
CREATE OR REPLACE FUNCTION update_document_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update timestamp
DROP TRIGGER IF EXISTS trigger_update_document_timestamp ON documents;
CREATE TRIGGER trigger_update_document_timestamp
    BEFORE UPDATE ON documents
    FOR EACH ROW
    EXECUTE FUNCTION update_document_timestamp();

-- Grant permissions (for security)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO rag_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO rag_user;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO rag_user;

-- Verification
DO $$
BEGIN
    RAISE NOTICE 'RAG Database initialized successfully!';
    RAISE NOTICE 'pgvector extension: enabled';
    RAISE NOTICE 'Tables: documents, latex_chunks';
    RAISE NOTICE 'HNSW index: created for 1024-dim vectors';
END $$;
