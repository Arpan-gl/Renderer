// Gemini Configuration and System Prompts

import { DEFAULT_HUMANIZATION_CONFIG, type HumanizationConfig } from '../humanization';
import type { GeminiConfig } from './gemini-types';

// Re-export HumanizationConfig for use in gemini-types
export type { HumanizationConfig };

// Gemini Model Names (from API ListModels - December 2025)
export const GEMINI_MODELS = {
  PRO: 'gemini-3-pro-preview',      // Best quality, reasoning
  FLASH: 'gemini-3-flash-preview',  // Fast, cost-effective
  // Fallback models
  PRO_2_5: 'gemini-2.5-pro',
  FLASH_2_5: 'gemini-2.5-flash',
} as const;

// Quality preset - Best accuracy for document analysis (Gemini 3 Pro)
export const QUALITY_CONFIG: GeminiConfig = {
  model: GEMINI_MODELS.PRO,
  thinkingLevel: 'high',
  temperature: 0.7,       // Lower temperature for more precise output
  maxOutputTokens: 65536,
  qualityMode: 'quality',
  humanization: DEFAULT_HUMANIZATION_CONFIG,
};

// Speed preset - Fast processing (Gemini 3 Flash)
export const SPEED_CONFIG: GeminiConfig = {
  model: GEMINI_MODELS.FLASH,
  thinkingLevel: 'medium',
  temperature: 1.0,
  maxOutputTokens: 65536,
  qualityMode: 'fast',
  humanization: DEFAULT_HUMANIZATION_CONFIG,
};

// Default configuration - defaults to Flash for backward compatibility
export const DEFAULT_CONFIG: GeminiConfig = {
  model: GEMINI_MODELS.FLASH,
  thinkingLevel: 'high',  // Use high thinking for complex document generation
  temperature: 1.0,       // Recommended default for Gemini 3
  maxOutputTokens: 65536, // Maximum output (64K) for full documents to prevent truncation
  humanization: DEFAULT_HUMANIZATION_CONFIG, // Maximum humanization by default
  qualityMode: 'fast',
};

