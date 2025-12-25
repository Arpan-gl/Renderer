import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getGeminiClient, type ChatMessage } from '@/lib/gemini';
import { incrementMessageCount, checkUsageLimits } from '@/lib/usage-tracking';
import { deductCredits, getUserCredits } from '@/lib/database';
import { getAdvancedHumanizationPrompt, generateHumanizationPrompt } from '@/lib/humanization';

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session?.clerkUser?.id || !session?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const userId = session.clerkUser.id;

    // Check credits first
    const currentCredits = await getUserCredits(userId);
    if (currentCredits < 1) {
      return NextResponse.json(
        {
          error: 'Insufficient credits. You need at least 1 credit to send a message.',
          code: 'INSUFFICIENT_CREDITS',
          credits: currentCredits
        },
        { status: 402 }
      );
    }

    // Check usage limits
    const usageLimits = checkUsageLimits(userId);
    if (!usageLimits.canSendMessage) {
      return NextResponse.json(
        {
          error: 'Usage limit exceeded. Please try again tomorrow or upgrade your plan.',
          code: 'USAGE_LIMIT_EXCEEDED'
        },
        { status: 429 }
      );
    }

    // Parse request body
    const body = await request.json();
    const { messages, temperature } = body;

    // Validate messages
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: 'Messages array is required and cannot be empty' },
        { status: 400 }
      );
    }

    // Validate message format
    for (const message of messages) {
      if (!message.role || !message.content) {
        return NextResponse.json(
          { error: 'Each message must have role and content' },
          { status: 400 }
        );
      }
      if (!['system', 'user', 'assistant'].includes(message.role)) {
        return NextResponse.json(
          { error: 'Message role must be system, user, or assistant' },
          { status: 400 }
        );
      }
    }

    // Deduct credits before making the API call
    const creditResult = await deductCredits(userId, 1);
    if (!creditResult.success) {
      return NextResponse.json(
        {
          error: 'Failed to deduct credits. Please try again.',
          code: 'CREDIT_DEDUCTION_FAILED',
          credits: creditResult.newBalance
        },
        { status: 402 }
      );
    }

    // Convert messages to Gemini format (system -> user, assistant -> model)
    // Inject humanization requirements into the conversation
    const humanizationContext = `${generateHumanizationPrompt(messages[messages.length - 1]?.content || '')}

${getAdvancedHumanizationPrompt()}

CRITICAL: ALL responses must follow the above humanization requirements. Your output must be COMPLETELY UNDETECTABLE by AI detection tools.

---
`;

    const geminiMessages: ChatMessage[] = messages.map((m: { role: string; content: string }, index: number) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      // Inject humanization into the first user message
      content: index === 0 && m.role !== 'assistant' 
        ? humanizationContext + m.content 
        : m.content,
    }));

    // Call Gemini API
    const gemini = getGeminiClient({ temperature: temperature || 0.7 });
    const result = await gemini.chat(geminiMessages);

    // Track usage
    incrementMessageCount(userId, result.tokensUsed);

    // Return the response with updated credits
    return NextResponse.json({
      message: { role: 'assistant', content: result.response },
      usage: { total_tokens: result.tokensUsed },
      model: 'gemini-3-flash-preview',
      credits: creditResult.newBalance,
    });

  } catch (error) {
    console.error('Chat API error:', error);
    
    if (error instanceof Error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Handle OPTIONS for CORS
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
