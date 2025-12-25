// LaTeX Parser Core Functions

import type { LaTeXChunk, ParserState } from './parser-types';
import { PATTERNS } from './parser-patterns';
import { 
  findAllSections, 
  updateSectionPath, 
  addChunk, 
  extractEnvironments, 
  removeEnvironments 
} from './parser-helpers';

/**
 * Parse the document body into sections and content
 */
function parseDocumentBody(
  state: ParserState,
  body: string,
  offset: number,
  fullLatex: string
): void {
  // Extract title if present
  const titleMatch = body.match(PATTERNS.title);
  if (titleMatch) {
    addChunk(state, {
      sectionPath: 'Title',
      sectionName: titleMatch[1],
      nodeType: 'title',
      content: titleMatch[0],
      startOffset: offset + titleMatch.index!,
      endOffset: offset + titleMatch.index! + titleMatch[0].length,
    }, fullLatex);
  }

  // Extract abstract
  const abstractMatch = body.match(PATTERNS.abstract);
  if (abstractMatch) {
    addChunk(state, {
      sectionPath: 'Abstract',
      sectionName: 'Abstract',
      nodeType: 'abstract',
      content: abstractMatch[0],
      startOffset: offset + abstractMatch.index!,
      endOffset: offset + abstractMatch.index! + abstractMatch[0].length,
    }, fullLatex);
  }

  // Find all sections and their positions
  const sections = findAllSections(body, offset);
  
  // Process sections
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const nextSection = sections[i + 1];
    
    // Update section path
    updateSectionPath(state, section.type, section.name);
    
    // Calculate content boundaries
    const contentEnd = nextSection ? nextSection.startOffset : offset + body.length;
    
    // Get content between this section header and the next
    const sectionContent = fullLatex.substring(section.startOffset, contentEnd);
    
    if (sectionContent.trim().length > 0) {
      addChunk(state, {
        sectionPath: state.currentSection.join(' > '),
        sectionName: section.name,
        nodeType: section.type as any,
        content: sectionContent,
        startOffset: section.startOffset,
        endOffset: contentEnd,
      }, fullLatex);
    }

    // Extract special environments within this section
    extractEnvironments(state, sectionContent, section.startOffset, fullLatex);
  }

  // If no sections found, treat the whole body as one chunk
  if (sections.length === 0 && body.trim().length > 0) {
    // Still extract environments
    extractEnvironments(state, body, offset, fullLatex);
    
    // Add remaining content as paragraph if substantial
    const cleanBody = removeEnvironments(body);
    if (cleanBody.trim().length > 100) {
      addChunk(state, {
        sectionPath: 'Body',
        sectionName: 'Content',
        nodeType: 'paragraph',
        content: body.trim(),
        startOffset: offset,
        endOffset: offset + body.length,
      }, fullLatex);
    }
  }
}

/**
 * Parse a LaTeX document into structural chunks for RAG
 */
export function parseLatex(latex: string): LaTeXChunk[] {
  const state: ParserState = {
    currentSection: [],
    lineNumber: 1,
    charOffset: 0,
    chunks: [],
    chunkIndex: 0,
  };

  // First pass: identify document boundaries
  let preambleEnd = 0;
  let documentEnd = latex.length;
  
  const beginDocMatch = latex.match(PATTERNS.beginDocument);
  if (beginDocMatch) {
    preambleEnd = beginDocMatch.index! + beginDocMatch[0].length;
  }
  
  const endDocMatch = latex.match(PATTERNS.endDocument);
  if (endDocMatch) {
    documentEnd = endDocMatch.index!;
  }

  // Extract preamble
  if (preambleEnd > 0) {
    const preamble = latex.substring(0, preambleEnd);
    if (preamble.trim().length > 0) {
      addChunk(state, {
        sectionPath: 'Preamble',
        sectionName: 'Preamble',
        nodeType: 'preamble',
        content: preamble.trim(),
        startOffset: 0,
        endOffset: preambleEnd,
      }, latex);
    }
  }

  // Parse document body
  const bodyContent = latex.substring(preambleEnd, documentEnd);
  parseDocumentBody(state, bodyContent, preambleEnd, latex);

  return state.chunks;
}
