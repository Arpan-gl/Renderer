import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getGeminiClient, type ChatMessage } from '@/lib/gemini';

export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session?.clerkUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Simple test message
    const testMessages: ChatMessage[] = [
      {
        role: 'user',
        content: 'Hello! Please respond with "AI integration is working correctly!" to confirm the connection.'
      }
    ];

    // Call Gemini API
    const gemini = getGeminiClient({ temperature: 0.1 });
    const result = await gemini.chat(testMessages);

    // Return the response
    return NextResponse.json({
      success: true,
      message: result.response,
      model: 'gemini-3-flash-preview',
      usage: { total_tokens: result.tokensUsed },
      timestamp: new Date().toISOString(),
    });

  } catch (error) {
    console.error('AI Test error:', error);
    
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString(),
    }, { status: 500 });
  }
}
