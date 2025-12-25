// Gemini Types and Interfaces

export interface GeminiConfig {
  model?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  temperature?: number;
  maxOutputTokens?: number;
  humanization?: import('./gemini-config').HumanizationConfig;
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
