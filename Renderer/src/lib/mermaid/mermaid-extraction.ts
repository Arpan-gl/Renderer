/**
 * Mermaid Diagram Extraction
 */
import { MermaidDiagram } from './mermaid-types';

/**
 * Extract all Mermaid diagrams from LaTeX content
 * Supports multiple formats:
 * - % MERMAID_DIAGRAM_START ... % MERMAID_DIAGRAM_END with ```mermaid blocks
 * - [mermaid] ... [/mermaid] blocks
 * - Raw ```mermaid ... ``` blocks
 */
export function extractMermaidDiagrams(latexContent: string): MermaidDiagram[] {
  const diagrams: MermaidDiagram[] = [];
  let index = 0;

  // Pattern 1: Figure environment with MERMAID_DIAGRAM markers and triple backticks
  const figurePattern1 =
    /\\begin\{figure\}[\s\S]*?% MERMAID_DIAGRAM_START\s*```mermaid\s*([\s\S]*?)```\s*% MERMAID_DIAGRAM_END[\s\S]*?\\caption\{([^}]*)\}[\s\S]*?\\label\{([^}]*)\}[\s\S]*?\\end\{figure\}/g;

  let match: RegExpExecArray | null;

  while ((match = figurePattern1.exec(latexContent)) !== null) {
    diagrams.push({
      fullMatch: match[0],
      mermaidCode: match[1].trim(),
      caption: match[2],
      label: match[3],
      index: index++,
    });
  }

  // Pattern 2: Figure environment with [mermaid] tags
  const figurePattern2 =
    /\\begin\{figure\}[\s\S]*?% MERMAID_DIAGRAM_START\s*\[mermaid\]\s*([\s\S]*?)\[\/mermaid\]\s*% MERMAID_DIAGRAM_END[\s\S]*?\\caption\{([^}]*)\}[\s\S]*?\\label\{([^}]*)\}[\s\S]*?\\end\{figure\}/g;

  while ((match = figurePattern2.exec(latexContent)) !== null) {
    const alreadyCaptured = diagrams.some((d) => d.fullMatch === match![0]);
    if (!alreadyCaptured) {
      diagrams.push({
        fullMatch: match[0],
        mermaidCode: match[1].trim(),
        caption: match[2],
        label: match[3],
        index: index++,
      });
    }
  }

  // Pattern 3: Standalone MERMAID_DIAGRAM markers with triple backticks
  const standalonePattern1 =
    /% MERMAID_DIAGRAM_START\s*```mermaid\s*([\s\S]*?)```\s*% MERMAID_DIAGRAM_END/g;

  while ((match = standalonePattern1.exec(latexContent)) !== null) {
    const alreadyCaptured = diagrams.some((d) =>
      d.fullMatch.includes(match![0])
    );
    if (!alreadyCaptured) {
      diagrams.push({
        fullMatch: match[0],
        mermaidCode: match[1].trim(),
        index: index++,
      });
    }
  }

  // Pattern 4: Standalone [mermaid] tags
  const standalonePattern2 =
    /% MERMAID_DIAGRAM_START\s*\[mermaid\]\s*([\s\S]*?)\[\/mermaid\]\s*% MERMAID_DIAGRAM_END/g;

  while ((match = standalonePattern2.exec(latexContent)) !== null) {
    const alreadyCaptured = diagrams.some((d) =>
      d.fullMatch.includes(match![0])
    );
    if (!alreadyCaptured) {
      diagrams.push({
        fullMatch: match[0],
        mermaidCode: match[1].trim(),
        index: index++,
      });
    }
  }

  // Pattern 5: Raw ```mermaid blocks (without markers)
  const rawPattern = /```mermaid\s*([\s\S]*?)```/g;

  while ((match = rawPattern.exec(latexContent)) !== null) {
    const alreadyCaptured = diagrams.some(
      (d) =>
        d.fullMatch.includes(match![0]) || d.mermaidCode === match![1].trim()
    );
    if (!alreadyCaptured) {
      diagrams.push({
        fullMatch: match[0],
        mermaidCode: match[1].trim(),
        index: index++,
      });
    }
  }

  // Pattern 6: Raw [mermaid] blocks (without markers)
  const rawPattern2 = /\[mermaid\]\s*([\s\S]*?)\[\/mermaid\]/g;

  while ((match = rawPattern2.exec(latexContent)) !== null) {
    const alreadyCaptured = diagrams.some(
      (d) =>
        d.fullMatch.includes(match![0]) || d.mermaidCode === match![1].trim()
    );
    if (!alreadyCaptured) {
      diagrams.push({
        fullMatch: match[0],
        mermaidCode: match[1].trim(),
        index: index++,
      });
    }
  }

  return diagrams;
}

/**
 * Check if LaTeX content contains Mermaid diagrams
 */
export function hasMermaidDiagrams(latexContent: string): boolean {
  return (
    latexContent.includes('MERMAID_DIAGRAM_START') ||
    latexContent.includes('```mermaid') ||
    latexContent.includes('[mermaid]') ||
    /\bgraph\s+(TD|TB|LR|RL|BT)\b/.test(latexContent) ||
    /\bflowchart\s+(TD|TB|LR|RL|BT)\b/.test(latexContent) ||
    latexContent.includes('sequenceDiagram') ||
    latexContent.includes('classDiagram') ||
    latexContent.includes('erDiagram')
  );
}

/**
 * Validate Mermaid syntax (basic validation)
 */
export function validateMermaidSyntax(code: string): {
  valid: boolean;
  error?: string;
} {
  const trimmed = code.trim();

  // Check for valid diagram type declaration
  const validStarters = [
    'graph',
    'flowchart',
    'sequenceDiagram',
    'classDiagram',
    'stateDiagram',
    'stateDiagram-v2',
    'erDiagram',
    'gantt',
    'pie',
    'gitGraph',
    'journey',
    'quadrantChart',
    'requirementDiagram',
    'mindmap',
    'timeline',
    'sankey',
    'xychart',
  ];

  const firstWord = trimmed.split(/\s+/)[0];

  if (
    !validStarters.some((starter) =>
      firstWord.toLowerCase().startsWith(starter.toLowerCase())
    )
  ) {
    return {
      valid: false,
      error: `Invalid diagram type. Must start with one of: ${validStarters.join(', ')}`,
    };
  }

  return { valid: true };
}
