import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserByClerkId, deductCredits } from '@/lib/database';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createDocument } from '@/lib/rag';
<<<<<<< Updated upstream
=======
import { 
  getImageDimensions,
  cropImageRegion,
} from '@/lib/document-ai';
import { getModelForQuality, type QualityMode } from '@/lib/gemini';
>>>>>>> Stashed changes

export const runtime = 'nodejs';

// Cost per image conversion (in credits)
<<<<<<< Updated upstream
const CONVERSION_COST = 3;
=======
const CONVERSION_COST_FAST = 3;
const CONVERSION_COST_QUALITY = 5;

// Valid visual element types
type VisualElementType = 'logo' | 'signature' | 'image' | 'graphic' | 'stamp' | 'barcode' | 'qrcode' | 'checkbox' | 'unknown';

/**
 * Use Gemini Vision to detect image/logo/signature regions
 */
async function detectImagesWithGemini(
  model: any,
  imageBase64: string,
  mimeType: string,
  imageWidth: number,
  imageHeight: number
): Promise<Array<{ type: VisualElementType; boundingBox: { x: number; y: number; width: number; height: number }; base64?: string; mimeType?: string; description?: string }>> {
  console.log('[gemini-vision] Detecting images with Gemini Vision...');
  
  const detectionPrompt = `Analyze this document image and identify ALL visual elements that are NOT regular text.
Look for: logos, signatures, images, graphics, stamps, icons, handwritten elements.

For EACH visual element found, provide the bounding box coordinates as percentages of the image dimensions.

Output ONLY a JSON array in this exact format (no markdown, no explanation):
[
  {
    "type": "logo|signature|image|graphic|stamp|icon",
    "description": "brief description of what this element shows",
    "x_percent": 5.2,
    "y_percent": 3.1,
    "width_percent": 15.0,
    "height_percent": 10.5
  }
]

If no visual elements are found, return an empty array: []

IMPORTANT:
- x_percent and y_percent are from the TOP-LEFT corner
- All values are percentages (0-100) of the image dimensions
- Be precise with the bounding boxes - include the FULL element
- For signatures: include the ENTIRE signature area including any text directly associated with it (name, title below signature)
- Do NOT detect regular printed text as visual elements
- Include ALL logos, signatures, stamps, and images you can see`;

  try {
    const response = await model.generateContent([
      {
        inlineData: {
          mimeType: mimeType,
          data: imageBase64,
        },
      },
      { text: detectionPrompt },
    ]);

    const responseText = response.response.text().trim();
    console.log('[gemini-vision] Raw response:', responseText.substring(0, 500));
    
    // Extract JSON from the response - it might be wrapped in markdown or have explanation text
    let jsonStr = responseText;
    
    // Try to find JSON array in the response
    // Method 1: Look for ```json ... ``` block
    const jsonBlockMatch = responseText.match(/```json\s*([\s\S]*?)```/);
    if (jsonBlockMatch) {
      jsonStr = jsonBlockMatch[1].trim();
    } else {
      // Method 2: Look for array pattern [ ... ]
      const arrayMatch = responseText.match(/\[\s*\{[\s\S]*\}\s*\]/);
      if (arrayMatch) {
        jsonStr = arrayMatch[0];
      } else {
        // Method 3: Just clean up markdown
        jsonStr = responseText
          .replace(/```json\n?/g, '')
          .replace(/```\n?/g, '')
          .trim();
      }
    }
    
    console.log('[gemini-vision] Extracted JSON:', jsonStr.substring(0, 300));
    
    // Try to parse JSON
    const detectedElements = JSON.parse(jsonStr);
    
    if (!Array.isArray(detectedElements)) {
      console.warn('[gemini-vision] Response is not an array');
      return [];
    }

    console.log(`[gemini-vision] Detected ${detectedElements.length} visual elements`);

    // Convert percentages to pixel coordinates and crop each element
    const validTypes: VisualElementType[] = ['logo', 'signature', 'image', 'graphic', 'stamp', 'barcode', 'qrcode', 'checkbox', 'unknown'];
    const elements: Array<{ type: VisualElementType; boundingBox: { x: number; y: number; width: number; height: number }; base64?: string; mimeType?: string; description?: string }> = [];
    
    for (let i = 0; i < detectedElements.length; i++) {
      const el = detectedElements[i];
      
      const boundingBox = {
        x: Math.round((el.x_percent / 100) * imageWidth),
        y: Math.round((el.y_percent / 100) * imageHeight),
        width: Math.round((el.width_percent / 100) * imageWidth),
        height: Math.round((el.height_percent / 100) * imageHeight),
      };

      // Skip invalid bounding boxes
      if (boundingBox.width < 20 || boundingBox.height < 20) {
        console.log(`[gemini-vision] Skipping element ${i} - too small: ${boundingBox.width}x${boundingBox.height}`);
        continue;
      }

      console.log(`[gemini-vision] Element ${i}: ${el.type} at (${boundingBox.x}, ${boundingBox.y}) size ${boundingBox.width}x${boundingBox.height}`);

      try {
        // Crop the image region with some padding
        const cropped = await cropImageRegion(imageBase64, mimeType, boundingBox, 5);
        
        // Map Gemini's type to valid types
        const rawType = (el.type || 'image').toLowerCase();
        const mappedType: VisualElementType = validTypes.includes(rawType as VisualElementType) 
          ? (rawType as VisualElementType) 
          : 'image';
        
        elements.push({
          type: mappedType,
          boundingBox,
          base64: cropped.base64,
          mimeType: cropped.mimeType,
          description: el.description,
        });
        
        console.log(`[gemini-vision] Successfully cropped element ${i}, base64 length: ${cropped.base64.length}`);
      } catch (cropError) {
        console.warn(`[gemini-vision] Failed to crop element ${i}:`, cropError);
      }
    }

    return elements;
  } catch (error) {
    console.error('[gemini-vision] Failed to detect images:', error);
    return [];
  }
}

