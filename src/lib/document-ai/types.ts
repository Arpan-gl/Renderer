// Google Document AI Types

/**
 * Normalized vertex coordinates (0-1 scale relative to image dimensions)
 */
export interface NormalizedVertex {
  x: number;
  y: number;
}

/**
 * Bounding polygon with normalized vertices
 */
export interface BoundingPoly {
  normalizedVertices: NormalizedVertex[];
}

/**
 * Pixel-based bounding box (calculated from normalized vertices)
 */
export interface BoundingBox {
  x: number;      // Left edge in pixels
  y: number;      // Top edge in pixels
  width: number;  // Width in pixels
  height: number; // Height in pixels
}

/**
 * Text style information from Document AI
 */
export interface TextStyle {
  fontSize?: number;
  fontWeight?: number;
  textColor?: {
    red: number;
    green: number;
    blue: number;
  };
  backgroundColor?: {
    red: number;
    green: number;
    blue: number;
  };
  fontType?: string;
  bold?: boolean;
  italic?: boolean;
  underlined?: boolean;
  strikeout?: boolean;
}

/**
 * Detected text block with position and style
 */
export interface TextBlock {
  text: string;
  boundingBox: BoundingBox;
  normalizedBoundingPoly: BoundingPoly;
  confidence: number;
  style?: TextStyle;
  blockType: 'paragraph' | 'heading' | 'title' | 'list_item' | 'table_cell' | 'other';
}

/**
 * Detected visual element (logo, signature, image, graphic)
 */
export interface VisualElement {
  type: 'logo' | 'signature' | 'image' | 'graphic' | 'stamp' | 'barcode' | 'qrcode' | 'checkbox' | 'unknown';
  boundingBox: BoundingBox;
  normalizedBoundingPoly: BoundingPoly;
  confidence: number;
  description?: string;
  // For checkboxes
  checked?: boolean;
  // Base64 cropped image (populated after extraction)
  croppedImageBase64?: string;
  croppedImageMimeType?: string;
}

/**
 * Enriched visual element with cropped image data
 * This is the visual element type after enrichDocumentAnalysis() processes it
 */
export interface EnrichedVisualElement extends VisualElement {
  base64?: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

/**
 * Detected table structure
 */
export interface TableCell {
  text: string;
  rowIndex: number;
  columnIndex: number;
  rowSpan: number;
  columnSpan: number;
  boundingBox: BoundingBox;
}

export interface Table {
  rows: number;
  columns: number;
  cells: TableCell[];
  boundingBox: BoundingBox;
}

/**
 * Page-level document analysis result
 */
export interface PageAnalysis {
  pageNumber: number;
  width: number;   // Original image width in pixels
  height: number;  // Original image height in pixels
  textBlocks: TextBlock[];
  visualElements: VisualElement[];
  tables: Table[];
  // Raw text content for the page
  fullText: string;
}

/**
 * Enriched page analysis with cropped image data on visual elements
 */
export interface EnrichedPageAnalysis extends Omit<PageAnalysis, 'visualElements'> {
  visualElements: EnrichedVisualElement[];
}

/**
 * Complete document analysis result from Document AI
 */
export interface DocumentAnalysis {
  pages: PageAnalysis[];
  // Document-level metadata
  documentType?: string;
  language?: string;
  // Original image info
  sourceImageWidth: number;
  sourceImageHeight: number;
  // Processing metadata
  processingTime: number;
  confidence: number;
}

/**
 * Configuration for Document AI processing
 */
export interface DocumentAIConfig {
  projectId: string;
  location: string;
  processorId: string;
  // Optional: processor version
  processorVersion?: string;
  // Enable premium features
  enableMathOcr?: boolean;
  enableStyleDetection?: boolean;
  enableFormParsing?: boolean;
}

/**
 * Result of cropping visual elements from source image
 */
export interface CroppedElement {
  element: VisualElement;
  base64Image: string;
  mimeType: string;
  width: number;
  height: number;
}

/**
 * Combined result with Document AI analysis and cropped images
 */
export interface EnrichedDocumentAnalysis extends Omit<DocumentAnalysis, 'pages'> {
  pages: EnrichedPageAnalysis[];
  croppedElements: CroppedElement[];
}
