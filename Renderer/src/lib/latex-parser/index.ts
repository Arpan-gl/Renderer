// LaTeX Parser Module - Barrel Exports
// Parses LaTeX documents into structural chunks for RAG with location tracking

// Types
export type {
  LaTeXChunk,
  LaTeXNodeType,
  ParserState,
  SectionInfo,
  DocumentStructure,
} from './parser-types';

// Patterns (for advanced usage)
export { PATTERNS, SECTION_PATTERNS } from './parser-patterns';

// Parser helpers
export {
  findAllSections,
  updateSectionPath,
  addChunk,
  extractEnvironments,
  removeEnvironments,
} from './parser-helpers';

// Core parser
export { parseLatex } from './parser-core';

// Chunk operations
export {
  getDocumentStructure,
  findChunkAtOffset,
  applyChunkEdit,
  prepareChunksForEmbedding,
} from './chunk-operations';
