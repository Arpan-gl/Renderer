/**
 * Humanization Module - Barrel Export
 * 
 * This module provides AI detection evasion capabilities through
 * word replacements, writing style variations, prompt engineering,
 * and advanced bypass techniques (homoglyphs, whitespace, local LLM rephrasing).
 */

// Types
export * from './types';

// Word Replacement Dictionaries
export { AI_WORD_REPLACEMENTS } from './word-replacements';
export { AI_WORD_REPLACEMENTS_EXTENDED } from './word-replacements-extended';
export { AI_PHRASE_REPLACEMENTS, AI_ACTION_VERB_REPLACEMENTS } from './phrase-replacements';
export { AI_ACTION_VERB_REPLACEMENTS_MORE } from './verb-replacements';

// Writing Styles and Patterns
export {
  WRITING_PERSONAS,
  SENTENCE_STARTERS,
  WORD_VARIATIONS,
  NATURAL_IMPERFECTIONS,
  BURSTINESS_PATTERNS,
} from './writing-styles';

// Prompt Generators
export {
  generateHumanizationPrompt,
  getDocumentTypeHumanization,
  getFullHumanizationPrompt,
} from './prompt-generators';

export { getAdvancedHumanizationPrompt } from './advanced-prompt';

// Post Processing
export { postProcessForHumanization } from './post-processing';

// Advanced Bypass Techniques
export {
  applyBypassTechniques,
  getSentencesForLocalRephrase,
  DEFAULT_BYPASS_CONFIG,
  type BypassConfig,
} from './bypass-techniques';

// Local LLM Client for mixed tokenizer patterns
export {
  isLocalLLMAvailable,
  rephraseSentence,
  rephraseSentencesBatch,
  applyLocalLLMRephrase,
  getAvailableModels,
  type LocalLLMConfig,
} from './local-llm-client';
