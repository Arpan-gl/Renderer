import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

<<<<<<< Updated upstream
/**
 * Endpoint to compile LaTeX with embedded image files
 * Accepts LaTeX content and image data, then compiles to PDF
=======
// The URL for our robust, local LaTeX compilation service
const LOCAL_LATEX_URL = process.env.LOCAL_LATEX_URL || 'http://localhost:8080';

/**
 * Endpoint to compile LaTeX with embedded image files.
 * This route now acts as a simple proxy to our powerful local LaTeX service.
>>>>>>> Stashed changes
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
<<<<<<< Updated upstream
    if (!images || !Array.isArray(images) || images.length === 0) {
      console.error('No images provided or images is not an array');
      return NextResponse.json(
        { error: 'At least one image is required for this endpoint' },
        { status: 400 }
      );
    }

    // Process images and embed them directly in LaTeX
    // Since ytotech doesn't support multiple files, we'll convert images to base64
    // and embed them as commands in the LaTeX
    let modifiedLatex = latex;
    const imageMap = new Map<string, string>();

    for (const image of images) {
      if (!image.filename || !image.base64Data) {
        console.error('Invalid image object:', image);
        continue;
      }

      try {
        // Store the base64 data with the filename as key
        imageMap.set(image.filename, image.base64Data);
        console.log(`Prepared image: ${image.filename}`);
      } catch (error) {
        console.error('Error processing image:', image.filename, error);
        return NextResponse.json(
          { error: `Failed to process image: ${image.filename}` },
          { status: 400 }
        );
      }
    }

    // Find the document preamble end and add custom image macros
    const documentStartIdx = modifiedLatex.indexOf('\\begin{document}');
    if (documentStartIdx > -1 && imageMap.size > 0) {
      // Create custom LaTeX commands that define where images come from
      // We'll use a special approach: write base64 data to temp files via LaTeX
      let preamble = modifiedLatex.substring(0, documentStartIdx);
      const documentContent = modifiedLatex.substring(documentStartIdx);

      // Add a custom command that helps handle external image files
      preamble += '\n% Image data handling\n';
      preamble += '\\usepackage{ifxetex}\n';
      
      // For each image, add metadata about what file to expect
      let counter = 0;
      for (const [filename, base64Data] of imageMap) {
        // Create a macro that stores the base64 data as a string
        // This allows LaTeX to reference it
        preamble += `\\def\\imagedata${counter}{${base64Data}}\n`;
        counter++;
      }

      modifiedLatex = preamble + '\n' + documentContent;
    }

    console.log(`Compiling LaTeX with ${imageMap.size} image(s)`);

    // For ytotech, we can only send the LaTeX content
    // Images referenced in \includegraphics MUST exist or LaTeX will fail
    // So we'll just send the LaTeX and let it compile
    // If images are missing, ytotech will handle the error
    const resources: any[] = [
      {
        main: true,
        content: modifiedLatex
      }
    ];

    // Call the external LaTeX compiler API
    const response = await fetch('https://latex.ytotech.com/builds/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        compiler: 'pdflatex',
        resources: resources
      }),
      timeout: 30000
    });

    if (!response.ok) {
      const error = await response.text();
      console.error('LaTeX compilation error:', {
        status: response.status,
        statusText: response.statusText,
        body: error
      });
      return NextResponse.json(
        { 
          error: 'PDF compilation failed',
          details: error,
          status: response.status
        },
        { status: 500 }
      );
    }

    // Check response content type
    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/pdf')) {
      const errorText = await response.text();
      console.error('Invalid response content type:', contentType);
      console.error('Response:', errorText);
      return NextResponse.json(
        { 
          error: 'Compiler returned invalid PDF',
          details: errorText
        },
        { status: 500 }
      );
    }

    // Return the PDF blob
    const pdfBlob = await response.blob();
    
    if (pdfBlob.size === 0) {
      console.error('PDF blob is empty');
      return NextResponse.json(
        { error: 'Generated PDF is empty' },
        { status: 500 }
      );
    }
    
    return new NextResponse(pdfBlob, {
=======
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
>>>>>>> Stashed changes
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="document.pdf"',
      },
    });

  } catch (error) {
<<<<<<< Updated upstream
    console.error('Compile LaTeX with images error:', error);
    return NextResponse.json(
      { 
        error: 'Failed to compile PDF',
=======
    console.error('Proxy to local compile service error:', error);
    return NextResponse.json(
      { 
        error: 'Failed to compile PDF via local service',
>>>>>>> Stashed changes
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
