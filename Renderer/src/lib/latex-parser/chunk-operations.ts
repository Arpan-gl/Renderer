// LaTeX Chunk Operations

import type { LaTeXChunk, DocumentStructure } from './parser-types';
import { parseLatex } from './parser-core';

/**
 * Get a summary of the document structure
 */
export function getDocumentStructure(latex: string): DocumentStructure {
  const chunks = parseLatex(latex);
  
  const titleChunk = chunks.find(c => c.nodeType === 'title');
  const sections = chunks
    .filter(c => c.nodeType === 'section')
    .map(c => c.sectionName);
  
  return {
    title: titleChunk?.sectionName || null,
    sections,
    hasAbstract: chunks.some(c => c.nodeType === 'abstract'),
    hasBibliography: chunks.some(c => c.nodeType === 'bibliography'),
    chunkCount: chunks.length,
  };
}

/**
 * Find a chunk by offset position (for editing)
 */
export function findChunkAtOffset(
  chunks: LaTeXChunk[],
  offset: number
): LaTeXChunk | undefined {
  return chunks.find(
    chunk => offset >= chunk.startOffset && offset < chunk.endOffset
  );
}

/**
 * Apply an edit to the document
 */
export function applyChunkEdit(
  latex: string,
  chunk: LaTeXChunk,
  newContent: string
): string {
  return (
    latex.substring(0, chunk.startOffset) +
    newContent +
    latex.substring(chunk.endOffset)
  );
}

/**
 * Prepare chunks for embedding (clean and format)
 */
export function prepareChunksForEmbedding(chunks: LaTeXChunk[]): string[] {
  return chunks.map(chunk => {
    // Create a context-rich representation for embedding
    let text = '';
    
    if (chunk.sectionPath) {
      text += `Section: ${chunk.sectionPath}\n`;
    }
    
    text += `Type: ${chunk.nodeType}\n\n`;
    
    // Clean LaTeX for better embedding
    let content = chunk.content;
    
    // Remove common LaTeX commands but keep text
    content = content.replace(/\\textbf\{([^}]+)\}/g, '$1');
    content = content.replace(/\\textit\{([^}]+)\}/g, '$1');
    content = content.replace(/\\emph\{([^}]+)\}/g, '$1');
    content = content.replace(/\\cite\{[^}]+\}/g, '[citation]');
    content = content.replace(/\\ref\{[^}]+\}/g, '[reference]');
    content = content.replace(/\\label\{[^}]+\}/g, '');
    
    // Remove comments
    content = content.replace(/%.*$/gm, '');
    
    // Clean up whitespace
    content = content.replace(/\s+/g, ' ').trim();
    
    text += content;
    
    return text;
  });
}
