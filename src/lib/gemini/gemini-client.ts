// Gemini Client Class
// High-quality LaTeX document generation using Google's latest model
// WITH ADVANCED AI DETECTION EVASION

import { GoogleGenerativeAI, GenerativeModel, GenerationConfig } from '@google/generative-ai';
import { 
  getFullHumanizationPrompt, 
  getAdvancedHumanizationPrompt,
} from '../humanization';
import { DEFAULT_CONFIG, LATEX_SYSTEM_PROMPT, getDocumentTypeInstructions } from './gemini-config';
import type { 
  GeminiConfig, 
  GenerateDocumentRequest, 
  GenerateDocumentResponse, 
  ChatMessage 
} from './gemini-types';

export class GeminiClient {
  private client: GoogleGenerativeAI;
  private model: GenerativeModel;
  private config: GeminiConfig;

  constructor(config: GeminiConfig = {}) {
    const apiKey = process.env.GEMINI_API_KEY;
    
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }

    this.config = { ...DEFAULT_CONFIG, ...config };
    this.client = new GoogleGenerativeAI(apiKey);
    
    // Initialize the model with thinking configuration
    this.model = this.client.getGenerativeModel({
      model: this.config.model!,
      generationConfig: this.getGenerationConfig(),
    });
  }

  private getGenerationConfig(): GenerationConfig {
    return {
      temperature: this.config.temperature,
      maxOutputTokens: this.config.maxOutputTokens,
      // Note: thinkingLevel is set via the API request, not generationConfig
    };
  }

  /**
   * Generate a complete LaTeX document from a prompt
   */
  async generateDocument(request: GenerateDocumentRequest): Promise<GenerateDocumentResponse> {
    const { prompt, documentType, additionalContext } = request;

    // Build the full prompt
    const fullPrompt = this.buildDocumentPrompt(prompt, documentType, additionalContext);

    try {
      // Generate content with thinking enabled
      const result = await this.model.generateContent({
        contents: [
          {
            role: 'user',
            parts: [{ text: fullPrompt }],
          },
        ],
        generationConfig: {
          temperature: this.config.temperature,
          maxOutputTokens: this.config.maxOutputTokens,
        },
      });

      const response = result.response;
      const latex = response.text();

      // Extract title from LaTeX
      const title = this.extractTitle(latex) || 'Untitled Document';

      // Extract sections from LaTeX
      const sections = this.extractSections(latex);

      // Get token usage if available
      const usageMetadata = response.usageMetadata;
      const tokensUsed = {
        prompt: usageMetadata?.promptTokenCount || 0,
        completion: usageMetadata?.candidatesTokenCount || 0,
        total: usageMetadata?.totalTokenCount || 0,
      };

      return {
        latex: this.cleanLatexOutput(latex),
        title,
        sections,
        tokensUsed,
      };
    } catch (error) {
      console.error('Gemini generation error:', error);
      throw new Error(`Failed to generate document: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Chat with context for document editing
   */
  async chat(
    messages: ChatMessage[],
    context?: string
  ): Promise<{ response: string; tokensUsed: number }> {
    try {
      // Build chat history
      const history = messages.slice(0, -1).map(msg => ({
        role: msg.role,
        parts: [{ text: msg.content }],
      }));

      // Start chat session
      const chat = this.model.startChat({
        history,
        generationConfig: {
          temperature: this.config.temperature,
          maxOutputTokens: this.config.maxOutputTokens, // Use config value (32768) instead of hardcoded 8192
        },
      });

      // Get the last message
      const lastMessage = messages[messages.length - 1];
      let prompt = lastMessage.content;

      // Add context if provided
      if (context) {
        prompt = `Context from the document:\n${context}\n\nUser question: ${prompt}`;
      }

      // Send message
      let result = await chat.sendMessage(prompt);
      let response = result.response;
      let responseText = response.text();
      let totalTokens = response.usageMetadata?.totalTokenCount || 0;
      
      // Check for potential truncation (finish reason) and attempt smart continuation
      let finishReason = response.candidates?.[0]?.finishReason;
      let continuationAttempts = 0;
      const maxContinuations = 5; // Allow up to 5 continuations for very long documents
      
      while (finishReason === 'MAX_TOKENS' && continuationAttempts < maxContinuations) {
        console.warn(`Response was truncated due to max tokens limit (attempt ${continuationAttempts + 1}/${maxContinuations}). Requesting smart continuation...`);
        continuationAttempts++;
        
        // Check if the response looks like incomplete LaTeX
        const isIncompleteLatex = responseText.includes('\\documentclass') && !responseText.includes('\\end{document}');
        
        if (isIncompleteLatex) {
          // Extract completed sections for context
          const completedSections = this.extractCompletedSections(responseText);
          const lastContent = this.getLastContentChunk(responseText, 1500); // Last ~1500 chars for context
          const currentSection = this.detectCurrentSection(responseText);
          
          // Build smart continuation prompt
          const continuationPrompt = `The LaTeX document generation was interrupted due to length limits. 

COMPLETED SECTIONS SO FAR:
${completedSections.map((s, i) => `${i + 1}. ${s}`).join('\n')}

CURRENT SECTION BEING WRITTEN: ${currentSection || 'Unknown'}

THE DOCUMENT ENDS WITH (last part - continue EXACTLY from here, do NOT repeat this):
\`\`\`
${lastContent}
\`\`\`

INSTRUCTIONS:
1. Continue the document EXACTLY where it left off - do NOT repeat any content
2. Complete the current section "${currentSection || 'in progress'}"
3. Add any remaining sections needed
4. End with \\end{document}
5. Maintain the same style, formatting, and tone
6. If mid-sentence, complete that sentence first

Continue the LaTeX document now:`;

          const continuationResult = await chat.sendMessage(continuationPrompt);
          const continuationResponse = continuationResult.response;
          let continuationText = continuationResponse.text();
          
          // Clean up continuation - remove any preamble or repeated documentclass
          continuationText = this.cleanContinuationText(continuationText, responseText);
          
          // Smart merge: find overlap and join cleanly
          responseText = this.smartMerge(responseText, continuationText);
          totalTokens += continuationResponse.usageMetadata?.totalTokenCount || 0;
          finishReason = continuationResponse.candidates?.[0]?.finishReason;
        } else {
          // Not LaTeX or already complete, break
          break;
        }
      }
      
      if (finishReason === 'MAX_TOKENS') {
        console.warn('Response still truncated after maximum continuation attempts - forcing document completion');
      }
      
      // ALWAYS ensure document ends properly, even after failed continuations
      if (responseText.includes('\\documentclass') && !responseText.includes('\\end{document}')) {
        console.log('Forcing document completion with \\end{document}');
        
        // Close any unclosed environments first
        const envStack: string[] = [];
        const beginRegex = /\\begin\{([^}]+)\}/g;
        const endRegex = /\\end\{([^}]+)\}/g;
        
        let match;
        while ((match = beginRegex.exec(responseText)) !== null) {
          envStack.push(match[1]);
        }
        while ((match = endRegex.exec(responseText)) !== null) {
          const idx = envStack.lastIndexOf(match[1]);
          if (idx !== -1) envStack.splice(idx, 1);
        }
        
        // Check if cut mid-sentence
        const lastChar = responseText.trim().slice(-1);
        const needsEllipsis = !['.', '!', '?', '}', '\n', '%'].includes(lastChar);
        if (needsEllipsis) {
          responseText += '...\n';
        }
        
        // Close unclosed environments (except 'document')
        for (let i = envStack.length - 1; i >= 0; i--) {
          if (envStack[i] !== 'document') {
            responseText += `\n\\end{${envStack[i]}}`;
          }
        }
        
        // Add final \end{document}
        responseText += '\n\n\\end{document}';
      }

      return {
        response: responseText,
        tokensUsed: totalTokens,
      };
    } catch (error) {
      console.error('Gemini chat error:', error);
      throw new Error(`Chat failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Edit a specific section of LaTeX based on instructions (with humanization)
   */
  async editSection(
    originalLatex: string,
    sectionContent: string,
    editInstruction: string
  ): Promise<{ editedSection: string; explanation: string }> {
    // Get humanization prompts
    const humanizationPrompt = getFullHumanizationPrompt('custom', editInstruction);
    const advancedHumanization = getAdvancedHumanizationPrompt();

    const prompt = `${humanizationPrompt}

${advancedHumanization}

You are editing a LaTeX document section. Here is the original section:

\`\`\`latex
${sectionContent}
\`\`\`

User's edit instruction: ${editInstruction}

CRITICAL: All text content you generate MUST follow the humanization requirements above. The output must be COMPLETELY UNDETECTABLE by AI detection tools.

Please provide:
1. The edited LaTeX section (complete replacement) - ALL TEXT MUST BE HUMANIZED
2. A brief explanation of changes made

Format your response as:
EDITED_LATEX:
[your edited LaTeX here]

EXPLANATION:
[your explanation here]`;

    try {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      // Parse the response
      const latexMatch = response.match(/EDITED_LATEX:\s*([\s\S]*?)(?=EXPLANATION:|$)/);
      const explanationMatch = response.match(/EXPLANATION:\s*([\s\S]*?)$/);

      return {
        editedSection: latexMatch ? latexMatch[1].trim() : sectionContent,
        explanation: explanationMatch ? explanationMatch[1].trim() : 'Edit applied',
      };
    } catch (error) {
      console.error('Gemini edit error:', error);
      throw new Error(`Edit failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Build the document generation prompt with humanization
   */
  private buildDocumentPrompt(
    prompt: string,
    documentType: string,
    additionalContext?: string
  ): string {
    const typeInstructions = getDocumentTypeInstructions(documentType);
    
    // Get humanization prompts (always maximum intensity)
    const humanizationPrompt = getFullHumanizationPrompt(documentType, prompt);
    const advancedHumanization = getAdvancedHumanizationPrompt();

    return `${LATEX_SYSTEM_PROMPT}

${humanizationPrompt}

${advancedHumanization}

## Document Type: ${documentType}
${typeInstructions}

## User Request:
${prompt}

${additionalContext ? `## Additional Context:\n${additionalContext}` : ''}

CRITICAL REMINDER: All text content in the LaTeX document MUST follow the humanization requirements above. The document must be COMPLETELY UNDETECTABLE by AI detection tools. Apply maximum humanization to every paragraph, every sentence, every word choice.

Please generate the complete LaTeX document now.`;
  }

  /**
   * Extract title from LaTeX document
   */
  private extractTitle(latex: string): string | null {
    const titleMatch = latex.match(/\\title\{([^}]+)\}/);
    if (!titleMatch) return null;
    
    // Clean LaTeX formatting commands from title
    let title = titleMatch[1];
    title = title.replace(/\\Huge\s*/g, '');
    title = title.replace(/\\huge\s*/g, '');
    title = title.replace(/\\LARGE\s*/g, '');
    title = title.replace(/\\Large\s*/g, '');
    title = title.replace(/\\large\s*/g, '');
    title = title.replace(/\\textbf\{([^}]*)\}/g, '$1');
    title = title.replace(/\\textit\{([^}]*)\}/g, '$1');
    title = title.replace(/\\emph\{([^}]*)\}/g, '$1');
    title = title.replace(/\\textrm\{([^}]*)\}/g, '$1');
    title = title.replace(/\\textsf\{([^}]*)\}/g, '$1');
    title = title.replace(/\\texttt\{([^}]*)\}/g, '$1');
    title = title.replace(/\\[a-zA-Z]+\s*/g, ''); // Remove remaining commands
    title = title.replace(/[{}]/g, ''); // Remove leftover braces
    title = title.trim();
    
    return title || null;
  }

  /**
   * Extract section names from LaTeX document
   */
  private extractSections(latex: string): string[] {
    const sectionRegex = /\\(?:section|chapter)\*?\{([^}]+)\}/g;
    const sections: string[] = [];
    let match;

    while ((match = sectionRegex.exec(latex)) !== null) {
      // Clean LaTeX commands from section name
      let sectionName = match[1];
      sectionName = sectionName.replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1');
      sectionName = sectionName.replace(/\\[a-zA-Z]+\s*/g, '');
      sectionName = sectionName.replace(/[{}]/g, '');
      sectionName = sectionName.trim();
      if (sectionName) {
        sections.push(sectionName);
      }
    }

    return sections;
  }

  /**
   * Extract completed sections from partial LaTeX for continuation context
   */
  private extractCompletedSections(latex: string): string[] {
    const sections: string[] = [];
    
    // Find all section/subsection headers
    const sectionRegex = /\\(section|subsection|subsubsection|chapter)\*?\{([^}]+)\}/g;
    let match;
    
    while ((match = sectionRegex.exec(latex)) !== null) {
      const type = match[1];
      let name = match[2];
      // Clean LaTeX commands from name
      name = name.replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1');
      name = name.replace(/\\[a-zA-Z]+\s*/g, '');
      name = name.replace(/[{}]/g, '').trim();
      
      if (name) {
        sections.push(`\\${type}{${name}}`);
      }
    }
    
    // Also check for abstract, introduction markers
    if (latex.includes('\\begin{abstract}')) {
      sections.unshift('Abstract');
    }
    if (latex.includes('\\maketitle')) {
      sections.unshift('Title/Author');
    }
    
    return sections;
  }

  /**
   * Get the last chunk of content for continuation context
   */
  private getLastContentChunk(latex: string, charCount: number): string {
    const trimmed = latex.trim();
    if (trimmed.length <= charCount) {
      return trimmed;
    }
    
    // Get last N characters but try to start at a word/line boundary
    let chunk = trimmed.slice(-charCount);
    
    // Try to find a good starting point (newline or sentence start)
    const newlineIdx = chunk.indexOf('\n');
    if (newlineIdx > 0 && newlineIdx < 200) {
      chunk = chunk.slice(newlineIdx + 1);
    }
    
    return chunk;
  }

  /**
   * Detect what section the document is currently in when truncated
   */
  private detectCurrentSection(latex: string): string | null {
    // Find the last section/subsection header
    const sectionRegex = /\\(section|subsection|subsubsection|chapter)\*?\{([^}]+)\}/g;
    let lastMatch: RegExpExecArray | null = null;
    let match;
    
    while ((match = sectionRegex.exec(latex)) !== null) {
      lastMatch = match;
    }
    
    if (lastMatch) {
      let name = lastMatch[2];
      name = name.replace(/\\[a-zA-Z]+\{([^}]*)\}/g, '$1');
      name = name.replace(/\\[a-zA-Z]+\s*/g, '');
      name = name.replace(/[{}]/g, '').trim();
      return name;
    }
    
    // Check for special environments
    if (latex.includes('\\begin{abstract}') && !latex.includes('\\end{abstract}')) {
      return 'Abstract';
    }
    if (latex.includes('\\begin{itemize}') && 
        latex.split('\\begin{itemize}').length > latex.split('\\end{itemize}').length) {
      return 'Itemize list';
    }
    if (latex.includes('\\begin{enumerate}') && 
        latex.split('\\begin{enumerate}').length > latex.split('\\end{enumerate}').length) {
      return 'Enumerate list';
    }
    if (latex.includes('\\begin{figure}') && 
        latex.split('\\begin{figure}').length > latex.split('\\end{figure}').length) {
      return 'Figure';
    }
    if (latex.includes('\\begin{table}') && 
        latex.split('\\begin{table}').length > latex.split('\\end{table}').length) {
      return 'Table';
    }
    if (latex.includes('\\begin{tikzpicture}') && 
        latex.split('\\begin{tikzpicture}').length > latex.split('\\end{tikzpicture}').length) {
      return 'TikZ Diagram';
    }
    
    return null;
  }

  /**
   * Clean continuation text to avoid duplicates
   */
  private cleanContinuationText(continuation: string, existingContent: string): string {
    let cleaned = continuation;
    
    // Remove markdown code blocks if present
    cleaned = cleaned.replace(/^```(?:latex)?\n?/i, '').replace(/\n?```$/i, '');
    
    // Remove any repeated documentclass or preamble
    if (existingContent.includes('\\documentclass')) {
      cleaned = cleaned.replace(/\\documentclass[^{]*\{[^}]*\}[\s\S]*?\\begin\{document\}/i, '');
    }
    
    // Remove repeated \begin{document}
    cleaned = cleaned.replace(/\\begin\{document\}/g, '');
    
    // Remove \maketitle if already present
    if (existingContent.includes('\\maketitle')) {
      cleaned = cleaned.replace(/\\maketitle/g, '');
    }
    
    return cleaned.trim();
  }

  /**
   * Smart merge of original content and continuation
   */
  private smartMerge(original: string, continuation: string): string {
    if (!continuation || continuation.trim().length === 0) {
      return original;
    }
    
    // Get the last ~200 chars of original to check for overlap
    const overlapCheckLength = 200;
    const originalEnd = original.slice(-overlapCheckLength);
    
    // Check if continuation starts with part of the original end (overlap)
    for (let i = Math.min(100, continuation.length); i >= 20; i--) {
      const continuationStart = continuation.slice(0, i);
      const overlapIdx = originalEnd.indexOf(continuationStart);
      
      if (overlapIdx !== -1) {
        // Found overlap - merge without duplication
        console.log(`Found overlap of ${i} characters, merging smartly`);
        return original.slice(0, -overlapCheckLength + overlapIdx) + continuation;
      }
    }
    
    // No significant overlap found - check if we need a newline
    const needsNewline = !original.endsWith('\n') && !continuation.startsWith('\n');
    
    return original + (needsNewline ? '\n' : '') + continuation;
  }

  /**
   * Clean up the LaTeX output
   */
  private cleanLatexOutput(latex: string): string {
    // Remove markdown code fences if present
    let cleaned = latex.replace(/^```latex\n?/i, '').replace(/\n?```$/i, '');
    cleaned = cleaned.replace(/^```\n?/, '').replace(/\n?```$/, '');

    // Trim whitespace
    cleaned = cleaned.trim();

    return cleaned;
  }
}

// Singleton instance
let geminiClient: GeminiClient | null = null;

/**
 * Get or create a singleton GeminiClient instance
 */
export function getGeminiClient(config?: GeminiConfig): GeminiClient {
  if (!geminiClient || config) {
    geminiClient = new GeminiClient(config);
  }
  return geminiClient;
}

/**
 * Helper function for simple document generation
 */
export async function generateLatexDocument(
  prompt: string,
  documentType: string = 'research-paper'
): Promise<GenerateDocumentResponse> {
  const client = getGeminiClient();
  return client.generateDocument({ prompt, documentType });
}
