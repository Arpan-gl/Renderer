import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDocument, updateDocument } from '@/lib/rag';
import { getGeminiClient, type ChatMessage } from '@/lib/gemini';
import { deductCredits, getUserCredits } from '@/lib/database';
import { getFullHumanizationPrompt, getAdvancedHumanizationPrompt, postProcessForHumanization } from '@/lib/humanization';

export const runtime = 'nodejs';

// POST - Edit document via AI chat
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user?.clerkUser?.id || !user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const userId = user.clerkUser.id;
    const resolvedParams = await params;
    const documentId = resolvedParams.id;

    // Get the document
    const document = await getDocument(documentId);
    if (!document) {
      return NextResponse.json(
        { error: 'Document not found' },
        { status: 404 }
      );
    }

    // Check ownership
    if (document.userId !== user.dbUser.id.toString()) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Check credits
    const currentCredits = await getUserCredits(userId);
    if (currentCredits < 2) {
      return NextResponse.json(
        {
          error: 'Insufficient credits. Document editing requires 2 credits.',
          code: 'INSUFFICIENT_CREDITS',
          credits: currentCredits
        },
        { status: 402 }
      );
    }

    // Parse request body
    const body = await request.json();
    const { instruction, chatHistory = [] } = body;

    if (!instruction || typeof instruction !== 'string') {
      return NextResponse.json(
        { error: 'Instruction is required' },
        { status: 400 }
      );
    }

    // Get humanization prompts for maximum AI detection evasion
    const humanizationPrompt = getFullHumanizationPrompt(document.documentType || 'research-paper', instruction);
    const advancedHumanization = getAdvancedHumanizationPrompt();

    // Build the system context (will be prepended to user message since Gemini doesn't have system role)
    const systemContext = `You are an expert LaTeX document editor. You will be given a LaTeX document and an instruction to modify it.

${humanizationPrompt}

${advancedHumanization}

IMPORTANT RULES:
1. Return ONLY the modified LaTeX code, nothing else
2. Keep the document structure intact unless specifically asked to change it
3. Preserve all existing content unless specifically asked to remove it
4. Make precise, targeted edits based on the instruction
5. Ensure the LaTeX compiles correctly
6. Do not add explanations or comments outside the LaTeX code
7. If adding a new section, place it in the appropriate location in the document
8. If removing content, cleanly remove it without leaving artifacts
9. ALL TEXT CONTENT MUST FOLLOW THE HUMANIZATION REQUIREMENTS ABOVE
10. Any new or modified text MUST be COMPLETELY UNDETECTABLE by AI detection tools
11. Apply maximum humanization to every edit you make

CRITICAL: The text content MUST pass AI detection tests. Follow ALL humanization rules strictly.

Current document type: ${document.documentType}
Document title: ${document.title}

---

`;

    // Build conversation with context - combine system context with first user message
    const messages: ChatMessage[] = [
      {
        role: 'user',
        content: `${systemContext}Here is my current LaTeX document:\n\n\`\`\`latex\n${document.latexContent}\n\`\`\`\n\nPlease apply this modification: ${instruction}\n\nReturn ONLY the complete modified LaTeX document.`
      }
    ];

    // Deduct credits
    const creditResult = await deductCredits(userId, 2);
    if (!creditResult.success) {
      return NextResponse.json(
        {
          error: 'Failed to deduct credits',
          code: 'CREDIT_DEDUCTION_FAILED'
        },
        { status: 402 }
      );
    }

    // Call Gemini AI with higher token limit for editing
    const gemini = getGeminiClient({ temperature: 0.3, maxOutputTokens: 65536 });
    const chatResult = await gemini.chat(messages);

    const aiResponse = chatResult.response;
    if (!aiResponse) {
      return NextResponse.json(
        { error: 'AI failed to generate response' },
        { status: 500 }
      );
    }

    // Extract LaTeX from response (handle markdown code blocks)
    let newLatexContent = aiResponse;
    
    // Remove markdown code blocks if present
    const codeBlockMatch = aiResponse.match(/```(?:latex)?\s*([\s\S]*?)```/);
    if (codeBlockMatch) {
      newLatexContent = codeBlockMatch[1].trim();
    }

    // Validate that it looks like LaTeX
    if (!newLatexContent.includes('\\documentclass') && !newLatexContent.includes('\\begin{document}')) {
      // If AI didn't return valid LaTeX, return the response as a message
      return NextResponse.json({
        success: false,
        message: aiResponse,
        credits: creditResult.newBalance
      });
    }
    
    // Ensure the document is complete (fix truncation issues)
    if (!newLatexContent.includes('\\end{document}')) {
      console.warn('Edited LaTeX is incomplete - missing \\end{document}');
      
      // Track unclosed environments
      const envStack: string[] = [];
      const beginRegex = /\\begin\{([^}]+)\}/g;
      const endRegex = /\\end\{([^}]+)\}/g;
      
      let match;
      while ((match = beginRegex.exec(newLatexContent)) !== null) {
        envStack.push(match[1]);
      }
      while ((match = endRegex.exec(newLatexContent)) !== null) {
        const idx = envStack.lastIndexOf(match[1]);
        if (idx !== -1) envStack.splice(idx, 1);
      }
      
      // Close unclosed environments (except 'document')
      for (let i = envStack.length - 1; i >= 0; i--) {
        if (envStack[i] !== 'document') {
          newLatexContent += `\n\\end{${envStack[i]}}`;
        }
      }
      
      newLatexContent += '\n\\end{document}';
    }

    // Apply post-processing humanization (word replacements, style variations)
    // This replaces AI-typical words with human alternatives while protecting LaTeX syntax
    newLatexContent = postProcessForHumanization(newLatexContent);

    // Update the document in the database
    await updateDocument(documentId, newLatexContent);

    // Fetch the updated document
    const updatedDocument = await getDocument(documentId);

    return NextResponse.json({
      success: true,
      document: updatedDocument,
      message: 'Document updated successfully',
      credits: creditResult.newBalance
    });

  } catch (error) {
    console.error('Document edit error:', error);
    return NextResponse.json(
      { error: 'Failed to edit document' },
      { status: 500 }
    );
  }
}
