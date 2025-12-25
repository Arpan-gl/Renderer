import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserByClerkId, deductCredits } from '@/lib/database';
import { getGeminiClient } from '@/lib/gemini';
import { createDocument, indexDocument } from '@/lib/rag';
import { 
  getFullHumanizationPrompt, 
  getAdvancedHumanizationPrompt, 
  postProcessForHumanization,
  applyBypassTechniques,
  applyLocalLLMRephrase,
  isLocalLLMAvailable,
} from '@/lib/humanization';

export const runtime = 'nodejs';

// Cost per document generation (in credits)
const GENERATION_COST = 5;

/**
 * Final safety cleanup to remove ANY remaining dashes from text content
 * This runs after all other processing as a guaranteed final pass
 */
function finalDashCleanup(text: string): string {
  // Protect LaTeX commands and environments
  const protectedSections: { placeholder: string; content: string }[] = [];
  let idx = 0;
  let processed = text;
  
  // Protect LaTeX environments
  processed = processed.replace(/\\begin\{([^}]+)\}[\s\S]*?\\end\{\1\}/g, (match) => {
    const placeholder = `__DASH_PROTECTED_${idx++}__`;
    protectedSections.push({ placeholder, content: match });
    return placeholder;
  });
  
  // Protect LaTeX commands with arguments
  processed = processed.replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?(?:\{[^}]*\})+/g, (match) => {
    const placeholder = `__DASH_PROTECTED_${idx++}__`;
    protectedSections.push({ placeholder, content: match });
    return placeholder;
  });
  
  // Remove ALL dashes using Unicode escapes - this is the final safety net
  // U+2014 Em-dash, U+2013 En-dash, U+2015 Horizontal bar, U+2012 Figure dash
  const dashPattern = /\s*[\u2014\u2013\u2015\u2012\u2E3A\u2E3B]\s*/g;
  const dashPatternNoSpace = /[\u2014\u2013\u2015\u2012\u2E3A\u2E3B]/g;
  processed = processed.replace(dashPattern, ', ');
  processed = processed.replace(dashPatternNoSpace, ', ');
  processed = processed.replace(/\s*--\s*/g, ', ');
  
  // Also try with literal characters as backup
  processed = processed.replace(/—/g, ', ');
  processed = processed.replace(/–/g, ', ');
  
  // Restore protected content
  for (const { placeholder, content } of protectedSections) {
    processed = processed.replace(placeholder, content);
  }
  
  return processed;
}

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const user = await getCurrentUser();
    if (!user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized - Please sign in to generate documents' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { prompt, documentType } = body;

    if (!prompt || typeof prompt !== 'string') {
      return NextResponse.json(
        { error: 'Missing required field: prompt' },
        { status: 400 }
      );
    }

    // Check user credits
    const clerkId = user.clerkUser.id;
    const currentCredits = await getUserByClerkId(clerkId);
    
    if (!currentCredits || currentCredits.credits < GENERATION_COST) {
      return NextResponse.json(
        { 
          error: 'Insufficient credits',
          required: GENERATION_COST,
          current: currentCredits?.credits || 0
        },
        { status: 402 }
      );
    }

    // Deduct credits
    const creditResult = await deductCredits(clerkId, GENERATION_COST);
    if (!creditResult.success) {
      return NextResponse.json(
        { error: 'Failed to deduct credits' },
        { status: 500 }
      );
    }

    try {
      // Generate LaTeX using Gemini with maximum humanization
      const geminiClient = getGeminiClient();
      
      // Get humanization prompts for maximum AI detection evasion
      const humanizationPrompt = getFullHumanizationPrompt(documentType || 'research-paper', prompt);
      const advancedHumanization = getAdvancedHumanizationPrompt();

      const systemPrompt = `You are an expert LaTeX document generator. Generate a complete, well-formatted LaTeX document based on the user's request.

${humanizationPrompt}

${advancedHumanization}

Document type: ${documentType || 'research-paper'}

Requirements:
1. Generate ONLY valid LaTeX code
2. Include all necessary packages
3. Use appropriate document class
4. Include proper sections and formatting
5. Make it professional and well-structured
6. ALL TEXT CONTENT MUST FOLLOW THE HUMANIZATION REQUIREMENTS ABOVE
7. The document must be COMPLETELY UNDETECTABLE by ANY AI detection tool
8. Apply maximum humanization to every paragraph, sentence, and word choice
9. AUTOMATICALLY include TikZ diagrams wherever they would help explain concepts:
   - Flowcharts for processes/algorithms (use shapes.geometric, arrows libraries)
   - Sequence diagrams for interactions
   - Block diagrams for architecture
   - Use \\usepackage{tikz} and \\usetikzlibrary{shapes.geometric, arrows, positioning}

IMPORTANT FOR LONG DOCUMENTS:
- Structure your document with clear sections
- Ensure each section is complete before moving to the next
- If the document is very long, prioritize completing the main content
- Always end with \\end{document} - never leave the document incomplete

CRITICAL: Use TikZ for ALL diagrams - TikZ renders natively in LaTeX. NEVER use Mermaid.
CRITICAL: The text content MUST pass AI detection tests. Follow ALL humanization rules strictly.
CRITICAL: ALWAYS complete the document with \\end{document} at the end.

Respond with ONLY the LaTeX code, no explanations.`;

      const result = await geminiClient.chat(
        [{ role: 'user', content: prompt }],
        systemPrompt
      );

      let latexContent = result.response;
      
      // Clean up the response if it contains markdown code blocks
      if (latexContent.includes('```latex')) {
        latexContent = latexContent.replace(/```latex\n?/g, '').replace(/```\n?/g, '');
      } else if (latexContent.includes('```')) {
        latexContent = latexContent.replace(/```\n?/g, '');
      }

      // Validate LaTeX completeness and repair if needed
      if (!latexContent.includes('\\end{document}')) {
        console.warn('Generated LaTeX is incomplete - missing \\end{document}');
        
        // Track all environments that need closing
        const envStack: string[] = [];
        const beginRegex = /\\begin\{([^}]+)\}/g;
        const endRegex = /\\end\{([^}]+)\}/g;
        
        // Find all \begin{...}
        let match;
        const begins: { env: string; index: number }[] = [];
        while ((match = beginRegex.exec(latexContent)) !== null) {
          begins.push({ env: match[1], index: match.index });
        }
        
        // Find all \end{...}
        const ends: { env: string; index: number }[] = [];
        while ((match = endRegex.exec(latexContent)) !== null) {
          ends.push({ env: match[1], index: match.index });
        }
        
        // Build stack of unclosed environments
        for (const begin of begins) {
          envStack.push(begin.env);
        }
        for (const end of ends) {
          const idx = envStack.lastIndexOf(end.env);
          if (idx !== -1) envStack.splice(idx, 1);
        }
        
        // Check if document was cut mid-sentence/word and add ellipsis note
        const lastChar = latexContent.trim().slice(-1);
        const needsLineBreak = !['.', '!', '?', '}', '\n'].includes(lastChar);
        if (needsLineBreak) {
          latexContent += '...\n\n% Note: Document generation was truncated. Consider regenerating with a shorter prompt or splitting into multiple documents.\n';
        }
        
        // Close unclosed environments in reverse order (innermost first)
        for (let i = envStack.length - 1; i >= 0; i--) {
          // Skip 'document' - we'll add it at the end
          if (envStack[i] !== 'document') {
            latexContent += `\n\\end{${envStack[i]}}`;
          }
        }
        
        // Ensure document ends properly
        if (!latexContent.includes('\\end{document}')) {
          latexContent += '\n\n\\end{document}';
        }
      }

      // Apply post-processing humanization (word replacements, style variations)
      // This replaces AI-typical words with human alternatives while protecting LaTeX syntax
      latexContent = postProcessForHumanization(latexContent);

      // DISABLED: Local LLM rephrasing was causing broken text and layout issues
      // The invisible bypass techniques are sufficient for AI detection evasion
      // without risking text corruption from a smaller model
      /*
      const llmAvailable = await isLocalLLMAvailable();
      if (llmAvailable) {
        console.log('Local LLM available - applying mixed tokenizer rephrasing');
        latexContent = await applyLocalLLMRephrase(latexContent, 0.15);
        latexContent = postProcessForHumanization(latexContent);
      }
      */

      // Apply advanced bypass techniques (invisible Unicode chars)
      // These break tokenization patterns used by AI detectors
      latexContent = applyBypassTechniques(latexContent);
      
      // Final cleanup: ensure NO dashes remain anywhere in text content
      // This is a safety net in case any slipped through
      latexContent = finalDashCleanup(latexContent);

      // Extract title from the generated LaTeX
      const titleMatch = latexContent.match(/\\title\{([^}]+)\}/);
      const title = titleMatch ? titleMatch[1] : 'Untitled Document';

      // Create document in database
      const document = await createDocument({
        userId: user.dbUser.id,
        title,
        documentType: documentType || 'research-paper',
        latexContent,
        prompt,
      });

      // Index document for RAG search (async, don't wait)
      indexDocument(document.id, latexContent).catch(err => {
        console.error('RAG indexing error:', err);
      });

      return NextResponse.json({
        success: true,
        documentId: document.id,
        title: document.title,
        creditsRemaining: creditResult.newBalance,
      });

    } catch (error) {
      console.error('Generation error:', error);
      
      // Refund credits on error
      const { addCredits } = await import('@/lib/database');
      await addCredits(user.dbUser.id, GENERATION_COST);
      
      return NextResponse.json(
        { 
          error: 'Failed to generate document',
          details: error instanceof Error ? error.message : 'Unknown error'
        },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error('API error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
