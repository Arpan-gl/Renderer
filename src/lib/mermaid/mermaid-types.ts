/**
 * Mermaid Types and Constants
 */

// Mermaid.ink API for server-side rendering
export const MERMAID_INK_URL = 'https://mermaid.ink';

/**
 * Extract Mermaid diagrams from LaTeX content
 */
export interface MermaidDiagram {
  fullMatch: string;
  mermaidCode: string;
  caption?: string;
  label?: string;
  index: number;
}

/**
 * Process LaTeX content to replace Mermaid diagrams with includegraphics
 * Returns the processed LaTeX and a map of image data
 */
export interface ProcessedLatex {
  latex: string;
  images: Map<string, { buffer: Buffer; format: string }>;
}
