import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserByClerkId, deductCredits } from '@/lib/database';
import { getDocument, searchChunks, buildContextFromChunks } from '@/lib/rag';
import { getGeminiClient } from '@/lib/gemini';

export const runtime = 'nodejs';

// Cost per chat message (in credits)
const CHAT_COST = 1;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Check authentication
    const user = await getCurrentUser();
    if (!user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized - Please sign in to chat with documents' },
        { status: 401 }
      );
    }

    const resolvedParams = await params;
    const documentId = resolvedParams.id;

    // Get document and verify ownership
    const document = await getDocument(documentId);
    if (!document) {
      return NextResponse.json(
        { error: 'Document not found' },
        { status: 404 }
      );
    }

    if (document.userId !== user.dbUser.id.toString()) {
      return NextResponse.json(
        { error: 'Forbidden - You do not have access to this document' },
        { status: 403 }
      );
    }

    // Parse request body
    const body = await request.json();
    const { message, chatHistory } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { error: 'Missing required field: message' },
        { status: 400 }
      );
    }

    // Check user credits
    const clerkId = user.clerkUser.id;
    const currentCredits = await getUserByClerkId(clerkId);
    
    if (!currentCredits || currentCredits.credits < CHAT_COST) {
      return NextResponse.json(
        { 
          error: 'Insufficient credits',
          required: CHAT_COST,
          current: currentCredits?.credits || 0
        },
        { status: 402 }
      );
    }

    // Deduct credits
    const creditResult = await deductCredits(clerkId, CHAT_COST);
    if (!creditResult.success) {
      return NextResponse.json(
        { error: 'Failed to deduct credits' },
        { status: 500 }
      );
    }

    try {
      // Search for relevant chunks using RAG
      const relevantChunks = await searchChunks(
        documentId,
        message,
        5, // top 5 chunks
        0.5 // similarity threshold
      );

      // Build context from chunks
      const context = buildContextFromChunks(relevantChunks);

      // Prepare chat history
      const chatMessages = chatHistory || [];
      chatMessages.push({
        role: 'user',
        content: message,
      });

      // Generate response using Gemini with RAG context
      const geminiClient = getGeminiClient();
      const chatResult = await geminiClient.chat(
        chatMessages,
        context || undefined
      );

      // Add assistant response to history
      chatMessages.push({
        role: 'model',
        content: chatResult.response,
      });

      return NextResponse.json({
        response: chatResult.response,
        relevantChunks: relevantChunks.map(chunk => ({
          content: chunk.content.substring(0, 200) + '...',
          sectionPath: chunk.sectionPath,
          similarity: chunk.similarity,
        })),
        chatHistory: chatMessages,
        creditsRemaining: creditResult.newBalance,
      });
    } catch (error) {
      console.error('Chat error:', error);
      
      // Refund credits on error
      const { addCredits } = await import('@/lib/database');
      await addCredits(user.dbUser.id, CHAT_COST);
      
      return NextResponse.json(
        { 
          error: 'Failed to generate chat response',
          details: error instanceof Error ? error.message : 'Unknown error'
        },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error('Chat API error:', error);
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}