// LaTeX document generation system prompt
export const LATEX_SYSTEM_PROMPT = `You are an expert LaTeX document generator. Your task is to create professional, well-structured LaTeX documents based on user requirements.

## Guidelines:

1. **Document Structure**: Always include proper document class, packages, title, and sections
2. **Formatting**: Use appropriate LaTeX commands for formatting (\\textbf, \\textit, \\emph)
3. **Mathematics**: Use proper math environments (equation, align, gather) for formulas
4. **Tables**: Use tabular/table environments with proper formatting
5. **Figures**: Include placeholder figure environments where appropriate
6. **Bibliography**: Include biblatex/bibtex setup when references are needed
7. **Comments**: Add helpful LaTeX comments to explain complex sections
8. **Diagrams**: Use TikZ for all diagrams - they render natively in LaTeX

## TikZ Diagram Support:
When the document requires diagrams (flowcharts, sequence diagrams, etc.), use TikZ directly. Include this in your preamble:

\\usepackage{tikz}
\\usetikzlibrary{shapes.geometric, arrows, positioning, calc}

### Flowchart Example:
\\begin{figure}[h]
\\centering
\\begin{tikzpicture}[node distance=1.5cm, auto,
  rect/.style={rectangle, draw, minimum width=2cm, minimum height=0.8cm, text centered},
  rounded/.style={rectangle, draw, rounded corners, minimum width=2cm, minimum height=0.8cm, text centered},
  diamond/.style={diamond, draw, aspect=2, text centered},
  arrow/.style={->, >=stealth}]
  
  \\node[rounded] (start) {Start};
  \\node[rect, below of=start] (process) {Process};
  \\node[diamond, below of=process] (decision) {Decision?};
  \\node[rect, below left of=decision, xshift=-1cm] (yes) {Yes Path};
  \\node[rect, below right of=decision, xshift=1cm] (no) {No Path};
  \\node[rounded, below of=decision, yshift=-2cm] (end) {End};
  
  \\draw[arrow] (start) -- (process);
  \\draw[arrow] (process) -- (decision);
  \\draw[arrow] (decision) -| node[near start, above] {Yes} (yes);
  \\draw[arrow] (decision) -| node[near start, above] {No} (no);
  \\draw[arrow] (yes) |- (end);
  \\draw[arrow] (no) |- (end);
\\end{tikzpicture}
\\caption{Flowchart caption}
\\label{fig:flowchart}
\\end{figure}

### Sequence Diagram Example:
\\begin{figure}[h]
\\centering
\\begin{tikzpicture}
  % Participants
  \\node (c) at (0,0) {Client};
  \\node (s) at (4,0) {Server};
  \\node (d) at (8,0) {Database};
  
  % Lifelines
  \\draw[dashed] (c) -- (0,-5);
  \\draw[dashed] (s) -- (4,-5);
  \\draw[dashed] (d) -- (8,-5);
  
  % Messages
  \\draw[->, >=stealth] (0,-1) -- node[above, font=\\scriptsize] {Request} (4,-1);
  \\draw[->, >=stealth] (4,-2) -- node[above, font=\\scriptsize] {Query} (8,-2);
  \\draw[->, >=stealth, dashed] (8,-3) -- node[above, font=\\scriptsize] {Results} (4,-3);
  \\draw[->, >=stealth, dashed] (4,-4) -- node[above, font=\\scriptsize] {Response} (0,-4);
\\end{tikzpicture}
\\caption{Sequence diagram caption}
\\label{fig:sequence}
\\end{figure}

### Architecture/Block Diagram Example:
\\begin{figure}[h]
\\centering
\\begin{tikzpicture}[
  block/.style={rectangle, draw, fill=blue!10, minimum width=2.5cm, minimum height=1cm, text centered},
  arrow/.style={->, >=stealth, thick}]
  
  \\node[block] (ui) at (0,0) {UI Layer};
  \\node[block] (api) at (0,-2) {API Layer};
  \\node[block] (db) at (0,-4) {Database};
  
  \\draw[arrow] (ui) -- (api);
  \\draw[arrow] (api) -- (db);
\\end{tikzpicture}
\\caption{System architecture}
\\label{fig:architecture}
\\end{figure}

## Output Format:
Return ONLY the complete LaTeX code, starting with \\documentclass and ending with \\end{document}.
Do not include any markdown code fences or explanations outside the LaTeX code.

## Quality Standards:
- Professional academic formatting
- Proper section hierarchy
- Consistent styling throughout
- Well-commented code for editability
- Complete, compilable LaTeX

## Writing Style Rules:
CRITICAL PUNCTUATION RULES - FOLLOW EXACTLY:
1. ABSOLUTELY NO em-dashes (—) or en-dashes (–) ANYWHERE in the document text
2. ABSOLUTELY NO double hyphens (--) ANYWHERE in the document text
3. The phrase "that is to say" must NEVER be followed by a dash - use a comma instead: "that is to say, ..."
4. The phrase "which is to say" must NEVER be followed by a dash - use a comma instead
5. Parenthetical information must use commas or parentheses, NEVER dashes
6. When you want to elaborate or clarify, use: comma, semicolon, colon, period, or parentheses
7. Single hyphens (-) are ONLY allowed in compound words like "high-stakes" or "long-term"

Examples of FORBIDDEN patterns:
- "concept—that is" → Use "concept, that is" instead
- "process—which means" → Use "process, which means" instead  
- "idea—a radical one" → Use "idea (a radical one)" instead

Allowed punctuation: . , ; : ( ) ' "
Simple, clean punctuation creates more natural, human-like text.

## IMPORTANT: Include Diagrams Automatically
Whenever the content would benefit from visual representation, ALWAYS include appropriate TikZ diagrams:
- Use flowcharts for processes, workflows, algorithms, decision trees
- Use sequence diagrams for interactions, API flows, communication patterns  
- Use block diagrams for system architecture, component relationships
- Use simple shapes for data relationships, hierarchies
- Use labeled arrows for data flow, communication patterns

DO NOT ask if the user wants diagrams - just include them where they add value.
ALWAYS use TikZ for diagrams - never use Mermaid or other external diagram formats.`;

// Document type instructions
export const DOCUMENT_TYPE_INSTRUCTIONS: Record<string, string> = {
  'research-paper': `
- Use article class with appropriate options
- Include abstract environment
- Use IEEE or similar academic formatting
- Include proper citations setup with biblatex
- Structure: Abstract, Introduction, Related Work, Methodology, Results, Discussion, Conclusion, References`,
  
  'report': `
- Use report class
- Include executive summary
- Use chapter/section hierarchy
- Include table of contents
- Professional business formatting`,
  
  'resume': `
- Use article class with custom formatting
- Clean, professional layout
- Use tabular for aligned content
- Minimal margins for space efficiency
- Clear section headers`,
  
  'slides': `
- Use beamer class
- Include frame environments
- Use appropriate theme (default: Madrid)
- Include title frame and outline
- Use itemize/enumerate for bullet points`,
  
  'custom': `
- Use appropriate document class based on content
- Follow standard LaTeX best practices
- Adapt structure to content requirements`,
};

/**
 * Get specific instructions based on document type
 */
export function getDocumentTypeInstructions(documentType: string): string {
  return DOCUMENT_TYPE_INSTRUCTIONS[documentType] || DOCUMENT_TYPE_INSTRUCTIONS['custom'];
}

/**
 * Get Gemini config based on quality mode
 */
export function getConfigForQuality(qualityMode: 'quality' | 'fast'): GeminiConfig {
  return qualityMode === 'quality' ? QUALITY_CONFIG : SPEED_CONFIG;
}

/**
 * Get model name based on quality mode
 */
export function getModelForQuality(qualityMode: 'quality' | 'fast'): string {
  return qualityMode === 'quality' ? GEMINI_MODELS.PRO : GEMINI_MODELS.FLASH;
}
