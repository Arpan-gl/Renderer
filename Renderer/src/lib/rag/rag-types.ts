/**
 * RAG Types and Shared Utilities
 */
import { ragPool } from '../rag-database';

// Use the dedicated RAG database pool
export const pool = ragPool;

// Document Types
export interface Document {
  id: string;
  userId: string;
  title: string;
  documentType: string;
  latexContent: string;
  prompt: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChunkSearchResult {
  chunkId: string;
  content: string;
  sectionPath: string;
  nodeType: string;
  startOffset: number;
  endOffset: number;
  startLine: number;
  endLine: number;
  similarity: number;
}

export interface CreateDocumentInput {
  userId: number;
  title: string;
  documentType: string;
  latexContent: string;
  prompt: string;
  metadata?: Record<string, any>;
}

/**
 * Map database row to Document interface
 */
export function mapDocumentRow(row: any): Document {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    documentType: row.document_type,
    latexContent: row.latex_content,
    prompt: row.prompt,
    metadata: row.metadata 
      ? typeof row.metadata === 'string' 
        ? JSON.parse(row.metadata) 
        : row.metadata
      : undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * Build context from search results for chat
 */
export function buildContextFromChunks(chunks: ChunkSearchResult[]): string {
  if (chunks.length === 0) {
    return 'No relevant context found.';
  }

  return chunks
    .map((chunk, i) => {
      return `[Context ${i + 1}] Section: ${chunk.sectionPath || 'Document'}
Type: ${chunk.nodeType}
Content:
${chunk.content.substring(0, 1500)}${chunk.content.length > 1500 ? '...' : ''}
---`;
    })
    .join('\n\n');
}
