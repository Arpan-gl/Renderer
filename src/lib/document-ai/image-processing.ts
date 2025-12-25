// Image processing utilities for cropping visual elements
// Uses sharp for high-quality image manipulation

import sharp from 'sharp';
import type { 
  VisualElement,
  EnrichedVisualElement,
  BoundingBox, 
  CroppedElement,
  DocumentAnalysis,
  EnrichedDocumentAnalysis,
  EnrichedPageAnalysis,
} from './types';

/**
 * Crop a region from an image based on bounding box
 */
export async function cropImageRegion(
  imageBase64: string,
  mimeType: string,
  boundingBox: BoundingBox,
  padding: number = 5
): Promise<{ base64: string; mimeType: string; width: number; height: number }> {
  try {
    // Decode base64 image
    const imageBuffer = Buffer.from(imageBase64, 'base64');
    
    // Get image metadata
    const metadata = await sharp(imageBuffer).metadata();
    const imageWidth = metadata.width || 0;
    const imageHeight = metadata.height || 0;

    // Calculate crop region with padding
    const left = Math.max(0, boundingBox.x - padding);
    const top = Math.max(0, boundingBox.y - padding);
    const width = Math.min(boundingBox.width + (padding * 2), imageWidth - left);
    const height = Math.min(boundingBox.height + (padding * 2), imageHeight - top);

    // Ensure valid dimensions
    if (width <= 0 || height <= 0) {
      throw new Error('Invalid crop dimensions');
    }

    // Crop the region
    const croppedBuffer = await sharp(imageBuffer)
      .extract({
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
      })
      .png() // Convert to PNG for best quality
      .toBuffer();

    return {
      base64: croppedBuffer.toString('base64'),
      mimeType: 'image/png',
      width: Math.round(width),
      height: Math.round(height),
    };
  } catch (error) {
    console.error('Image cropping error:', error);
    throw new Error(`Failed to crop image: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Extract all visual elements from an image
 */
export async function extractVisualElements(
  imageBase64: string,
  mimeType: string,
  elements: VisualElement[],
  padding: number = 10
): Promise<CroppedElement[]> {
  const croppedElements: CroppedElement[] = [];

  for (const element of elements) {
    try {
      // Crop all visual element types - they all need base64 for LaTeX
      const croppableTypes: VisualElement['type'][] = [
        'logo', 'signature', 'image', 'graphic', 'stamp', 'barcode', 'qrcode', 'checkbox', 'unknown'
      ];

      console.log(`[image-processing] Processing element type: '${element.type}', boundingBox: x=${element.boundingBox.x}, y=${element.boundingBox.y}, w=${element.boundingBox.width}, h=${element.boundingBox.height}`);

      if (!croppableTypes.includes(element.type)) {
        console.warn(`[image-processing] Skipping element with unrecognized type: '${element.type}'`);
        continue;
      }

      // Skip elements with invalid bounding boxes (0,0,0,0 or very small)
      if (element.boundingBox.width < 20 || element.boundingBox.height < 20) {
        console.warn(`[image-processing] Skipping element with small/invalid dimensions: ${element.boundingBox.width}x${element.boundingBox.height}`);
        continue;
      }

      const cropped = await cropImageRegion(
        imageBase64,
        mimeType,
        element.boundingBox,
        padding
      );

      console.log(`[image-processing] Successfully cropped element type '${element.type}', base64 length: ${cropped.base64.length}`);

      croppedElements.push({
        element: {
          ...element,
          croppedImageBase64: cropped.base64,
          croppedImageMimeType: cropped.mimeType,
        },
        base64Image: cropped.base64,
        mimeType: cropped.mimeType,
        width: cropped.width,
        height: cropped.height,
      });
    } catch (error) {
      console.warn(`[image-processing] Failed to crop element ${element.type}:`, error);
      // Continue with other elements
    }
  }

  return croppedElements;
}

/**
 * Enrich document analysis with cropped visual elements
 */
export async function enrichDocumentAnalysis(
  analysis: DocumentAnalysis,
  imageBase64: string,
  mimeType: string
): Promise<EnrichedDocumentAnalysis> {
  // Collect all visual elements from all pages
  const allVisualElements: VisualElement[] = [];
  
  for (const page of analysis.pages) {
    for (const element of page.visualElements) {
      allVisualElements.push(element);
    }
  }

  // Extract cropped images for all elements
  const croppedElements = await extractVisualElements(
    imageBase64,
    mimeType,
    allVisualElements
  );

  // Update visual elements in pages with cropped data
  const enrichedPages = analysis.pages.map(page => ({
    ...page,
    visualElements: page.visualElements.map(element => {
      const cropped = croppedElements.find(
        c => c.element.boundingBox.x === element.boundingBox.x &&
             c.element.boundingBox.y === element.boundingBox.y
      );
      
      if (cropped) {
        console.log(`[image-processing] Enriched element type '${element.type}' with base64 (length: ${cropped.base64Image?.length || 0})`);
        return {
          ...element,
          base64: cropped.base64Image, // Correct property name
          mimeType: cropped.mimeType,
          width: cropped.width,
          height: cropped.height,
        };
      }
      
      console.warn(`[image-processing] No cropped data found for element type '${element.type}' at (${element.boundingBox.x}, ${element.boundingBox.y})`);
      return element;
    }),
  }));

  return {
    ...analysis,
    pages: enrichedPages,
    croppedElements,
  };
}

/**
 * Get image dimensions from base64
 */
export async function getImageDimensions(
  imageBase64: string
): Promise<{ width: number; height: number }> {
  const imageBuffer = Buffer.from(imageBase64, 'base64');
  const metadata = await sharp(imageBuffer).metadata();
  
  return {
    width: metadata.width || 0,
    height: metadata.height || 0,
  };
}

/**
 * Resize image while maintaining aspect ratio
 */
export async function resizeImage(
  imageBase64: string,
  maxWidth: number,
  maxHeight: number
): Promise<{ base64: string; width: number; height: number }> {
  const imageBuffer = Buffer.from(imageBase64, 'base64');
  
  const resizedBuffer = await sharp(imageBuffer)
    .resize(maxWidth, maxHeight, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();

  const metadata = await sharp(resizedBuffer).metadata();

  return {
    base64: resizedBuffer.toString('base64'),
    width: metadata.width || 0,
    height: metadata.height || 0,
  };
}

/**
 * Convert image to PNG format
 */
export async function convertToPng(imageBase64: string): Promise<string> {
  const imageBuffer = Buffer.from(imageBase64, 'base64');
  
  const pngBuffer = await sharp(imageBuffer)
    .png()
    .toBuffer();

  return pngBuffer.toString('base64');
}
