// LaTeX Parser Patterns and Constants

// Regex patterns for LaTeX structures
export const PATTERNS = {
  // Document structure
  documentClass: /\\documentclass(\[.*?\])?\{.*?\}/,
  beginDocument: /\\begin\{document\}/,
  endDocument: /\\end\{document\}/,
  
  // Sections
  section: /\\section\*?\{([^}]+)\}/,
  subsection: /\\subsection\*?\{([^}]+)\}/,
  subsubsection: /\\subsubsection\*?\{([^}]+)\}/,
  chapter: /\\chapter\*?\{([^}]+)\}/,
  
  // Special sections
  abstract: /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/,
  title: /\\title\{([^}]+)\}/,
  
  // Environments
  equation: /\\begin\{(equation\*?|align\*?|gather\*?|multline\*?)\}([\s\S]*?)\\end\{\1\}/g,
  figure: /\\begin\{figure\}(\[.*?\])?([\s\S]*?)\\end\{figure\}/g,
  table: /\\begin\{table\}(\[.*?\])?([\s\S]*?)\\end\{table\}/g,
  itemize: /\\begin\{itemize\}([\s\S]*?)\\end\{itemize\}/g,
  enumerate: /\\begin\{enumerate\}([\s\S]*?)\\end\{enumerate\}/g,
  verbatim: /\\begin\{verbatim\}([\s\S]*?)\\end\{verbatim\}/g,
  lstlisting: /\\begin\{lstlisting\}(\[.*?\])?([\s\S]*?)\\end\{lstlisting\}/g,
  
  // Bibliography
  bibliography: /\\begin\{thebibliography\}([\s\S]*?)\\end\{thebibliography\}/,
  printbibliography: /\\printbibliography(\[.*?\])?/,
  
  // Comments
  comment: /%.*$/gm,
};

// Section patterns for finding all sections
export const SECTION_PATTERNS = [
  { pattern: /\\chapter\*?\{([^}]+)\}/g, type: 'section' },
  { pattern: /\\section\*?\{([^}]+)\}/g, type: 'section' },
  { pattern: /\\subsection\*?\{([^}]+)\}/g, type: 'subsection' },
  { pattern: /\\subsubsection\*?\{([^}]+)\}/g, type: 'subsubsection' },
];
