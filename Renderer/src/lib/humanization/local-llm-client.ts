/**
 * Local LLM Client for AI Detection Bypass
 * 
 * Connects to Ollama running in Docker to rephrase sentences
 * using a different tokenizer/model for mixed patterns.
 */

export interface LocalLLMConfig {
  host: string;
  port: number;
  model: string;
  timeout: number;
}

const DEFAULT_CONFIG: LocalLLMConfig = {
  host: process.env.LOCAL_LLM_HOST || '127.0.0.1',
  port: parseInt(process.env.LOCAL_LLM_PORT || '11434'),
  model: process.env.LOCAL_LLM_MODEL || 'phi4-mini:latest', // Better instruction following
  timeout: 30000, // 30 seconds timeout
};

/**
 * Check if local LLM service is available
 */
export async function isLocalLLMAvailable(config: LocalLLMConfig = DEFAULT_CONFIG): Promise<boolean> {
  try {
    const response = await fetch(`http://${config.host}:${config.port}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Rephrase a single sentence using the local LLM
 * Returns the original sentence if LLM is unavailable or fails
 */
export async function rephraseSentence(
  sentence: string,
  config: LocalLLMConfig = DEFAULT_CONFIG
): Promise<string> {
  if (!sentence.trim()) return sentence;
  
  try {
    // Very strict prompt - forces raw output only, NO DASHES
    const prompt = `<|system|>You are a text rephraser. Output ONLY the rephrased sentence. No quotes, no explanations, no preamble. NEVER use dashes (-- or —), use commas instead.<|end|>
<|user|>Rephrase: ${sentence.trim()}<|end|>
<|assistant|>`;

    const response = await fetch(`http://${config.host}:${config.port}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        prompt,
        stream: false,
        raw: true, // Prevent Ollama from adding its own formatting
        options: {
          temperature: 0.7,
          top_p: 0.9,
          num_predict: 100, // Limit output length
          stop: ['<|end|>', '<|user|>', '\n\n'], // Stop tokens
        },
      }),
      signal: AbortSignal.timeout(config.timeout),
    });

    if (!response.ok) {
      console.warn('Local LLM request failed:', response.status);
      return sentence;
    }

    const data = await response.json();
    let rephrased = data.response?.trim() || '';
    
    // Clean up any unwanted prefixes the model might add
    rephrased = rephrased
      .replace(/^(Here is|Here's|The rephrased|Rephrased|Sure|Okay|Of course)[^:]*:\s*/i, '')
      .replace(/^["'`]|["'`]$/g, '') // Remove quotes
      .replace(/^\*\*|^\*|\*\*$|\*$/g, '') // Remove markdown bold/italic
      .trim();
    
    // CRITICAL: Remove ALL dashes from LLM output
    rephrased = rephrased
      .replace(/\s*[—–―‒⸺⸻]\s*/g, ', ')
      .replace(/[—–―‒⸺⸻]/g, ', ')
      .replace(/\s*--\s*/g, ', ');
    
    // Validate the response
    if (!rephrased || rephrased.length < 5 || rephrased.length > sentence.length * 2.5) {
      return sentence;
    }
    
    // If response contains multiple lines, take only the first
    if (rephrased.includes('\n')) {
      rephrased = rephrased.split('\n')[0].trim();
    }
    
    // Make sure it ends with proper punctuation
    if (!/[.!?]$/.test(rephrased)) {
      const originalPunctuation = sentence.match(/[.!?]$/)?.[0] || '.';
      return rephrased + originalPunctuation;
    }
    
    return rephrased;
  } catch (error) {
    console.warn('Local LLM rephrase failed:', error);
    return sentence;
  }
}

/**
 * Rephrase multiple sentences in batch
 * More efficient than calling rephraseSentence multiple times
 */
export async function rephraseSentencesBatch(
  sentences: string[],
  config: LocalLLMConfig = DEFAULT_CONFIG
): Promise<string[]> {
  // Check availability first
  const available = await isLocalLLMAvailable(config);
  if (!available) {
    console.warn('Local LLM not available, returning original sentences');
    return sentences;
  }
  
  // Process sentences (could be parallelized but keep it simple for small batches)
  const results: string[] = [];
  for (const sentence of sentences) {
    const rephrased = await rephraseSentence(sentence, config);
    results.push(rephrased);
  }
  
  return results;
}

/**
 * Apply local LLM rephrasing to a full text
 * Randomly selects sentences based on the rate
 */
export async function applyLocalLLMRephrase(
  text: string,
  rate: number = 0.2,
  config: LocalLLMConfig = DEFAULT_CONFIG
): Promise<string> {
  // Check availability first to avoid wasting time
  const available = await isLocalLLMAvailable(config);
  if (!available) {
    console.log('Local LLM not available, skipping rephrase step');
    return text;
  }
  
  // Split into sentences
  const sentenceRegex = /([^.!?]+[.!?]+)/g;
  const parts: { text: string; isSentence: boolean }[] = [];
  let lastIndex = 0;
  let match;
  
  while ((match = sentenceRegex.exec(text)) !== null) {
    // Add any text before this sentence
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), isSentence: false });
    }
    parts.push({ text: match[1], isSentence: true });
    lastIndex = match.index + match[1].length;
  }
  
  // Add remaining text
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), isSentence: false });
  }
  
  // Generate seed for deterministic selection
  const seed = generateSeed(text);
  
  // Select sentences to rephrase
  const sentencesToRephrase: { index: number; text: string }[] = [];
  
  // Patterns that indicate code/diagram content - NEVER rephrase these
  const skipPatterns = /\\|__PROTECTED__|__BYPASS_PROTECTED_|^\s*$|```|mermaid|tikz|begin\{|end\{|node\[|draw\[|\\node|\\draw|\\path|\\fill|\\coordinate|-->|==>|--|\|\||subgraph|flowchart|sequenceDiagram|classDiagram|stateDiagram|gantt|pie|graph\s+(TD|TB|BT|RL|LR)/i;
  
  parts.forEach((part, idx) => {
    if (part.isSentence) {
      // Skip very short sentences or those with code/diagram content
      if (part.text.length < 20 || skipPatterns.test(part.text)) {
        return;
      }
      if (((seed + idx * 17) % 100) < (rate * 100)) {
        sentencesToRephrase.push({ index: idx, text: part.text });
      }
    }
  });
  
  // Limit to avoid too many API calls
  const maxRephrase = Math.min(sentencesToRephrase.length, 10);
  const selected = sentencesToRephrase.slice(0, maxRephrase);
  
  // Rephrase selected sentences
  for (const item of selected) {
    const rephrased = await rephraseSentence(item.text, config);
    parts[item.index] = { text: rephrased, isSentence: true };
  }
  
  // Reconstruct text
  return parts.map(p => p.text).join('');
}

/**
 * Generate deterministic seed from text
 */
function generateSeed(text: string): number {
  let hash = 0;
  for (let i = 0; i < Math.min(text.length, 500); i++) {
    hash = ((hash << 5) - hash) + text.charCodeAt(i);
    hash = hash & hash;
  }
  return Math.abs(hash);
}

/**
 * Get available models from the local LLM
 */
export async function getAvailableModels(config: LocalLLMConfig = DEFAULT_CONFIG): Promise<string[]> {
  try {
    const response = await fetch(`http://${config.host}:${config.port}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    
    if (!response.ok) return [];
    
    const data = await response.json();
    return data.models?.map((m: { name: string }) => m.name) || [];
  } catch {
    return [];
  }
}
