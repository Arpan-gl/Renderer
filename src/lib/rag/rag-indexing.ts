/**
 * RAG Indexing Operations
 */
import { pool } from './rag-types';
import { getEmbeddingClient, EmbeddingClient } from '../embeddings';
import { parseLatex, prepareChunksForEmbedding } from '../latex-parser';

/**
 * Index a document for RAG (parse, embed, store chunks)
 * Gracefully handles embedding service unavailability
 */
export async function indexDocument(
  documentId: string,
  latexContent: string
): Promise<number> {
  const client = await pool.connect();

  try {
    // Parse LaTeX into structural chunks
    const chunks = parseLatex(latexContent);

    if (chunks.length === 0) {
      return 0;
    }

    // Prepare text for embedding
    const textsToEmbed = prepareChunksForEmbedding(chunks);

    // Try to generate embeddings, but continue without them if service is unavailable
    let embeddingResult: { embeddings: number[][] } | null = null;
    
    try {
      const embeddingClient = getEmbeddingClient();
      embeddingResult = await embeddingClient.embedBatch(
        textsToEmbed,
        16,
        'document'
      );
      console.log('✅ Document embeddings generated successfully');
    } catch (embeddingError: any) {
      console.warn('⚠️  Embedding service unavailable, storing chunks without embeddings:', embeddingError.message);
      console.warn('💡 To enable semantic search, start the embedding service:');
      console.warn('   cd embedding-service && python main.py');
      // Continue without embeddings - chunks will be stored but without vector search
    }

    // Store chunks with embeddings (or NULL if service is unavailable)
    await client.query('BEGIN');

    // Clear existing chunks
    await client.query('DELETE FROM latex_chunks WHERE document_id = $1', [
      documentId,
    ]);

    // Insert new chunks
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const embedding = embeddingResult?.embeddings[i] || null;

      await client.query(
        `INSERT INTO latex_chunks (
          document_id, chunk_index, section_path, node_type,
          content, embedding, start_line, end_line, start_offset, end_offset
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          documentId,
          chunk.index,
          chunk.sectionPath,
          chunk.nodeType,
          chunk.content,
          embedding ? EmbeddingClient.toPostgresVector(embedding) : null,
          chunk.startLine,
          chunk.endLine,
          chunk.startOffset,
          chunk.endOffset,
        ]
      );
    }

    await client.query('COMMIT');

    return chunks.length;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
