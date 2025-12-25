// Google Document AI Client
// High-precision document analysis with bounding box extraction

import { DocumentProcessorServiceClient } from '@google-cloud/documentai';
import type {
  DocumentAIConfig,
  DocumentAnalysis,
  PageAnalysis,
  TextBlock,
  VisualElement,
  Table,
  TableCell,
  BoundingBox,
  BoundingPoly,
  NormalizedVertex,
  TextStyle,
} from './types';

// Default configuration
const DEFAULT_CONFIG: Partial<DocumentAIConfig> = {
  location: 'us', // or 'eu'
  enableStyleDetection: true,
  enableFormParsing: true,
};

/**
 * Document AI Client for high-precision document analysis
 * Uses lazy initialization to avoid errors during build time
 */
export class DocumentAIClient {
  private client: DocumentProcessorServiceClient | null = null;
  private config: DocumentAIConfig;
  private processorName: string = '';
  private initialized: boolean = false;

  constructor(config?: Partial<DocumentAIConfig>) {
    // Merge with defaults and environment variables
    this.config = {
      projectId: config?.projectId || process.env.GOOGLE_CLOUD_PROJECT_ID || '',
      location: config?.location || process.env.GOOGLE_CLOUD_LOCATION || DEFAULT_CONFIG.location!,
      processorId: config?.processorId || process.env.DOCUMENT_AI_PROCESSOR_ID || '',
      processorVersion: config?.processorVersion,
      enableMathOcr: config?.enableMathOcr ?? false,
      enableStyleDetection: config?.enableStyleDetection ?? DEFAULT_CONFIG.enableStyleDetection,
      enableFormParsing: config?.enableFormParsing ?? DEFAULT_CONFIG.enableFormParsing,
    };
    // Don't validate or initialize during construction - do it lazily
  }

  /**
   * Lazy initialization of the client
   */
  private ensureInitialized(): void {
    if (this.initialized) return;

    // Validate required config
    if (!this.config.projectId) {
      throw new Error('GOOGLE_CLOUD_PROJECT_ID is required for Document AI');
    }
    if (!this.config.processorId) {
      throw new Error('DOCUMENT_AI_PROCESSOR_ID is required for Document AI');
    }

    // Initialize client
    // Note: Authentication is handled via GOOGLE_APPLICATION_CREDENTIALS env var
    // or by running on GCP with appropriate service account
    this.client = new DocumentProcessorServiceClient();

    // Build processor name
    this.processorName = this.config.processorVersion
      ? `projects/${this.config.projectId}/locations/${this.config.location}/processors/${this.config.processorId}/processorVersions/${this.config.processorVersion}`
      : `projects/${this.config.projectId}/locations/${this.config.location}/processors/${this.config.processorId}`;

    this.initialized = true;
  }

