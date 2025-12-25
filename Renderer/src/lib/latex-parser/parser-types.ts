// LaTeX Parser Types

export interface LaTeXChunk {
  index: number;
  sectionPath: string;        // e.g., "Introduction > Background"
  sectionName: string;        // e.g., "Background"
  nodeType: LaTeXNodeType;    // Type of content
  content: string;            // The actual LaTeX content
  startLine: number;          // Starting line number (1-indexed)
  endLine: number;            // Ending line number
  startOffset: number;        // Character offset from start
  endOffset: number;          // Character offset end
}

export type LaTeXNodeType = 
  | 'preamble'
  | 'title'
  | 'abstract'
  | 'section'
  | 'subsection'
  | 'subsubsection'
  | 'paragraph'
  | 'equation'
  | 'figure'
  | 'table'
  | 'itemize'
  | 'enumerate'
  | 'verbatim'
  | 'code'
  | 'bibliography'
  | 'appendix'
  | 'other';

export interface ParserState {
  currentSection: string[];
  lineNumber: number;
  charOffset: number;
  chunks: LaTeXChunk[];
  chunkIndex: number;
}

export interface SectionInfo {
  type: string;
  name: string;
  startOffset: number;
  endOffset: number;
}

export interface DocumentStructure {
  title: string | null;
  sections: string[];
  hasAbstract: boolean;
  hasBibliography: boolean;
  chunkCount: number;
}
