import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';

export const runtime = 'nodejs';

// Local LaTeX service URL
const LOCAL_LATEX_URL = process.env.LOCAL_LATEX_URL || 'http://localhost:8080';

interface VisualElement {
  index: number;
  type: string;
  boundingBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  base64: string;
  mimeType: string;
  width: number;
  height: number;
}

interface CompileRequest {
  latex: string;
  documentId?: string;
  visualElements?: VisualElement[];
  sourceImageWidth?: number;
  sourceImageHeight?: number;
}

/**
 * Compile LaTeX using local service with images.
 * This is now the ONLY compilation method.
 */
async function compileWithLocalService(
  latex: string,
  visualElements: VisualElement[]
): Promise<ArrayBuffer> {

  const images = visualElements.map(el => ({
    filename: `element_${el.index}.png`, // Filename needs to match \includegraphics in LaTeX
    base64: el.base64,
    mimeType: el.mimeType
  }));

  const response = await fetch(`${LOCAL_LATEX_URL}/compile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      latex,
      images,
      // We no longer specify the compiler, we let the service auto-detect it
    }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown compilation error' }));
    // Make the error message more useful for the client
    const detailedError = error.details || error.error || JSON.stringify(error);
    console.error("Local compilation failed:", detailedError);
    throw new Error(detailedError);
  }

  return response.arrayBuffer();
}


export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const user = await getCurrentUser();
    if (!user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body: CompileRequest = await request.json();
    const { 
      latex, 
      visualElements = [], 
    } = body;

    if (!latex) {
      return NextResponse.json(
        { error: 'Missing latex content' },
        { status: 400 }
      );
    }

    console.log(`Compiling document with ${visualElements.length} visual elements via local service...`);
    
    // The local service now handles everything. No fallback or overlay logic needed.
    const pdfBytes = await compileWithLocalService(latex, visualElements);

    const pdfBuffer = Buffer.from(pdfBytes);

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="document.pdf"',
      },
    });
  } catch (error) {
    console.error('Compile with images error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Compilation failed' },
      { status: 500 }
    );
  }
}
