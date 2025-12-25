// Gemini Module - Barrel Exports
// High-quality LaTeX document generation using Google's Gemini model

// Types
export type {
  GeminiConfig,
  GenerateDocumentRequest,
  GenerateDocumentResponse,
  ChatMessage,
} from './gemini-types';

// Configuration
export {
  DEFAULT_CONFIG,
  LATEX_SYSTEM_PROMPT,
  DOCUMENT_TYPE_INSTRUCTIONS,
  getDocumentTypeInstructions,
} from './gemini-config';

// Client
export {
  GeminiClient,
  getGeminiClient,
  generateLatexDocument,
} from './gemini-client';