  /**
   * Process a document image and extract all elements with bounding boxes
   */
  async processDocument(
    imageBase64: string,
    mimeType: string
  ): Promise<DocumentAnalysis> {
    // Lazy initialize the client
    this.ensureInitialized();
    
    const startTime = Date.now();

    try {
      // Prepare the request
      const request = {
        name: this.processorName,
        rawDocument: {
          content: imageBase64,
          mimeType: mimeType,
        },
        // Process options for premium features
        processOptions: {
          ocrConfig: {
            enableNativePdfParsing: false,
            enableImageQualityScores: true,
            advancedOcrOptions: this.config.enableStyleDetection
              ? ['ENABLE_NATIVE_PDF_PARSING', 'ENABLE_IMAGE_QUALITY_SCORES']
              : undefined,
          },
        },
      };

      // Process the document
      const [result] = await this.client!.processDocument(request);
      const document = result.document;

      if (!document) {
        throw new Error('No document returned from Document AI');
      }

      // Parse the response
      const pages = this.parsePages(document);
      
      // Calculate overall confidence
      const confidence = this.calculateOverallConfidence(pages);

      // Get image dimensions from first page
      const firstPage = document.pages?.[0];
      const sourceImageWidth = firstPage?.dimension?.width || 0;
      const sourceImageHeight = firstPage?.dimension?.height || 0;

      return {
        pages,
        documentType: this.detectDocumentType(document),
        language: document.pages?.[0]?.detectedLanguages?.[0]?.languageCode || undefined,
        sourceImageWidth,
        sourceImageHeight,
        processingTime: Date.now() - startTime,
        confidence,
      };
    } catch (error) {
      console.error('Document AI processing error:', error);
      throw new Error(`Document AI processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Parse pages from Document AI response
   */
  private parsePages(document: any): PageAnalysis[] {
    const pages: PageAnalysis[] = [];
    const text = document.text || '';

    for (const page of document.pages || []) {
      const pageNumber = page.pageNumber || 1;
      const width = page.dimension?.width || 0;
      const height = page.dimension?.height || 0;

      // Parse text blocks
      const textBlocks = this.parseTextBlocks(page, text, width, height);

      // Parse visual elements (logos, signatures, images)
      const visualElements = this.parseVisualElements(page, width, height);

      // Parse tables
      const tables = this.parseTables(page, text, width, height);

      // Get full text for this page
      const fullText = this.getPageText(page, text);

      pages.push({
        pageNumber,
        width,
        height,
        textBlocks,
        visualElements,
        tables,
        fullText,
      });
    }

    return pages;
  }

  /**
   * Parse text blocks from a page
   */
  private parseTextBlocks(
    page: any,
    fullText: string,
    pageWidth: number,
    pageHeight: number
  ): TextBlock[] {
    const blocks: TextBlock[] = [];

    // Process paragraphs (or blocks if paragraphs not available)
    const paragraphs = page.paragraphs || page.blocks || [];

    for (const para of paragraphs) {
      const layout = para.layout;
      if (!layout?.boundingPoly?.normalizedVertices) continue;

      const normalizedBoundingPoly = this.normalizeVertices(layout.boundingPoly);
      const boundingBox = this.normalizedToPixels(normalizedBoundingPoly, pageWidth, pageHeight);
      
      // Extract text using text anchor
      const text = this.extractText(layout.textAnchor, fullText);
      
      // Determine block type
      const blockType = this.determineBlockType(para, text);

      // Get style info if available
      const style = this.extractStyle(page, para);

      blocks.push({
        text,
        boundingBox,
        normalizedBoundingPoly,
        confidence: layout.confidence || 0,
        style,
        blockType,
      });
    }

    return blocks;
  }

  /**
   * Parse visual elements (logos, signatures, images, etc.)
   */
  private parseVisualElements(
    page: any,
    pageWidth: number,
    pageHeight: number
  ): VisualElement[] {
    const elements: VisualElement[] = [];

    // Check for detected visual elements
    const visualElements = page.visualElements || [];
    for (const ve of visualElements) {
      if (!ve.layout?.boundingPoly?.normalizedVertices) continue;

      const normalizedBoundingPoly = this.normalizeVertices(ve.layout.boundingPoly);
      const boundingBox = this.normalizedToPixels(normalizedBoundingPoly, pageWidth, pageHeight);

      elements.push({
        type: this.mapVisualElementType(ve.type),
        boundingBox,
        normalizedBoundingPoly,
        confidence: ve.layout.confidence || 0,
        description: ve.description,
      });
    }

    // Check for form fields that might contain signatures
    const formFields = page.formFields || [];
    for (const field of formFields) {
      // Look for signature fields
      const fieldName = this.extractText(field.fieldName?.textAnchor, page.text || '').toLowerCase();
      if (fieldName.includes('signature') || fieldName.includes('sign')) {
        const valueLayout = field.fieldValue?.layout;
        if (valueLayout?.boundingPoly?.normalizedVertices) {
          const normalizedBoundingPoly = this.normalizeVertices(valueLayout.boundingPoly);
          const boundingBox = this.normalizedToPixels(normalizedBoundingPoly, pageWidth, pageHeight);

          elements.push({
            type: 'signature',
            boundingBox,
            normalizedBoundingPoly,
            confidence: valueLayout.confidence || 0,
            description: 'Signature field',
          });
        }
      }
    }

    // Check for detected barcodes/QR codes
    const detectedBarcodes = page.detectedBarcodes || [];
    for (const barcode of detectedBarcodes) {
      if (!barcode.layout?.boundingPoly?.normalizedVertices) continue;

      const normalizedBoundingPoly = this.normalizeVertices(barcode.layout.boundingPoly);
      const boundingBox = this.normalizedToPixels(normalizedBoundingPoly, pageWidth, pageHeight);

      elements.push({
        type: barcode.format?.includes('QR') ? 'qrcode' : 'barcode',
        boundingBox,
        normalizedBoundingPoly,
        confidence: barcode.layout.confidence || 0,
        description: barcode.rawValue,
      });
    }

    // Check for checkboxes / selection marks
    const detectedCheckboxes = page.detectedCheckboxes || [];
    for (const checkbox of detectedCheckboxes) {
      if (!checkbox.layout?.boundingPoly?.normalizedVertices) continue;

      const normalizedBoundingPoly = this.normalizeVertices(checkbox.layout.boundingPoly);
      const boundingBox = this.normalizedToPixels(normalizedBoundingPoly, pageWidth, pageHeight);

      elements.push({
        type: 'checkbox',
        boundingBox,
        normalizedBoundingPoly,
        confidence: checkbox.layout.confidence || 0,
        checked: checkbox.state === 'FILLED_CHECKBOX',
      });
    }

    // Also check for image annotations if present
    const imageAnnotations = page.imageQualityScores || [];
    // These can indicate areas with images vs text

    return elements;
  }

  /**
   * Parse tables from a page
   */
  private parseTables(
    page: any,
    fullText: string,
    pageWidth: number,
    pageHeight: number
  ): Table[] {
    const tables: Table[] = [];

    for (const table of page.tables || []) {
      const layout = table.layout;
      if (!layout?.boundingPoly?.normalizedVertices) continue;

      const normalizedBoundingPoly = this.normalizeVertices(layout.boundingPoly);
      const boundingBox = this.normalizedToPixels(normalizedBoundingPoly, pageWidth, pageHeight);

      const cells: TableCell[] = [];
      let maxRow = 0;
      let maxCol = 0;

      // Parse header rows
      for (const row of table.headerRows || []) {
        for (const cell of row.cells || []) {
          const cellData = this.parseTableCell(cell, fullText, pageWidth, pageHeight, maxRow);
          cells.push(cellData);
          maxCol = Math.max(maxCol, cellData.columnIndex + cellData.columnSpan);
        }
        maxRow++;
      }

      // Parse body rows
      for (const row of table.bodyRows || []) {
        for (const cell of row.cells || []) {
          const cellData = this.parseTableCell(cell, fullText, pageWidth, pageHeight, maxRow);
          cells.push(cellData);
          maxCol = Math.max(maxCol, cellData.columnIndex + cellData.columnSpan);
        }
        maxRow++;
      }

      tables.push({
        rows: maxRow,
        columns: maxCol,
        cells,
        boundingBox,
      });
    }

    return tables;
  }

  /**
   * Parse a single table cell
   */
  private parseTableCell(
    cell: any,
    fullText: string,
    pageWidth: number,
    pageHeight: number,
    rowIndex: number
  ): TableCell {
    const layout = cell.layout;
    const normalizedBoundingPoly = this.normalizeVertices(layout?.boundingPoly || {});
    const boundingBox = this.normalizedToPixels(normalizedBoundingPoly, pageWidth, pageHeight);

    return {
      text: this.extractText(layout?.textAnchor, fullText),
      rowIndex,
      columnIndex: cell.columnIndex || 0,
      rowSpan: cell.rowSpan || 1,
      columnSpan: cell.columnSpan || 1,
      boundingBox,
    };
  }

  /**
   * Normalize vertices from Document AI format
   */
  private normalizeVertices(boundingPoly: any): BoundingPoly {
    const vertices: NormalizedVertex[] = [];
    
    for (const v of boundingPoly.normalizedVertices || []) {
      vertices.push({
        x: v.x || 0,
        y: v.y || 0,
      });
    }

    // Ensure we have 4 vertices
    while (vertices.length < 4) {
      vertices.push({ x: 0, y: 0 });
    }

    return { normalizedVertices: vertices };
  }

  /**
   * Convert normalized vertices to pixel bounding box
   */
  private normalizedToPixels(
    poly: BoundingPoly,
    width: number,
    height: number
  ): BoundingBox {
    const vertices = poly.normalizedVertices;
    
    // Find min/max x and y
    const xs = vertices.map(v => v.x);
    const ys = vertices.map(v => v.y);
    
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    return {
      x: Math.round(minX * width),
      y: Math.round(minY * height),
      width: Math.round((maxX - minX) * width),
      height: Math.round((maxY - minY) * height),
    };
  }

  /**
   * Extract text using text anchor indices
   */
  private extractText(textAnchor: any, fullText: string): string {
    if (!textAnchor?.textSegments) return '';

    let text = '';
    for (const segment of textAnchor.textSegments) {
      const startIndex = parseInt(segment.startIndex || '0', 10);
      const endIndex = parseInt(segment.endIndex || '0', 10);
      text += fullText.substring(startIndex, endIndex);
    }

    return text.trim();
  }

  /**
   * Get full text content for a page
   */
  private getPageText(page: any, fullText: string): string {
    // Get text from all blocks on this page
    const blocks = page.blocks || page.paragraphs || [];
    let pageText = '';

    for (const block of blocks) {
      pageText += this.extractText(block.layout?.textAnchor, fullText) + '\n';
    }

    return pageText.trim();
  }

  /**
   * Determine the type of a text block
   */
  private determineBlockType(block: any, text: string): TextBlock['blockType'] {
    // Check for headers based on style or formatting
    const style = block.styleInfo;
    
    if (style?.fontSize && style.fontSize > 14) {
      if (style.fontSize > 20) return 'title';
      return 'heading';
    }

    // Check for list items
    if (text.match(/^[\u2022\u2023\u25E6\u2043\u2219•◦‣⁃●○]\s/)) {
      return 'list_item';
    }
    if (text.match(/^\d+\.\s/)) {
      return 'list_item';
    }

    return 'paragraph';
  }

  /**
   * Extract text style information
   */
  private extractStyle(page: any, block: any): TextStyle | undefined {
    const tokens = page.tokens || [];
    
    // Find tokens that belong to this block
    const blockTextAnchor = block.layout?.textAnchor;
    if (!blockTextAnchor) return undefined;

    // Get style from first token in block
    for (const token of tokens) {
      if (token.styleInfo) {
        return {
          fontSize: token.styleInfo.fontSize,
          fontWeight: token.styleInfo.fontWeight,
          textColor: token.styleInfo.textColor,
          backgroundColor: token.styleInfo.backgroundColor,
          fontType: token.styleInfo.fontType,
          bold: token.styleInfo.bold,
          italic: token.styleInfo.italic,
          underlined: token.styleInfo.underlined,
          strikeout: token.styleInfo.strikeout,
        };
      }
    }

    return undefined;
  }

  /**
   * Map Document AI visual element type to our type
   */
  private mapVisualElementType(type: string): VisualElement['type'] {
    console.log(`[DocumentAI] Mapping visual element type: '${type}'`);
    
    const typeMap: Record<string, VisualElement['type']> = {
      'LOGO': 'logo',
      'SIGNATURE': 'signature',
      'IMAGE': 'image',
      'GRAPHIC': 'graphic',
      'STAMP': 'stamp',
      'BARCODE': 'barcode',
      'QRCODE': 'qrcode',
      'PICTURE': 'image', // Map PICTURE to image type
    };

    const mappedType = typeMap[type] || 'unknown';
    console.log(`[DocumentAI] Mapped '${type}' -> '${mappedType}'`);
    return mappedType;
  }

  /**
   * Detect document type from content
   */
  private detectDocumentType(document: any): string {
    // This is a simplified detection - Document AI's form parser
    // can provide more specific document classification
    const text = (document.text || '').toLowerCase();

    if (text.includes('invoice') || text.includes('bill to')) return 'invoice';
    if (text.includes('contract') || text.includes('agreement')) return 'contract';
    if (text.includes('resume') || text.includes('curriculum vitae')) return 'resume';
    if (text.includes('receipt')) return 'receipt';
    if (text.includes('form')) return 'form';

    return 'document';
  }

  /**
   * Calculate overall confidence score
   */
  private calculateOverallConfidence(pages: PageAnalysis[]): number {
    let totalConfidence = 0;
    let count = 0;

    for (const page of pages) {
      for (const block of page.textBlocks) {
        totalConfidence += block.confidence;
        count++;
      }
    }

    return count > 0 ? totalConfidence / count : 0;
  }
}

// Singleton instance
let documentAIClient: DocumentAIClient | null = null;

/**
 * Get or create a singleton DocumentAIClient instance
 */
export function getDocumentAIClient(config?: Partial<DocumentAIConfig>): DocumentAIClient {
  if (!documentAIClient || config) {
    documentAIClient = new DocumentAIClient(config);
  }
  return documentAIClient;
}

/**
 * Check if Document AI is configured
 */
export function isDocumentAIConfigured(): boolean {
  return !!(
    process.env.GOOGLE_CLOUD_PROJECT_ID &&
    process.env.DOCUMENT_AI_PROCESSOR_ID
  );
}
