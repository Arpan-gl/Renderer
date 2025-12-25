// LaTeX Parser Helper Functions

import type { LaTeXChunk, LaTeXNodeType, ParserState, SectionInfo } from './parser-types';
import { SECTION_PATTERNS } from './parser-patterns';

/**
 * Find all section headers in the document
 */
export function findAllSections(body: string, baseOffset: number): SectionInfo[] {
  const sections: SectionInfo[] = [];

  for (const { pattern, type } of SECTION_PATTERNS) {
    let match;
    while ((match = pattern.exec(body)) !== null) {
      sections.push({
        type,
        name: match[1],
        startOffset: baseOffset + match.index,
        endOffset: baseOffset + match.index + match[0].length,
      });
    }
  }

  // Sort by position
  sections.sort((a, b) => a.startOffset - b.startOffset);

  return sections;
}

/**
 * Update the current section path based on section type
 */
export function updateSectionPath(state: ParserState, type: string, name: string): void {
  switch (type) {
    case 'section':
      state.currentSection = [name];
      break;
    case 'subsection':
      if (state.currentSection.length >= 1) {
        state.currentSection = [state.currentSection[0], name];
      } else {
        state.currentSection = [name];
      }
      break;
    case 'subsubsection':
      if (state.currentSection.length >= 2) {
        state.currentSection = [state.currentSection[0], state.currentSection[1], name];
      } else if (state.currentSection.length >= 1) {
        state.currentSection = [state.currentSection[0], name];
      } else {
        state.currentSection = [name];
      }
      break;
  }
}

/**
 * Add a chunk to the state
 */
export function addChunk(
  state: ParserState,
  chunk: Omit<LaTeXChunk, 'index' | 'startLine' | 'endLine'>,
  fullLatex: string
): void {
  // Calculate line numbers
  const beforeContent = fullLatex.substring(0, chunk.startOffset);
  const startLine = (beforeContent.match(/\n/g) || []).length + 1;
  
  const contentUpToEnd = fullLatex.substring(0, chunk.endOffset);
  const endLine = (contentUpToEnd.match(/\n/g) || []).length + 1;

  state.chunks.push({
    ...chunk,
    index: state.chunkIndex++,
    startLine,
    endLine,
  });
}

/**
 * Extract special environments (equations, figures, tables, etc.)
 */
export function extractEnvironments(
  state: ParserState,
  content: string,
  baseOffset: number,
  fullLatex: string
): void {
  const environments: Array<{
    pattern: RegExp;
    type: LaTeXNodeType;
  }> = [
    { pattern: /\\begin\{(equation\*?|align\*?|gather\*?)\}[\s\S]*?\\end\{\1\}/g, type: 'equation' },
    { pattern: /\\begin\{figure\}(\[.*?\])?[\s\S]*?\\end\{figure\}/g, type: 'figure' },
    { pattern: /\\begin\{table\}(\[.*?\])?[\s\S]*?\\end\{table\}/g, type: 'table' },
  ];

  for (const { pattern, type } of environments) {
    let match;
    while ((match = pattern.exec(content)) !== null) {
      const envContent = match[0];
      const startOffset = baseOffset + match.index;
      
      addChunk(state, {
        sectionPath: state.currentSection.join(' > ') || 'Document',
        sectionName: type.charAt(0).toUpperCase() + type.slice(1),
        nodeType: type,
        content: envContent,
        startOffset,
        endOffset: startOffset + envContent.length,
      }, fullLatex);
    }
  }
}

/**
 * Remove environment content for clean text extraction
 */
export function removeEnvironments(content: string): string {
  let cleaned = content;
  
  // Remove equations
  cleaned = cleaned.replace(/\\begin\{(equation\*?|align\*?|gather\*?)\}[\s\S]*?\\end\{\1\}/g, '');
  
  // Remove figures
  cleaned = cleaned.replace(/\\begin\{figure\}[\s\S]*?\\end\{figure\}/g, '');
  
  // Remove tables
  cleaned = cleaned.replace(/\\begin\{table\}[\s\S]*?\\end\{table\}/g, '');
  
  return cleaned;
}
