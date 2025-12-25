/**
 * Text Post-Processing Functions
 * Functions to process text after generation for additional humanization
 */

import { AI_WORD_REPLACEMENTS } from './word-replacements';
import { AI_WORD_REPLACEMENTS_EXTENDED } from './word-replacements-extended';
import { AI_PHRASE_REPLACEMENTS, AI_ACTION_VERB_REPLACEMENTS } from './phrase-replacements';
import { AI_ACTION_VERB_REPLACEMENTS_MORE } from './verb-replacements';
import { generateContentSeed } from './prompt-generators';

// Combine all replacements into one map
const ALL_REPLACEMENTS: Record<string, string[]> = {
  ...AI_WORD_REPLACEMENTS,
  ...AI_WORD_REPLACEMENTS_EXTENDED,
  ...AI_PHRASE_REPLACEMENTS,
  ...AI_ACTION_VERB_REPLACEMENTS,
  ...AI_ACTION_VERB_REPLACEMENTS_MORE,
};

/**
 * Post-process text to add additional humanization layers
 * This function replaces AI-typical words with human alternatives
 * while protecting LaTeX and Mermaid syntax
 */
export function postProcessForHumanization(text: string): string {
  let processed = text;
  const seed = generateContentSeed(text);
  
  // Step 1: Extract and protect LaTeX/Mermaid/Code content - NEVER humanize these
  const protectedSections: { placeholder: string; content: string }[] = [];
  let placeholderIndex = 0;
  
  // Helper to create placeholder
  const protect = (match: string): string => {
    const placeholder = `__PROTECTED_${placeholderIndex++}__`;
    protectedSections.push({ placeholder, content: match });
    return placeholder;
  };
  
  // Protect ALL code blocks first (```anything```)
  processed = processed.replace(/```[\s\S]*?```/g, protect);
  
  // Protect LaTeX environments (\begin{...}...\end{...})
  processed = processed.replace(/\\begin\{([^}]+)\}[\s\S]*?\\end\{\1\}/g, protect);
  
  // Protect TikZ specific content (even outside environments)
  processed = processed.replace(/\\(node|draw|path|fill|coordinate|tikz|usetikzlibrary)[^;]*;/g, protect);
  
  // Protect TikZ style definitions
  processed = processed.replace(/\\tikz\w*\s*(?:\[[^\]]*\])?\s*(?:\{[^}]*\})?/g, protect);
  
  // Protect display math ($$...$$)
  processed = processed.replace(/\$\$[\s\S]*?\$\$/g, protect);
  
  // Protect inline math ($...$)
  processed = processed.replace(/\$[^$\n]+\$/g, protect);
  
  // Protect LaTeX commands with brackets and/or braces (comprehensive pattern)
  // This handles: \cmd{}, \cmd[]{}, \cmd{}{}, \cmd[]{}{}[], etc.
  processed = processed.replace(/\\[a-zA-Z@]+\*?(?:\s*(?:\[[^\]]*\]|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}))+/g, protect);
  
  // Protect remaining simple LaTeX commands (\command)
  processed = processed.replace(/\\[a-zA-Z@]+\*?/g, protect);

  // Step 2: Apply AI word replacements
  processed = replaceAIWords(processed, seed);
  
  // Step 3: Apply punctuation and style variations
  processed = applyStyleVariations(processed, seed);
  
  // Step 4: Restore protected content
  for (const { placeholder, content } of protectedSections) {
    processed = processed.replace(placeholder, content);
  }
  
  return processed;
}

/**
 * Replace AI-typical words with human alternatives
 */
function replaceAIWords(text: string, seed: number): string {
  let result = text;
  let replacementCount = 0;
  const maxReplacements = 150; // Increased limit for more thorough replacement
  
  // Sort by length (longest first) to avoid partial replacements
  const sortedWords = Object.keys(ALL_REPLACEMENTS).sort((a, b) => b.length - a.length);
  
  for (const aiWord of sortedWords) {
    if (replacementCount >= maxReplacements) break;
    
    const alternatives = ALL_REPLACEMENTS[aiWord];
    // Create case-insensitive regex that matches whole words only
    const regex = new RegExp(`\\b${escapeRegex(aiWord)}\\b`, 'gi');
    
    result = result.replace(regex, (match) => {
      replacementCount++;
      // Pick a random alternative based on seed + position
      const altIndex = (seed + replacementCount) % alternatives.length;
      const replacement = alternatives[altIndex];
      
      // Preserve original case
      if (match[0] === match[0].toUpperCase()) {
        return replacement.charAt(0).toUpperCase() + replacement.slice(1);
      }
      return replacement;
    });
  }
  
  return result;
}

/**
 * Escape special regex characters
 */
function escapeRegex(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Apply style variations for more human-like text
 */
function applyStyleVariations(text: string, seed: number): string {
  let result = text;
  
  // Remove ALL double hyphens (--) - replace with comma
  result = result.replace(/\s*--\s*/g, ', ');
  
  // Remove ALL types of dashes using Unicode escapes to avoid encoding issues
  // U+2014 Em-dash, U+2013 En-dash, U+2015 Horizontal bar, U+2012 Figure dash
  // U+2E3A Two-em dash, U+2E3B Three-em dash
  const dashPattern = /\s*[\u2014\u2013\u2015\u2012\u2E3A\u2E3B]\s*/g;
  const dashPatternNoSpace = /[\u2014\u2013\u2015\u2012\u2E3A\u2E3B]/g;
  result = result.replace(dashPattern, ', ');
  result = result.replace(dashPatternNoSpace, ', ');
  
  // Also catch any that might have been missed with literal chars
  result = result.replace(/—/g, ', ');
  result = result.replace(/–/g, ', ');
  
  // Occasionally add contractions (makes text feel more natural)
  const contractionMap: Record<string, string> = {
    'it is': "it's",
    'do not': "don't",
    'does not': "doesn't",
    'cannot': "can't",
    'will not': "won't",
    'should not': "shouldn't",
    'would not': "wouldn't",
    'could not': "couldn't",
    'is not': "isn't",
    'are not': "aren't",
    'was not': "wasn't",
    'were not': "weren't",
    'have not': "haven't",
    'has not': "hasn't",
    'had not': "hadn't",
    'that is': "that's",
    'there is': "there's",
    'here is': "here's",
    'what is': "what's",
    'who is': "who's",
    'let us': "let's",
    'I am': "I'm",
    'I have': "I've",
    'I will': "I'll",
    'I would': "I'd",
    'we are': "we're",
    'we have': "we've",
    'we will': "we'll",
    'they are': "they're",
    'they have': "they've",
    'they will': "they'll",
    'you are': "you're",
    'you have': "you've",
    'you will': "you'll",
  };
  
  // Apply contractions sparingly (about 30% of the time) to seem natural
  for (const [full, contracted] of Object.entries(contractionMap)) {
    const regex = new RegExp(`\\b${full}\\b`, 'gi');
    result = result.replace(regex, (match, offset) => {
      // Only contract sometimes, and not at the start of sentences after periods
      if ((seed + offset) % 10 < 3) {
        if (match[0] === match[0].toUpperCase()) {
          return contracted.charAt(0).toUpperCase() + contracted.slice(1);
        }
        return contracted;
      }
      return match;
    });
  }
  
  return result;
}
