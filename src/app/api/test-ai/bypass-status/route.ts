import { NextRequest, NextResponse } from 'next/server';
import { 
  isLocalLLMAvailable, 
  getAvailableModels,
  rephraseSentence,
  applyBypassTechniques,
  DEFAULT_BYPASS_CONFIG,
} from '@/lib/humanization';

export const runtime = 'nodejs';

// Make this route public for testing
export const dynamic = 'force-dynamic';

/**
 * GET /api/test-ai/bypass-status
 * Check the status of the local LLM and bypass techniques (public endpoint)
 */
export async function GET() {
  try {
    const available = await isLocalLLMAvailable();
    const models = available ? await getAvailableModels() : [];
    
    return NextResponse.json({
      localLLM: {
        available,
        host: process.env.LOCAL_LLM_HOST || 'localhost',
        port: process.env.LOCAL_LLM_PORT || '11434',
        models,
        defaultModel: process.env.LOCAL_LLM_MODEL || 'qwen2:0.5b',
      },
      bypassConfig: DEFAULT_BYPASS_CONFIG,
      instructions: available 
        ? 'Local LLM is ready for mixed tokenizer rephrasing'
        : 'Start the local LLM service: cd local-llm-service && docker-compose up -d',
    });
  } catch (error) {
    return NextResponse.json({
      error: 'Failed to check status',
      details: error instanceof Error ? error.message : 'Unknown error',
    }, { status: 500 });
  }
}

/**
 * POST /api/test-ai/bypass-status
 * Test bypass techniques on sample text
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { text, testLocalLLM = false } = body;
    
    if (!text || typeof text !== 'string') {
      return NextResponse.json(
        { error: 'Missing required field: text' },
        { status: 400 }
      );
    }
    
    const results: {
      original: string;
      afterBypassTechniques: string;
      afterLocalLLM?: string;
      localLLMAvailable: boolean;
      techniquesApplied: string[];
    } = {
      original: text,
      afterBypassTechniques: '',
      localLLMAvailable: false,
      techniquesApplied: [],
    };
    
    // Apply bypass techniques (homoglyphs, whitespace, article deletion)
    results.afterBypassTechniques = applyBypassTechniques(text);
    results.techniquesApplied.push(
      'homoglyph_substitution',
      'whitespace_insertion',
      'article_deletion',
      'subtle_typos'
    );
    
    // Check local LLM availability
    results.localLLMAvailable = await isLocalLLMAvailable();
    
    // Test local LLM rephrasing if requested and available
    if (testLocalLLM && results.localLLMAvailable) {
      results.afterLocalLLM = await rephraseSentence(text);
      results.techniquesApplied.push('local_llm_rephrase');
    }
    
    return NextResponse.json(results);
  } catch (error) {
    console.error('Bypass test error:', error);
    return NextResponse.json(
      { error: 'Test failed', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
