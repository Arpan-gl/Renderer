/**
 * Mermaid Diagram Processor Module - Barrel Export
 *
 * Converts Mermaid diagram code blocks to rendered images for LaTeX documents
 */

// Types
export { type MermaidDiagram, type ProcessedLatex } from './mermaid-types';

// Extraction
export {
  extractMermaidDiagrams,
  hasMermaidDiagrams,
  validateMermaidSyntax,
} from './mermaid-extraction';

// TikZ Conversion
export { mermaidToTikz, sequenceDiagramToTikz } from './mermaid-tikz-conversion';

// Processing
export {
  getMermaidImageUrl,
  renderMermaidDiagram,
  getMermaidPreviewUrl,
  processMermaidDiagrams,
} from './mermaid-processing';
