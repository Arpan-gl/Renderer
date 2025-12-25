/**
 * RAG Document Operations
 */
import { pool, Document, CreateDocumentInput, mapDocumentRow } from './rag-types';
import { indexDocument } from './rag-indexing';
import { initializeRagSchema } from '../rag-database';

/**
 * Create a new document and index it for RAG
 */
export async function createDocument(
  input: CreateDocumentInput
): Promise<Document> {
  // Ensure schema is initialized
  await initializeRagSchema();

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Insert document with optional metadata
    const insertQuery = `
      INSERT INTO documents (user_id, title, document_type, latex_content, prompt, metadata)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `;

    const metadataJson = input.metadata ? JSON.stringify(input.metadata) : null;

    const result = await client.query(insertQuery, [
      input.userId.toString(),
      input.title,
      input.documentType,
      input.latexContent,
      input.prompt,
      metadataJson,
    ]);

    const document = mapDocumentRow(result.rows[0]);

    await client.query('COMMIT');

    // Index document asynchronously (don't block response)
    // Silently handle errors - embedding service may not be running
    indexDocument(document.id, input.latexContent).catch((error) => {
      console.warn('⚠️  Background indexing failed:', error.message);
      // Don't throw - document was created successfully
    });

    return document;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Get document by ID
 */
export async function getDocument(documentId: string): Promise<Document | null> {
  const client = await pool.connect();

  try {
    const result = await client.query('SELECT * FROM documents WHERE id = $1', [
      documentId,
    ]);

    return result.rows.length > 0 ? mapDocumentRow(result.rows[0]) : null;
  } finally {
    client.release();
  }
}

/**
 * Get documents by user ID
 */
export async function getUserDocuments(userId: number): Promise<Document[]> {
  const client = await pool.connect();

  try {
    const result = await client.query(
      'SELECT * FROM documents WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );

    return result.rows.map(mapDocumentRow);
  } finally {
    client.release();
  }
}

/**
 * Update document content and re-index
 */
export async function updateDocument(
  documentId: string,
  latexContent: string
): Promise<boolean> {
  const client = await pool.connect();

  try {
    // Try using the database function first, fall back to direct SQL if it doesn't exist
    try {
      const result = await client.query(
        'SELECT update_document_content($1::uuid, $2::text) as success',
        [documentId, latexContent]
      );
      const success = result.rows[0]?.success;

      if (success) {
        // Re-index asynchronously
        indexDocument(documentId, latexContent).catch(() => {
          // Silently handle re-indexing errors
        });
      }

      return success;
    } catch (fnError: any) {
      // If function doesn't exist, use direct SQL
      if (fnError.code === '42883') {
        await client.query('BEGIN');

        // Update document
        const updateResult = await client.query(
          `UPDATE documents 
           SET latex_content = $1, updated_at = CURRENT_TIMESTAMP
           WHERE id = $2::uuid`,
          [latexContent, documentId]
        );

        // Delete old chunks
        await client.query(
          'DELETE FROM latex_chunks WHERE document_id = $1::uuid',
          [documentId]
        );

        await client.query('COMMIT');

        const success = (updateResult.rowCount ?? 0) > 0;

        if (success) {
          // Re-index asynchronously
          indexDocument(documentId, latexContent).catch(() => {
            // Silently handle re-indexing errors
          });
        }

        return success;
      }
      throw fnError;
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Delete document and all chunks
 */
export async function deleteDocument(documentId: string): Promise<boolean> {
  const client = await pool.connect();

  try {
    const result = await client.query('DELETE FROM documents WHERE id = $1', [
      documentId,
    ]);

    return (result.rowCount ?? 0) > 0;
  } finally {
    client.release();
  }
}
