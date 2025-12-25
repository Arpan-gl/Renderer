// Gemini Types and Interfaces

/**
 * Quality mode for AI processing
 * - 'quality': Use Gemini 3 Pro for best accuracy (slower, higher cost)
 * - 'fast': Use Gemini 3 Flash for speed (faster, lower cost)
 */
export type QualityMode = 'quality' | 'fast';

export interface GeminiConfig {
  model?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  temperature?: number;
  maxOutputTokens?: number;
  humanization?: import('./gemini-config').HumanizationConfig;
  qualityMode?: QualityMode;
}

export interface GenerateDocumentRequest {
  prompt: string;
  documentType: string;
  additionalContext?: string;
}

export interface GenerateDocumentResponse {
  latex: string;
  title: string;
  sections: string[];
  tokensUsed: {
    prompt: number;
    completion: number;
    total: number;
  };
}

export interface ChatMessage {
  role: 'user' | 'model';
  content: string;
}
