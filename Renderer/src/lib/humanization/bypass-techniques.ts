/**
 * Advanced AI Detection Bypass Techniques
 * 
 * Implements multiple bypass strategies based on research:
 * - Zero-width character insertion (invisible but breaks tokenization)
 * - Unicode variation selectors (invisible)
 * - Soft hyphen insertion (invisible word breaks)
 * - Mixed tokenizer patterns via local LLM rephrasing
 * 
 * IMPORTANT: All techniques are INVISIBLE in rendered output
 * They only affect the underlying text data to confuse AI detectors
 */

// Zero-width characters that are invisible but break tokenization
const INVISIBLE_CHARS = {
  ZWSP: '\u200B',      // Zero-width space - breaks words for tokenizers
  ZWNJ: '\u200C',      // Zero-width non-joiner
  ZWJ: '\u200D',       // Zero-width joiner  
  WJ: '\u2060',        // Word joiner (prevents line break but tokenizers see it)
  SOFT_HYPHEN: '\u00AD', // Soft hyphen - invisible unless word breaks
};

// Unicode variation selectors - completely invisible, change nothing visually
// but create different byte sequences that confuse tokenizers
const VARIATION_SELECTORS = [
  '\uFE00', '\uFE01', '\uFE02', '\uFE03',
  '\uFE04', '\uFE05', '\uFE06', '\uFE07',
];

/**
 * Configuration for bypass techniques
 */
export interface BypassConfig {
  zeroWidthRate: number;       // Rate of zero-width char insertion between words
  softHyphenRate: number;      // Rate of soft hyphen insertion in long words
  variationSelectorRate: number; // Rate of variation selector insertion
  localLLMRephraseRate: number;  // Rate of sentences to rephrase with local LLM
}

export const DEFAULT_BYPASS_CONFIG: BypassConfig = {
  zeroWidthRate: 0.08,          // 8% of word boundaries get zero-width chars
  softHyphenRate: 0.05,         // 5% of long words get soft hyphens
  variationSelectorRate: 0.03,  // 3% of characters get variation selectors
  localLLMRephraseRate: 0.15,   // 15% of sentences rephrased by local LLM
};

/**
 * Insert zero-width space between words randomly
 * This breaks tokenization but is completely invisible
 */
function insertZeroWidthSpaces(text: string, rate: number, seed: number): string {
  // Skip if text contains placeholders - process in chunks
  const parts = text.split(/(__BYPASS_PROTECTED_\d+__)/g);
  
  return parts.map(part => {
    // Don't modify placeholders
    if (part.startsWith('__BYPASS_PROTECTED_')) {
      return part;
    }
    
    const words = part.split(/( +)/);
    let count = 0;
    
    return words.map((segment) => {
      // Only modify spaces between words
      if (segment === ' ' || segment === '  ') {
        count++;
        if (((seed + count) % 100) < (rate * 100)) {
          // Insert zero-width space in the middle of regular space
          return ' ' + INVISIBLE_CHARS.ZWSP + (segment.length > 1 ? ' ' : '');
        }
      }
      return segment;
    }).join('');
  }).join('');
}

/**
 * Insert soft hyphens into long words
 * Completely invisible unless the word needs to break at line end
 */
function insertSoftHyphens(text: string, rate: number, seed: number): string {
  // Skip placeholders
  const parts = text.split(/(__BYPASS_PROTECTED_\d+__)/g);
  
  return parts.map(part => {
    // Don't modify placeholders
    if (part.startsWith('__BYPASS_PROTECTED_')) {
      return part;
    }
    
    let count = 0;
    return part.replace(/\b([a-zA-Z]{8,})\b/g, (match, word) => {
      count++;
      if (((seed + count) % 100) < (rate * 100)) {
        // Insert soft hyphen roughly in the middle of long words
        const midPoint = Math.floor(word.length / 2);
        return word.slice(0, midPoint) + INVISIBLE_CHARS.SOFT_HYPHEN + word.slice(midPoint);
      }
      return match;
    });
  }).join('');
}

/**
 * Insert variation selectors after certain characters
 * Completely invisible but creates different byte sequences
 */