/**
 * Build the LaTeX generation prompt
 * @param hasValidImages - Whether valid cropped images are available
 * @param detectedElements - Information about detected visual elements for positioning
 */
function buildLatexPrompt(
  hasValidImages: boolean,
  detectedElements: Array<{ type: VisualElementType; boundingBox: { x: number; y: number; width: number; height: number }; description?: string }>,
  pageWidth: number,
  pageHeight: number
): string {
  let prompt = `You are an expert document analyzer AND LaTeX generator. Analyze this image thoroughly and generate a COMPLETE LaTeX document that recreates it.

CRITICAL: The output MUST fit on a SINGLE PAGE. Do not add extra spacing or content that would cause page breaks.

`;

  if (hasValidImages && detectedElements.length > 0) {
    prompt += `## DETECTED VISUAL ELEMENTS
The following visual elements have been detected and cropped. You MUST include them using \\includegraphics:

`;
    for (let i = 0; i < detectedElements.length; i++) {
      const el = detectedElements[i];
      const posPercent = {
        left: ((el.boundingBox.x / pageWidth) * 100).toFixed(1),
        top: ((el.boundingBox.y / pageHeight) * 100).toFixed(1),
        widthPct: ((el.boundingBox.width / pageWidth) * 100).toFixed(1),
      };
      
      // Calculate cm for A4 page (21cm x 29.7cm)
      const posCm = {
        x: ((el.boundingBox.x / pageWidth) * 21).toFixed(2),
        y: ((el.boundingBox.y / pageHeight) * 29.7).toFixed(2),
        width: ((el.boundingBox.width / pageWidth) * 21 * 0.9).toFixed(2),
      };
      
      prompt += `**${el.type.toUpperCase()} #${i}** at position (${posPercent.left}% from left, ${posPercent.top}% from top)
${el.description ? `- Description: ${el.description}` : ''}
- Use: \\includegraphics[width=${posCm.width}cm]{element_${i}.png}
- Position with textblock at approximately (${posCm.x}cm, ${posCm.y}cm)

`;

      // Special handling for signatures
      if (el.type === 'signature') {
        prompt += `IMPORTANT: This signature image ALREADY INCLUDES any text/name associated with it.
DO NOT separately transcribe or add text that appears within the signature bounding box area.
Just place the signature image - it's a complete visual unit.

`;
      }
    }
  }

  prompt += `## LATEX GENERATION REQUIREMENTS

1. **SINGLE PAGE**: The entire document MUST fit on one A4 page. Use compact spacing.

2. **Document Structure**:
   \\documentclass[11pt,a4paper]{article}
   \\usepackage{graphicx}
   \\usepackage[absolute,overlay]{textpos}
   \\usepackage{xcolor}
   \\usepackage[top=1cm,bottom=1cm,left=2cm,right=2cm]{geometry}
   \\usepackage{setspace}
   \\setlength{\\parskip}{0.3em}
   \\setlength{\\parindent}{0pt}
   \\pagestyle{empty}

3. **For Visual Elements** (logos, signatures, images):
   - Use textpos for absolute positioning:
   \\begin{textblock*}{<width>cm}(<x>cm,<y>cm)
     \\includegraphics[width=<width>cm]{element_N.png}
   \\end{textblock*}
   - N is the element number (0, 1, 2, etc.)

4. **Text Transcription**:
   - Transcribe ALL visible text EXACTLY as it appears
   - Match formatting: bold (\\textbf), underline (\\underline), italic (\\textit)
   - DO NOT transcribe text that is part of a detected visual element (like text within signature area)

5. **Layout**:
   - Use \\vspace{} sparingly for spacing
   - Use minipage for side-by-side content
   - Use center environment for centered content
   - Keep it compact to fit on one page

6. **RESTRICTIONS**:
   - Do NOT use fontspec (requires XeLaTeX)
   - Do NOT use unicode-math
   - Do NOT add \\newpage or \\clearpage
   - Use standard LaTeX fonts only
   - Escape special characters: & # % $ _ { }

`;

  if (!hasValidImages) {
    prompt += `
NOTE: No visual elements could be extracted. For any logos/images you see in the document:
- Use placeholder text like [LOGO] or [SIGNATURE]
- Or use tikz: \\tikz{\\draw (0,0) rectangle (2cm,1cm) node[midway] {Logo};}
- Do NOT use \\includegraphics
`;
  }

  prompt += `
OUTPUT: Generate ONLY valid, compilable LaTeX code. No markdown code fences, no explanations.
Start with \\documentclass and end with \\end{document}.`;

  return prompt;
}
>>>>>>> Stashed changes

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
<<<<<<< Updated upstream
=======
    const qualityMode = (formData.get('quality') as QualityMode) || 'quality';
