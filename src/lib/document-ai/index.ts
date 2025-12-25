// Document AI Module - Barrel Exports
// High-precision document analysis using Google Document AI

// Types
export type {
  NormalizedVertex,
  BoundingPoly,
  BoundingBox,
  TextStyle,
  TextBlock,
  VisualElement,
  EnrichedVisualElement,
  TableCell,
  Table,
  PageAnalysis,
  EnrichedPageAnalysis,
  DocumentAnalysis,
  DocumentAIConfig,
  CroppedElement,
  EnrichedDocumentAnalysis,
} from './types';

// Client
export {
  DocumentAIClient,
  getDocumentAIClient,
  isDocumentAIConfigured,
} from './client';

// Image Processing
export {
  cropImageRegion,
  extractVisualElements,
  enrichDocumentAnalysis,
  getImageDimensions,
  resizeImage,
  convertToPng,
} from './image-processing';
