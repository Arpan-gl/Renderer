/**
 * RAG Search Operations
 */
import { pool, ChunkSearchResult } from './rag-types';
import { getEmbeddingClient, EmbeddingClient } from '../embeddings';
import { LaTeXChunk } from '../latex-parser';

/**
 * Search for similar chunks within a document
 */
export async function searchChunks(
  documentId: string,
  query: string,
  limit: number = 5,
  similarityThreshold: number = 0.5
): Promise<ChunkSearchResult[]> {
  const client = await pool.connect();

  try {
    // Generate query embedding
    const embeddingClient = getEmbeddingClient();
    const queryEmbedding = await embeddingClient.embedSingle(query, 'query');
    const vectorStr = EmbeddingClient.toPostgresVector(queryEmbedding);

    // Try using the database function, fall back to direct query if it doesn't exist
    try {
      const result = await client.query(
        `SELECT * FROM search_similar_chunks($1::vector(1024), $2::uuid, $3::float, $4::integer)`,
        [vectorStr, documentId, similarityThreshold, limit]
      );

      return result.rows.map((row) => ({
        chunkId: row.chunk_id,
        content: row.content,
        sectionPath: row.section_path,
        nodeType: row.node_type,
        startOffset: row.start_offset,
        endOffset: row.end_offset,
        startLine: row.start_line,
        endLine: row.end_line,
        similarity: row.similarity,
      }));
    } catch (fnError: any) {
      // If function doesn't exist, use direct SQL query
      if (fnError.code === '42883') {
        const result = await client.query(
          `SELECT 
            lc.id AS chunk_id,
            lc.content,
            lc.section_path,
            lc.node_type,
            lc.start_offset,
            lc.end_offset,
            lc.start_line,
            lc.end_line,
            1 - (lc.embedding <=> $2::vector(1024)) AS similarity
          FROM latex_chunks lc
          WHERE lc.document_id = $1::uuid
            AND lc.embedding IS NOT NULL
            AND 1 - (lc.embedding <=> $2::vector(1024)) >= $4
          ORDER BY lc.embedding <=> $2::vector(1024)
          LIMIT $3`,
          [documentId, vectorStr, limit, similarityThreshold]
        );

        return result.rows.map((row) => ({
          chunkId: row.chunk_id,
          content: row.content,
          sectionPath: row.section_path,
          nodeType: row.node_type,
          startOffset: row.start_offset,
          endOffset: row.end_offset,
          startLine: row.start_line,
          endLine: row.end_line,
          similarity: row.similarity,
        }));
      }
      throw fnError;
    }
  } finally {
    client.release();
  }
}

/**
 * Search across all user's documents
 */
export async function searchUserDocuments(
  userId: number,
  query: string,
  limit: number = 10
): Promise<
  Array<ChunkSearchResult & { documentId: string; documentTitle: string }>
> {
  const client = await pool.connect();

  try {
    // Generate query embedding
    const embeddingClient = getEmbeddingClient();
    const queryEmbedding = await embeddingClient.embedSingle(query, 'query');

    const result = await client.query(
      `SELECT 
        lc.id as chunk_id,
        lc.content,
        lc.section_path,
        lc.node_type,
        lc.start_offset,
        lc.end_offset,
        lc.start_line,
        lc.end_line,
        d.id as document_id,
        d.title as document_title,
        1 - (lc.embedding <=> $1) as similarity
      FROM latex_chunks lc
      JOIN documents d ON lc.document_id = d.id
      WHERE d.user_id = $2
        AND lc.embedding IS NOT NULL
      ORDER BY lc.embedding <=> $1
      LIMIT $3`,
      [EmbeddingClient.toPostgresVector(queryEmbedding), userId, limit]
    );

    return result.rows.map((row) => ({
      chunkId: row.chunk_id,
      content: row.content,
      sectionPath: row.section_path,
      nodeType: row.node_type,
      startOffset: row.start_offset,
      endOffset: row.end_offset,
      startLine: row.start_line,
      endLine: row.end_line,
      similarity: row.similarity,
      documentId: row.document_id,
      documentTitle: row.document_title,
    }));
  } finally {
    client.release();
  }
}

/**
 * Get all chunks for a document (without embeddings)
 */
export async function getDocumentChunks(
  documentId: string
): Promise<LaTeXChunk[]> {
  const client = await pool.connect();

  try {
    const result = await client.query(
      `SELECT 
        chunk_index as index,
        section_path as "sectionPath",
        node_type as "nodeType",
        content,
        start_line as "startLine",
        end_line as "endLine",
        start_offset as "startOffset",
        end_offset as "endOffset"
      FROM latex_chunks
      WHERE document_id = $1
      ORDER BY chunk_index`,
      [documentId]
    );

    return result.rows;
  } finally {
    client.release();
  }
}

/**
 * Get a specific chunk by ID
 */
export async function getChunk(chunkId: string): Promise<LaTeXChunk | null> {
  const client = await pool.connect();

  try {
    const result = await client.query(
      `SELECT 
        chunk_index as index,
        section_path as "sectionPath",
        node_type as "nodeType",
        content,
        start_line as "startLine",
        end_line as "endLine",
        start_offset as "startOffset",
        end_offset as "endOffset"
      FROM latex_chunks
      WHERE id = $1`,
      [chunkId]
    );

    return result.rows.length > 0 ? result.rows[0] : null;
  } finally {
    client.release();
  }
}
