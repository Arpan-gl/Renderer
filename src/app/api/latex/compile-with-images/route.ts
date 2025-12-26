import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

// The URL for our robust, local LaTeX compilation service
const LOCAL_LATEX_URL = process.env.LOCAL_LATEX_URL || 'http://localhost:8080';

/**
 * Endpoint to compile LaTeX with embedded image files.
 * This route now acts as a simple proxy to our powerful local LaTeX service.
 */
export async function POST(request: NextRequest) {
  try {
    const { latex, images } = await request.json();

    if (!latex) {
      return NextResponse.json(
        { error: 'LaTeX content is required' },
        { status: 400 }
      );
    }

    // Validate image data
    if (images && !Array.isArray(images)) {
      return NextResponse.json(
        { error: 'Images must be an array' },
        { status: 400 }
      );
    }
    
    console.log(`Forwarding compilation request to local service with ${images?.length || 0} image(s).`);

    // The payload is exactly what our local service expects.
    const payload = {
      latex,
      images: images || [], // Pass images directly
    };

    // Call our local LaTeX compiler service
    const response = await fetch(`${LOCAL_LATEX_URL}/compile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      // Set a reasonable timeout
      signal: AbortSignal.timeout(180000) // 3 minutes
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unknown compilation error' }));
      const detailedError = error.details || error.error || JSON.stringify(error);
      console.error('Local LaTeX compilation failed:', detailedError);
      
      return NextResponse.json(
        { 
          error: 'PDF compilation failed',
          details: detailedError,
        },
        { status: response.status }
      );
    }

    // Stream the PDF response directly back to the client
    const pdfBuffer = await response.arrayBuffer();
    
    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="document.pdf"',
      },
    });

  } catch (error) {
    console.error('Proxy to local compile service error:', error);
    return NextResponse.json(
      { 
        error: 'Failed to compile PDF via local service',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
