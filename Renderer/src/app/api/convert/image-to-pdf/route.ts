import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserByClerkId, deductCredits } from '@/lib/database';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createDocument } from '@/lib/rag';

export const runtime = 'nodejs';

// Cost per image conversion (in credits)
const CONVERSION_COST = 3;

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const user = await getCurrentUser();
    if (!user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized - Please sign in to convert images' },
        { status: 401 }
      );
    }

    // Parse multipart form data
    const formData = await request.formData();
    const imageFile = formData.get('image') as File;
    const documentTitle = formData.get('title') as string || 'Document from Image';

    if (!imageFile) {
      return NextResponse.json(
        { error: 'No image file provided' },
        { status: 400 }
      );
    }

    // Validate image type
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(imageFile.type)) {
      return NextResponse.json(
        { error: 'Invalid image type. Supported: JPEG, PNG, WebP, GIF' },
        { status: 400 }
      );
    }

    // Check file size (max 5MB)
    if (imageFile.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Image file too large. Maximum 5MB allowed.' },
        { status: 400 }
      );
    }

    // Check user credits
    const clerkId = user.clerkUser.id;
    const userRecord = await getUserByClerkId(clerkId);
    
    if (!userRecord) {
      return NextResponse.json(
        { error: 'User record not found' },
        { status: 404 }
      );
    }

    // Check if user is admin (admins have unlimited credits)
    const isAdmin = userRecord.role === 'admin';
    
    // Check credits if not admin
    if (!isAdmin && userRecord.credits < CONVERSION_COST) {
      return NextResponse.json(
        { 
          error: 'Insufficient credits',
          required: CONVERSION_COST,
          current: userRecord.credits || 0
        },
        { status: 402 }
      );
    }

    // Deduct credits (skipped for admins)
    if (!isAdmin) {
      const creditResult = await deductCredits(clerkId, CONVERSION_COST);
      if (!creditResult.success) {
        return NextResponse.json(
          { error: 'Failed to deduct credits' },
          { status: 500 }
        );
      }
    }

    try {
      // Convert image to base64
      const buffer = await imageFile.arrayBuffer();
      const base64Image = Buffer.from(buffer).toString('base64');

      // Get Gemini client
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is not configured');
      }

      const client = new GoogleGenerativeAI(apiKey);
      const model = client.getGenerativeModel({ model: 'gemini-3-flash-preview' });

      // Analyze image with vision - specifically looking for logos and graphics
      const analysisPrompt = `You are an expert document analyzer. Analyze this image thoroughly and extract ALL content including:

CRITICAL ANALYSIS REQUIREMENTS:
1. LOGOS/IMAGES: Identify and describe ALL logos, images, graphics in detail (location, size, colors, what it depicts)
2. Text content: Transcribe exactly as it appears (preserve case, formatting)
3. Layout structure (headers, subheaders, body text, lists, spacing)
4. Text formatting (bold, italic, underline, colors, font sizes)
5. Tables or data structures
6. Color scheme and background colors
7. Special elements (boxes, lines, borders, emphasis)
8. Overall page layout and dimensions

For any LOGO or IMAGE found, describe:
- Exact position on page (top-left, center, etc.)
- Approximate size relative to page
- Colors and design elements
- Any text within the logo/image

IMPORTANT: Do NOT skip or ignore logos/images - they are critical for document recreation.`;

      const imageAnalysis = await model.generateContent([
        {
          inlineData: {
            mimeType: imageFile.type,
            data: base64Image,
          },
        },
        {
          text: analysisPrompt,
        },
      ]);

      const analysisText = imageAnalysis.response.text();

      // Generate LaTeX from the analysis - with embedded image preparation
      const latexPrompt = `You are an expert LaTeX document generator. Based on this analysis of an image document, create a complete, well-formatted LaTeX document that EXACTLY recreates the document including all logos and visual elements.

IMAGE ANALYSIS:
${analysisText}

CRITICAL REQUIREMENTS:
1. Recreate the document EXACTLY as shown in the analysis
2. If a LOGO/IMAGE is mentioned, create a placeholder: \\includegraphics[width=3cm]{logo.png} at the correct position
3. Preserve all text content exactly as transcribed
4. Recreate all formatting (bold, italic, underline, colors)
5. Maintain the exact layout and spacing
6. For diagrams/graphics described, use TikZ to recreate them
7. Include all necessary packages: graphicx, tikz, xcolor, geometry, etc.
8. The document MUST be compilable with pdflatex
9. Always include \\documentclass{article} and \\end{document}

If logos are present in the original, they MUST be included in the output using \\includegraphics commands.

OUTPUT: ONLY valid, compilable LaTeX code. No explanations or markdown.`;

      const latexGeneration = await model.generateContent(latexPrompt);
      let latexContent = latexGeneration.response.text();

      // Clean up LaTeX if needed
      let cleanedLatex = latexContent
        .replace(/```latex\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

      // Ensure it has document structure with image embedding support
      if (!cleanedLatex.includes('\\documentclass')) {
        cleanedLatex = `\\documentclass{article}
\\usepackage{tikz}
\\usetikzlibrary{shapes.geometric, arrows, positioning}
\\usepackage{xcolor}
\\usepackage{graphicx}

\\begin{document}

${cleanedLatex}

\\end{document}`;
      }

      // Embed the source image in the LaTeX preamble for reference
      // Convert image to inline base64 data for embedding
      const imageExtension = imageFile.type === 'image/png' ? 'png' : 
                             imageFile.type === 'image/jpeg' ? 'jpg' : 
                             imageFile.type === 'image/webp' ? 'png' : 'png';
      
      // Inject the image as a macro that can be used in the document
      // Using the image data URL approach for external compiler compatibility
      const preambleAddition = `
% Embedded image data
\\newcommand{\\documentimage}{
  \\includegraphics[width=\\linewidth,height=\\textheight,keepaspectratio]{image.${imageExtension}}
}
`;

      // Add reference image comment at the beginning
      if (cleanedLatex.includes('\\begin{document}')) {
        // If the document mentions needing the image, prepare it
        // Note: External LaTeX compilers need the actual image file, so we'll note this
        cleanedLatex = cleanedLatex.replace(
          '\\begin{document}',
          preambleAddition + '\\begin{document}'
        );
      }

      // Ensure proper ending
      if (!cleanedLatex.includes('\\end{document}')) {
        cleanedLatex += '\n\\end{document}';
      }

      // Extract title from LaTeX or use provided
      const titleMatch = cleanedLatex.match(/\\title\{([^}]+)\}/);
      const extractedTitle = titleMatch ? titleMatch[1] : documentTitle;

      // Create document in database with embedded image data
      // Store the base64 image as metadata for later PDF compilation
      const document = await createDocument({
        userId: user.dbUser.id,
        title: extractedTitle,
        documentType: 'document-from-image',
        latexContent: cleanedLatex,
        prompt: `Image to PDF conversion: ${imageFile.name}`,
        metadata: {
          sourceImageBase64: base64Image,
          sourceImageMimeType: imageFile.type,
          sourceImageExtension: imageExtension,
          sourceImageFilename: imageFile.name,
          hasEmbeddedImage: cleanedLatex.includes('\\includegraphics')
        }
      });

      return NextResponse.json({
        success: true,
        documentId: document.id,
        title: extractedTitle,
        message: 'Image converted to PDF successfully',
        hasEmbeddedImage: cleanedLatex.includes('\\includegraphics')
      });
    } catch (error) {
      // Refund credits on error
      await deductCredits(clerkId, -CONVERSION_COST);
      
      console.error('Image conversion error:', error);
      return NextResponse.json(
        { 
          error: `Failed to convert image: ${error instanceof Error ? error.message : 'Unknown error'}`,
          refunded: true,
        },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error('Image conversion API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
