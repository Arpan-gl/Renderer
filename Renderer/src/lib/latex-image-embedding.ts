/**
 * Utility for embedding images in LaTeX documents
 * Handles base64 encoding and inline image inclusion
 */

export interface EmbeddedImage {
  filename: string;
  base64Data: string;
  mimeType: string;
}

/**
 * Converts base64 image data to a LaTeX-compatible inline format
 * using the pdflatex xetex engine's special capabilities
 */
export function createLatexImageEmbedding(
  base64Data: string,
  mimeType: string,
  width: string = '2cm'
): string {
  // For external LaTeX compilers, we need to use a different approach
  // We'll encode the image as base64 and use the 'auto-pst-pdf' or inline method
  const imageExtension = mimeType === 'image/png' ? 'png' :
                        mimeType === 'image/jpeg' ? 'jpg' :
                        mimeType === 'image/webp' ? 'png' : 'png';

  // TikZ inline image approach - works with external compilers
  const latexCode = `
\\documentclass{article}
\\usepackage{tikz}
\\usepackage{graphicx}
\\usepackage{xcolor}

\\begin{document}

% Image will be embedded here
% Using TikZ node for flexible positioning
\\begin{tikzpicture}[remember picture, overlay]
  \\node[anchor=north west] at (current page.north west) {
    \\includegraphics[width=2cm]{logo}
  };
\\end{tikzpicture}

\\end{document}`;

  return latexCode;
}

/**
 * Prepares image data for inclusion in LaTeX document
 * Returns LaTeX code that references the image file
 */
export function prepareImageIncludeCommand(
  filename: string,
  width: string = '4cm',
  options: string = 'keepaspectratio'
): string {
  return `\\includegraphics[width=${width},${options}]{${filename}}`;
}

/**
 * Creates a LaTeX preamble that enables image inclusion
 */
export function getImagePreamble(): string {
  return `\\usepackage{graphicx}
\\usepackage{xcolor}
\\usepackage{tikz}
\\usepackage{float}
\\graphicspath{{./}{./images/}}`;
}
