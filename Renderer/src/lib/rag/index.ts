/**
 * RAG Module - Barrel Export
 *
 * Handles document ingestion, embedding storage, and semantic search.
 */

// Types and Utilities
export {
  pool,
  type Document,
  type ChunkSearchResult,
  type CreateDocumentInput,
  mapDocumentRow,
  buildContextFromChunks,
} from './rag-types';

// Document Operations
export {
  createDocument,
  getDocument,
  getUserDocuments,
  updateDocument,
  deleteDocument,
} from './rag-documents';

// Indexing Operations
export { indexDocument } from './rag-indexing';

// Search Operations
export {
  searchChunks,
  searchUserDocuments,
  getDocumentChunks,
  getChunk,
} from './rag-search';
