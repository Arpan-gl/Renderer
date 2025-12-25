// Gemini Module - Barrel Exports
// High-quality LaTeX document generation using Google's Gemini model

// Types
export type {
  GeminiConfig,
  GenerateDocumentRequest,
  GenerateDocumentResponse,
  ChatMessage,
  QualityMode,
} from './gemini-types';

// Configuration
export {
  DEFAULT_CONFIG,
  QUALITY_CONFIG,
  SPEED_CONFIG,
  GEMINI_MODELS,
  LATEX_SYSTEM_PROMPT,
  DOCUMENT_TYPE_INSTRUCTIONS,
  getDocumentTypeInstructions,
  getConfigForQuality,
  getModelForQuality,
} from './gemini-config';

// Client
export {
  GeminiClient,
  getGeminiClient,
  generateLatexDocument,
} from './gemini-client';