>>>>>>> Stashed changes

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

<<<<<<< Updated upstream
    // Check file size (max 5MB)
    if (imageFile.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Image file too large. Maximum 5MB allowed.' },
=======
    // Check file size (max 10MB)
    if (imageFile.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Image file too large. Maximum 10MB allowed.' },
>>>>>>> Stashed changes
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
<<<<<<< Updated upstream
    
    // Check credits if not admin
    if (!isAdmin && userRecord.credits < CONVERSION_COST) {
      return NextResponse.json(
        { 
          error: 'Insufficient credits',
          required: CONVERSION_COST,
=======
    const conversionCost = qualityMode === 'quality' ? CONVERSION_COST_QUALITY : CONVERSION_COST_FAST;
    
    // Check credits if not admin
    if (!isAdmin && userRecord.credits < conversionCost) {
      return NextResponse.json(
        { 
          error: 'Insufficient credits',
          required: conversionCost,
>>>>>>> Stashed changes
          current: userRecord.credits || 0
        },
        { status: 402 }
      );
    }

    // Deduct credits (skipped for admins)
    if (!isAdmin) {
<<<<<<< Updated upstream
      const creditResult = await deductCredits(clerkId, CONVERSION_COST);
=======
      const creditResult = await deductCredits(clerkId, conversionCost);
>>>>>>> Stashed changes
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
<<<<<<< Updated upstream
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
=======
      const modelName = getModelForQuality(qualityMode);
      const model = client.getGenerativeModel({ model: modelName });

      // Get image dimensions
      const imageDimensions = await getImageDimensions(base64Image);
      console.log(`[route] Image dimensions: ${imageDimensions.width}x${imageDimensions.height}`);

      // STAGE 1: Detect visual elements using Gemini Vision
      console.log('[route] Detecting visual elements with Gemini Vision...');
      
      const detectedElements = await detectImagesWithGemini(
        model,
        base64Image,
        imageFile.type,
        imageDimensions.width,
        imageDimensions.height
      );
      
      const hasValidImages = detectedElements.length > 0;
      console.log(`[route] Detected ${detectedElements.length} visual elements`);

      // STAGE 2: Generate LaTeX
      const latexPrompt = buildLatexPrompt(
        hasValidImages,
        detectedElements,
        imageDimensions.width,
        imageDimensions.height
      );
      
      console.log(`[route] Generating LaTeX using ${modelName}...`);
      
      const latexGeneration = await model.generateContent([
>>>>>>> Stashed changes
        {
          inlineData: {
            mimeType: imageFile.type,
            data: base64Image,
          },
        },
<<<<<<< Updated upstream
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
=======
        { text: latexPrompt },
      ]);

      let latexContent = latexGeneration.response.text();

      // Clean up LaTeX
>>>>>>> Stashed changes
      let cleanedLatex = latexContent
        .replace(/```latex\n?/g, '')
        .replace(/```\n?/g, '')
        .trim();

<<<<<<< Updated upstream
      // Ensure it has document structure with image embedding support
      if (!cleanedLatex.includes('\\documentclass')) {
        cleanedLatex = `\\documentclass{article}
\\usepackage{tikz}
\\usetikzlibrary{shapes.geometric, arrows, positioning}
\\usepackage{xcolor}
\\usepackage{graphicx}
=======
      // Ensure it has document structure
      if (!cleanedLatex.includes('\\documentclass')) {
        cleanedLatex = `\\documentclass[11pt,a4paper]{article}
\\usepackage{graphicx}
\\usepackage[absolute,overlay]{textpos}
\\usepackage{xcolor}
\\usepackage[top=1cm,bottom=1cm,left=2cm,right=2cm]{geometry}
\\pagestyle{empty}
>>>>>>> Stashed changes

\\begin{document}

${cleanedLatex}

\\end{document}`;
      }

<<<<<<< Updated upstream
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
=======
      // Ensure required packages are included
      if (!cleanedLatex.includes('\\usepackage{graphicx}') && hasValidImages) {
        cleanedLatex = cleanedLatex.replace(
          '\\begin{document}',
          '\\usepackage{graphicx}\n\\usepackage[absolute,overlay]{textpos}\n\\begin{document}'
>>>>>>> Stashed changes
        );
      }

      // Ensure proper ending
      if (!cleanedLatex.includes('\\end{document}')) {
        cleanedLatex += '\n\\end{document}';
      }
<<<<<<< Updated upstream
=======
      
      // Remove any page break commands to ensure single page
      cleanedLatex = cleanedLatex.replace(/\\newpage/g, '');
      cleanedLatex = cleanedLatex.replace(/\\clearpage/g, '');
      cleanedLatex = cleanedLatex.replace(/\\pagebreak/g, '');
>>>>>>> Stashed changes

      // Extract title from LaTeX or use provided
      const titleMatch = cleanedLatex.match(/\\title\{([^}]+)\}/);
      const extractedTitle = titleMatch ? titleMatch[1] : documentTitle;

<<<<<<< Updated upstream
      // Create document in database with embedded image data
      // Store the base64 image as metadata for later PDF compilation
=======
      // Prepare visual elements metadata for storage (re-indexed from 0)
      const visualElementsMetadata = detectedElements.map((el, index) => ({
        index,
        type: el.type,
        boundingBox: el.boundingBox,
        base64: el.base64,
        mimeType: el.mimeType,
        width: el.boundingBox.width,
        height: el.boundingBox.height,
      }));
      
      console.log(`[route] Storing ${visualElementsMetadata.length} visual elements`);
      visualElementsMetadata.forEach((el, i) => {
        console.log(`[route] Element ${i}: index=${el.index}, type=${el.type}, base64Length=${el.base64?.length || 0}`);
      });

      // If no valid visual elements, remove \includegraphics commands from LaTeX
      if (visualElementsMetadata.length === 0) {
        console.log('[route] No visual elements - removing image references from LaTeX');
        cleanedLatex = cleanedLatex.replace(/\\includegraphics\[.*?\]\{element_\d+\.png\}/g, '');
        cleanedLatex = cleanedLatex.replace(/\\begin\{textblock\*?\}[^]*?\\includegraphics[^]*?\\end\{textblock\*?\}/g, '');
        cleanedLatex = cleanedLatex.replace(/\n\s*\n\s*\n/g, '\n\n');
      }

      // Create document in database
>>>>>>> Stashed changes
      const document = await createDocument({
        userId: user.dbUser.id,
        title: extractedTitle,
        documentType: 'document-from-image',
        latexContent: cleanedLatex,
        prompt: `Image to PDF conversion: ${imageFile.name}`,
        metadata: {
          sourceImageBase64: base64Image,
          sourceImageMimeType: imageFile.type,
<<<<<<< Updated upstream
          sourceImageExtension: imageExtension,
          sourceImageFilename: imageFile.name,
          hasEmbeddedImage: cleanedLatex.includes('\\includegraphics')
=======
          sourceImageFilename: imageFile.name,
          sourceImageWidth: imageDimensions.width,
          sourceImageHeight: imageDimensions.height,
          visualElements: visualElementsMetadata,
          hasEmbeddedImages: visualElementsMetadata.length > 0,
          qualityMode,
          modelUsed: modelName,
>>>>>>> Stashed changes
        }
      });

      return NextResponse.json({
        success: true,
        documentId: document.id,
        title: extractedTitle,
        message: 'Image converted to PDF successfully',
<<<<<<< Updated upstream
        hasEmbeddedImage: cleanedLatex.includes('\\includegraphics')
      });
    } catch (error) {
      // Refund credits on error
      await deductCredits(clerkId, -CONVERSION_COST);
=======
        hasEmbeddedImages: visualElementsMetadata.length > 0,
        visualElementCount: visualElementsMetadata.length,
        qualityMode,
        modelUsed: modelName,
      });
    } catch (error) {
      // Refund credits on error
      const refundCost = qualityMode === 'quality' ? CONVERSION_COST_QUALITY : CONVERSION_COST_FAST;
      await deductCredits(clerkId, -refundCost);
>>>>>>> Stashed changes
      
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
