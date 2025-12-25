/**
 * Mermaid Diagram Processing
 */
import { MERMAID_INK_URL, ProcessedLatex } from './mermaid-types';
import { extractMermaidDiagrams } from './mermaid-extraction';
import { mermaidToTikz, sequenceDiagramToTikz } from './mermaid-tikz-conversion';

/**
 * Generate Mermaid diagram URL (base64 encoded for mermaid.ink)
 */
export function getMermaidImageUrl(
  mermaidCode: string,
  format: 'svg' | 'png' = 'svg'
): string {
  // Encode the Mermaid code as base64
  const encoded = Buffer.from(mermaidCode, 'utf-8').toString('base64');
  // URL-safe base64
  const urlSafeEncoded = encoded
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return `${MERMAID_INK_URL}/${format}/${urlSafeEncoded}`;
}

/**
 * Fetch rendered Mermaid diagram as buffer
 */
export async function renderMermaidDiagram(
  mermaidCode: string,
  format: 'svg' | 'png' = 'png'
): Promise<Buffer> {
  const url = getMermaidImageUrl(mermaidCode, format);

  const response = await fetch(url, {
    headers: {
      Accept: format === 'svg' ? 'image/svg+xml' : 'image/png',
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to render Mermaid diagram: ${response.status} ${response.statusText}`
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generate a preview URL for a Mermaid diagram (for frontend rendering)
 */
export function getMermaidPreviewUrl(mermaidCode: string): string {
  return getMermaidImageUrl(mermaidCode, 'svg');
}

/**
 * Process all Mermaid diagrams in LaTeX content
 */
export async function processMermaidDiagrams(
  latexContent: string
): Promise<ProcessedLatex> {
  const diagrams = extractMermaidDiagrams(latexContent);
  const images = new Map<string, { buffer: Buffer; format: string }>();

  let processedLatex = latexContent;

  console.log(`Found ${diagrams.length} Mermaid diagrams to process`);

  // Add TikZ package if we have diagrams
  if (diagrams.length > 0 && !processedLatex.includes('\\usepackage{tikz}')) {
    processedLatex = processedLatex.replace(
      /(\\documentclass[^}]*\})/,
      '$1\n\\usepackage{tikz}\n\\usetikzlibrary{shapes.geometric, arrows, positioning}'
    );
  }

  for (const diagram of diagrams) {
    try {
      console.log(
        `Processing diagram ${diagram.index}: ${diagram.mermaidCode.substring(0, 50)}...`
      );

      let replacement: string;

      // Determine diagram type and convert to TikZ
      const mermaidCode = diagram.mermaidCode.trim();

      if (mermaidCode.match(/^(graph|flowchart)\s/i)) {
        // Flowchart - convert to TikZ
        const tikzCode = mermaidToTikz(mermaidCode);

        if (diagram.caption && diagram.label) {
          replacement = `\\begin{figure}[h]
\\centering
${tikzCode}
\\caption{${diagram.caption}}
\\label{${diagram.label}}
\\end{figure}`;
        } else {
          replacement = `\\begin{center}
${tikzCode}
\\end{center}`;
        }
      } else if (mermaidCode.match(/^sequenceDiagram/i)) {
        // Sequence diagram - convert to TikZ
        const tikzCode = sequenceDiagramToTikz(mermaidCode);

        if (diagram.caption && diagram.label) {
          replacement = `\\begin{figure}[h]
\\centering
${tikzCode}
\\caption{${diagram.caption}}
\\label{${diagram.label}}
\\end{figure}`;
        } else {
          replacement = `\\begin{center}
${tikzCode}
\\end{center}`;
        }
      } else {
        // Other diagram types - create a placeholder with description
        const diagramType = mermaidCode.split('\n')[0].trim();
        replacement = `\\begin{center}
\\fbox{\\parbox{0.8\\textwidth}{
\\centering\\textbf{${diagramType.replace(/[_#$%&{}]/g, '\\$&')}}\\\\[0.5em]
\\small\\textit{(Diagram visualization - see source for Mermaid code)}
}}
\\end{center}`;
      }

      processedLatex = processedLatex.replace(diagram.fullMatch, replacement);
      console.log(`Converted diagram ${diagram.index} to TikZ`);
    } catch (error) {
      console.error(
        `Failed to process Mermaid diagram ${diagram.index}:`,
        error
      );
      // Replace with error message
      const errorReplacement = `\\begin{center}
\\fbox{\\parbox{0.8\\textwidth}{\\centering [Diagram rendering failed]\\\\\\small ${error instanceof Error ? error.message.replace(/[_#$%&{}]/g, '\\$&') : 'Unknown error'}}}
\\end{center}`;
      processedLatex = processedLatex.replace(
        diagram.fullMatch,
        errorReplacement
      );
    }
  }

  return { latex: processedLatex, images };
}
