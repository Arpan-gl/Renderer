// RAG Database Connection
// Separate connection pool for the RAG/vector database

import { Pool } from 'pg';

// RAG database connection (separate from main app database)
const ragConnectionString = process.env.RAG_DATABASE_URL;

// Create connection pool for RAG database
export const ragPool = new Pool({
  connectionString: ragConnectionString || process.env.DATABASE_URL,
  max: 10,           // Maximum connections in pool
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: (ragConnectionString || process.env.DATABASE_URL)?.includes('localhost') 
    ? false 
    : { rejectUnauthorized: false }
});

// Handle pool errors
ragPool.on('error', () => {
  // Silently handle idle client errors
});

// Track if schema has been initialized
let schemaInitialized = false;

/**
 * Initialize RAG database schema if it doesn't exist
 */
export async function initializeRagSchema() {
  if (schemaInitialized) return;

  const client = await ragPool.connect();
  try {
    // Check if documents table exists
    const tableCheck = await client.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'documents'
      );
    `);

    if (!tableCheck.rows[0].exists) {
      console.log('🔄 Initializing RAG schema...');

      // Enable pgvector extension
      await client.query('CREATE EXTENSION IF NOT EXISTS vector;');

      // Create documents table
      await client.query(`
        CREATE TABLE IF NOT EXISTS documents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          document_type TEXT NOT NULL DEFAULT 'custom',
          prompt TEXT NOT NULL,
          latex_content TEXT NOT NULL,
          metadata JSONB,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // Add metadata column if it doesn't exist (for backwards compatibility)
      try {
        await client.query(`
          ALTER TABLE documents ADD COLUMN IF NOT EXISTS metadata JSONB;
        `);
      } catch (e) {
        // Column might already exist
      }

      // Create latex_chunks table
      await client.query(`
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
          embedding VECTOR(1024),
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);

      // Create indexes
      await client.query('CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_latex_chunks_document_id ON latex_chunks(document_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_latex_chunks_node_type ON latex_chunks(node_type);');

      // Create HNSW index for vector search
      await client.query(`
        CREATE INDEX IF NOT EXISTS idx_latex_chunks_embedding ON latex_chunks 
        USING hnsw (embedding vector_cosine_ops)
        WITH (m = 16, ef_construction = 64);
      `);

      // Create search function
      await client.query(`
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
      `);

      console.log('✅ RAG schema initialized successfully');
      schemaInitialized = true;
    } else {
      schemaInitialized = true;
    }
  } catch (error: any) {
    console.error('Error initializing RAG schema:', error.message);
    // Don't throw - allow app to continue
  } finally {
    client.release();
  }
}
// Graceful shutdown
process.on('SIGINT', () => {
  ragPool.end();
});

process.on('SIGTERM', () => {
  ragPool.end();
});