function insertVariationSelectors(text: string, rate: number, seed: number): string {
  // Skip placeholders entirely
  const parts = text.split(/(__BYPASS_PROTECTED_\d+__)/g);
  
  return parts.map(part => {
    // Don't modify placeholders at all
    if (part.startsWith('__BYPASS_PROTECTED_')) {
      return part;
    }
    
    const chars = part.split('');
    let count = 0;
    
    return chars.map((char, idx) => {
      // Only apply to regular letters, not punctuation or special chars
      if (/[a-zA-Z]/.test(char)) {
        count++;
        if (((seed + count) % 100) < (rate * 100)) {
          const selectorIdx = (seed + idx) % VARIATION_SELECTORS.length;
          return char + VARIATION_SELECTORS[selectorIdx];
        }
      }
      return char;
    }).join('');
  }).join('');
}

/**
 * Apply all bypass techniques to text
 * This should be called AFTER the main humanization
 * 
 * All techniques are INVISIBLE in rendered output
 */
export function applyBypassTechniques(
  text: string, 
  config: BypassConfig = DEFAULT_BYPASS_CONFIG
): string {
  // Generate seed from text for deterministic results
  const seed = generateSeed(text);
  
  // Step 1: Protect LaTeX/code content from any modification
  const { processed, protectedSections } = protectContent(text);
  
  // Step 2: Apply zero-width space insertion (invisible tokenizer confusion)
  let result = insertZeroWidthSpaces(processed, config.zeroWidthRate, seed);
  
  // Step 3: Apply soft hyphen insertion in long words (invisible)
  result = insertSoftHyphens(result, config.softHyphenRate, seed);
  
  // Step 4: Apply variation selectors (invisible byte sequence changes)
  result = insertVariationSelectors(result, config.variationSelectorRate, seed);
  
  // Step 5: Restore protected content
  result = restoreContent(result, protectedSections);
  
  return result;
}

/**
 * Protect LaTeX and code content from modifications
 */
function protectContent(text: string): { processed: string; protectedSections: Map<string, string> } {
  const protectedSections = new Map<string, string>();
  let processed = text;
  let idx = 0;
  
  const protect = (match: string): string => {
    const placeholder = `__BYPASS_PROTECTED_${idx++}__`;
    protectedSections.set(placeholder, match);
    return placeholder;
  };
  
  // Protect LaTeX environments first (most complex)
  processed = processed.replace(/\\begin\{([^}]+)\}[\s\S]*?\\end\{\1\}/g, protect);
  
  // Protect math mode
  processed = processed.replace(/\$\$[\s\S]*?\$\$/g, protect);
  processed = processed.replace(/\$[^$\n]+\$/g, protect);
  
  // Protect LaTeX commands with brackets and/or braces (comprehensive pattern)
  // This handles: \cmd{}, \cmd[]{}, \cmd{}{}, \cmd[]{}{}[], etc.
  // Uses a more robust pattern that handles nested braces
  processed = processed.replace(/\\[a-zA-Z@]+\*?(?:\s*(?:\[[^\]]*\]|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}))+/g, protect);
  
  // Protect TikZ style definitions (tikzstyle, tikzset, etc.)
  processed = processed.replace(/\\tikz\w*\s*(?:\[[^\]]*\])?\s*(?:\{[^}]*\})?/g, protect);
  
  // Protect simple LaTeX commands (must come after complex patterns)
  processed = processed.replace(/\\[a-zA-Z@]+\*?/g, protect);
  
  return { processed, protectedSections };
}

/**
 * Restore protected content
 */
function restoreContent(text: string, protectedSections: Map<string, string>): string {
  let result = text;
  for (const [placeholder, content] of protectedSections) {
    result = result.replace(placeholder, content);
  }
  return result;
}

/**
 * Generate a deterministic seed from text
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
 * Get sentences that should be rephrased by local LLM
 * Returns sentence indices that should be sent to the local model
 */
export function getSentencesForLocalRephrase(text: string, rate: number = 0.15): number[] {
  const sentences = text.match(/[^.!?]+[.!?]+/g) || [];
  const seed = generateSeed(text);
  const indices: number[] = [];
  
  sentences.forEach((_, idx) => {
    if (((seed + idx * 17) % 100) < (rate * 100)) {
      indices.push(idx);
    }
  });
  
  return indices;
}
