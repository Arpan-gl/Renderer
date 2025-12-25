/**
 * LaTeX Image Extraction Utilities
 * Helps extract image references and prepare them for PDF compilation
 */

export interface LatexImageReference {
  filename: string;
  command: string;
  width?: string;
}

/**
 * Extract all image references from LaTeX document
 * Looks for \includegraphics commands
 */
export function extractImageReferences(latexContent: string): LatexImageReference[] {
  const imageRegex = /\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/g;
  const images: LatexImageReference[] = [];
  
  let match;
  while ((match = imageRegex.exec(latexContent)) !== null) {
    const options = match[1] || '';
    const filename = match[2];
    
    // Extract width if specified
    const widthMatch = options.match(/width\s*=\s*([^,\]]+)/);
    const width = widthMatch ? widthMatch[1].trim() : undefined;
    
    images.push({
      filename,
      command: match[0],
      width
    });
  }
  
  return images;
}

/**
 * Check if LaTeX document references images
 */
export function hasImageReferences(latexContent: string): boolean {
  return /\\includegraphics/i.test(latexContent);
}

/**
 * Replace image filenames in LaTeX
 * Useful for renaming images or adding prefixes
 */
export function replaceImageFilenames(
  latexContent: string,
  replacementMap: Record<string, string>
): string {
  let updated = latexContent;
  
  for (const [oldName, newName] of Object.entries(replacementMap)) {
    const regex = new RegExp(
      `\\\\includegraphics\\s*(?:\\[[^\\]]*\\])?\\s*\\{${oldName}\\}`,
      'g'
    );
    updated = updated.replace(regex, `\\includegraphics{${newName}}`);
  }
  
  return updated;
}

/**
 * Generate LaTeX code to embed a base64 image
 * Using TikZ for better compatibility with external compilers
 */
export function generateLatexImageEmbed(
  base64Data: string,
  filename: string,
  width: string = '4cm',
  caption?: string
): string {
  // For external compilers, we reference the file that will be provided
  const code = `
\\begin{figure}[h]
  \\centering
  \\includegraphics[width=${width}]{${filename}}
  ${caption ? `\\caption{${caption}}` : ''}
\\end{figure}
`;
  return code;
}
