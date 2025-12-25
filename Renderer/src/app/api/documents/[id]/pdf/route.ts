// PDF Compilation API Route
// GET /api/documents/[id]/pdf - Compile LaTeX to PDF and return it

import { NextRequest, NextResponse } from 'next/server';
// import { auth } from '@/lib/auth';
import { getDocument } from '@/lib/rag';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// Temporary: Disable auth for testing
const TESTING_MODE = true;
const TEST_USER_ID = 1;

// LaTeX Online Compiler API (using latex.ytotech.com - free tier)
const LATEX_COMPILER_URL = 'https://latex.ytotech.com/builds/sync';

/**
 * Validate and repair incomplete LaTeX documents
 */
function validateAndRepairLatex(latex: string): { latex: string; wasRepaired: boolean; issues: string[] } {
  const issues: string[] = [];
  let repairedLatex = latex;
  let wasRepaired = false;

  // Check if document is complete
  if (!latex.includes('\\end{document}')) {
    issues.push('Missing \\end{document}');
    wasRepaired = true;
    
    // Check for broken TikZ code - remove incomplete tikzpicture environments
    // Look for \begin{tikzpicture} without matching \end{tikzpicture}
    const tikzBeginCount = (latex.match(/\\begin\{tikzpicture\}/g) || []).length;
    const tikzEndCount = (latex.match(/\\end\{tikzpicture\}/g) || []).length;
    
    if (tikzBeginCount > tikzEndCount) {
      // There's an incomplete tikzpicture - remove it
      const lastTikzStart = latex.lastIndexOf('\\begin{tikzpicture}');
      if (lastTikzStart !== -1) {
        // Find the start of the figure or center environment containing it
        const beforeTikz = latex.substring(0, lastTikzStart);
        const lastFigure = beforeTikz.lastIndexOf('\\begin{figure}');
        const lastCenter = beforeTikz.lastIndexOf('\\begin{center}');
        
        const cutPoint = Math.max(lastFigure, lastCenter, lastTikzStart);
        repairedLatex = latex.substring(0, cutPoint);
        issues.push('Removed incomplete TikZ diagram');
      }
    }
    
    // Count remaining open environments
    const openEnvs: string[] = [];
    const beginRegex = /\\begin\{(\w+)\}/g;
    const endRegex = /\\end\{(\w+)\}/g;
    
    let match;
    const tempLatex = repairedLatex;
    while ((match = beginRegex.exec(tempLatex)) !== null) {
      openEnvs.push(match[1]);
    }
    while ((match = endRegex.exec(tempLatex)) !== null) {
      const idx = openEnvs.lastIndexOf(match[1]);
      if (idx !== -1) openEnvs.splice(idx, 1);
    }
    
    // Close any unclosed environments in reverse order
    let closingTags = '';
    for (let i = openEnvs.length - 1; i >= 0; i--) {
      closingTags += `\n\\end{${openEnvs[i]}}`;
      issues.push(`Closed unclosed ${openEnvs[i]} environment`);
    }
    
    repairedLatex = repairedLatex + closingTags + '\n\\end{document}';
  }

  // Check for \begin{document}
  if (!latex.includes('\\begin{document}')) {
    issues.push('Missing \\begin{document}');
    // Can't easily fix this - the document is too broken
  }

  // Check for \documentclass
  if (!latex.includes('\\documentclass')) {
    issues.push('Missing \\documentclass');
  }

  return { latex: repairedLatex, wasRepaired, issues };
}

// Compile LaTeX to PDF using online compiler
async function compileLatexToPdf(latexContent: string): Promise<Buffer> {
  try {
    // Try YtoTech LaTeX compiler
    const response = await fetch(LATEX_COMPILER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        compiler: 'pdflatex',
        resources: [
          {
            main: true,
            content: latexContent,
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('LaTeX compilation error response:', errorText);
      console.error('LaTeX content that failed (first 2000 chars):', latexContent.substring(0, 2000));
      throw new Error(`LaTeX compilation failed: ${response.status} - ${errorText.substring(0, 500)}`);
    }

    const pdfBuffer = await response.arrayBuffer();
    return Buffer.from(pdfBuffer);
  } catch (error) {
    console.error('PDF compilation error:', error);
    
    // Fallback: Try latexonline.cc
    try {
      const encodedLatex = encodeURIComponent(latexContent);
      const fallbackUrl = `https://latexonline.cc/compile?text=${encodedLatex}`;
      
      const fallbackResponse = await fetch(fallbackUrl, {
        method: 'GET',
      });
      
      if (fallbackResponse.ok) {
        const pdfBuffer = await fallbackResponse.arrayBuffer();
        return Buffer.from(pdfBuffer);
      }
    } catch (fallbackError) {
      console.error('Fallback compilation also failed:', fallbackError);
    }
    
    throw error;
  }
}

// GET /api/documents/[id]/pdf - Get compiled PDF
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    // Skip auth in testing mode
    if (!TESTING_MODE) {
      // const session = await auth();
      // if (!session?.user?.id) {
      //   return NextResponse.json(
      //     { error: 'Authentication required' },
      //     { status: 401 }
      //   );
      // }
    }

    const { id: documentId } = await params;
    
    if (!documentId || documentId === 'undefined') {
      return NextResponse.json(
        { error: 'Invalid document ID' },
        { status: 400 }
      );
    }

    const document = await getDocument(documentId);

    if (!document) {
      return NextResponse.json(
        { error: 'Document not found' },
        { status: 404 }
      );
    }

    // Skip ownership check in testing mode
    if (!TESTING_MODE) {
      // const userId = parseInt(session.user.id, 10);
      // if (document.userId !== userId) {
      //   return NextResponse.json(
      //     { error: 'Access denied' },
      //     { status: 403 }
      //   );
      // }
    }

    if (!document.latexContent) {
      return NextResponse.json(
        { error: 'Document has no LaTeX content' },
        { status: 400 }
      );
    }

    console.log(`Compiling PDF for document: ${documentId}`);
    
    // Validate and repair incomplete LaTeX if needed
    const { latex: latexToCompile, wasRepaired, issues } = validateAndRepairLatex(document.latexContent);
    
    if (wasRepaired) {
      console.log(`LaTeX document was repaired. Issues fixed: ${issues.join(', ')}`);
    }
    
    // Compile LaTeX to PDF
    const pdfBuffer = await compileLatexToPdf(latexToCompile);

    // Return PDF with appropriate headers
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${document.title || 'document'}.pdf"`,
        'Cache-Control': 'private, max-age=3600', // Cache for 1 hour
      },
    });

  } catch (error) {
    console.error('PDF generation error:', error);
    return NextResponse.json(
      { error: 'Failed to compile PDF. The LaTeX may have syntax errors.' },
      { status: 500 }
    );
  }
}

// POST /api/documents/[id]/pdf - Force recompile PDF
export async function POST(request: NextRequest, { params }: RouteParams) {
  // Same as GET but bypasses cache
  return GET(request, { params });
}
