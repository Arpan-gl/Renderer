/**
 * Humanization Prompt Generators
 * Functions to generate humanization instructions for AI prompts
 */

import {
  WRITING_PERSONAS,
  SENTENCE_STARTERS,
  NATURAL_IMPERFECTIONS,
  BURSTINESS_PATTERNS,
} from './writing-styles';

/**
 * Get a random element from an array with seeded randomness
 */
function getRandomElement<T>(arr: T[], seed?: number): T {
  const idx = seed !== undefined 
    ? Math.floor((Math.sin(seed) * 10000) % 1 * arr.length)
    : Math.floor(Math.random() * arr.length);
  return arr[Math.abs(idx) % arr.length];
}

/**
 * Generate a unique seed based on content
 */
export function generateContentSeed(content: string): number {
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash);
}

/**
 * Select a random writing persona for this generation
 */
export function selectPersona(seed?: number): typeof WRITING_PERSONAS[0] {
  return getRandomElement(WRITING_PERSONAS, seed);
}

/**
 * Generate humanization instructions for the AI prompt
 */
export function generateHumanizationPrompt(contentSeed?: string): string {
  const seed = contentSeed ? generateContentSeed(contentSeed) : Date.now();
  const persona = selectPersona(seed);
  const burstiness = getRandomElement(BURSTINESS_PATTERNS, seed + 1);
  
  // Select random sentence starters to emphasize
  const continuationStarters = getRandomElement(SENTENCE_STARTERS.continuation, seed + 2);
  const contrastStarters = getRandomElement(SENTENCE_STARTERS.contrast, seed + 3);
  const emphasisStarters = getRandomElement(SENTENCE_STARTERS.emphasis, seed + 4);
  
  // Select random imperfections to inject
  const hedges = [
    getRandomElement(NATURAL_IMPERFECTIONS.hedges, seed + 5),
    getRandomElement(NATURAL_IMPERFECTIONS.hedges, seed + 6),
  ];
  const parenthetical = getRandomElement(NATURAL_IMPERFECTIONS.parentheticals, seed + 7);
  const qualifier = getRandomElement(NATURAL_IMPERFECTIONS.qualifiers, seed + 8);

  return `
## CRITICAL: HUMANIZATION REQUIREMENTS (MANDATORY)

You MUST write in a way that is COMPLETELY UNDETECTABLE by AI detection tools. This is NON-NEGOTIABLE.

### Writing Persona for This Document
Adopt the "${persona.style}" writing style:
${persona.traits.map(t => `- ${t}`).join('\n')}

Writing quirks to incorporate:
${persona.quirks.map(q => `- ${q}`).join('\n')}

### Sentence Structure Requirements (BURSTINESS)
Follow the "${burstiness.name}" rhythm pattern. Vary sentence lengths dramatically:
- Mix very short sentences (5-10 words) with medium (15-25 words) and long (30-50 words)
- Pattern guide: ${burstiness.pattern.map(p => p === 1 ? 'SHORT' : p === 2 ? 'MEDIUM' : 'LONG').join(' → ')}
- NEVER write more than 2 sentences of similar length in a row
- Use sentence fragments occasionally for emphasis
- Include at least one very short punchy sentence per paragraph

### Vocabulary Variation (PERPLEXITY)
- NEVER use the same transitional word/phrase twice in the same section
- Rotate between these transition styles: "${continuationStarters}", "${contrastStarters}", "${emphasisStarters}"
- Use uncommon but appropriate synonyms occasionally
- Mix formal and slightly informal register within the same document

### Natural Imperfections (AUTHENTICITY)
Incorporate these elements naturally throughout:
- Hedging language: Use "${hedges[0]}" and "${hedges[1]}" occasionally
- Parenthetical asides: Include phrases like "${parenthetical}"
- Qualifiers: Use "${qualifier}" construction somewhere
- Occasional self-corrections using em-dashes
- Minor redundancies that humans naturally include

### Anti-Detection Techniques (CRITICAL)
1. **Vary paragraph lengths**: Some 2-3 sentences, others 5-7 sentences
2. **Inconsistent punctuation style**: Mix oxford comma usage, vary em-dash vs parentheses
3. **Personal touches**: Occasionally use "we" or "one" constructions
4. **Imperfect parallel structure**: Not every list needs perfect parallelism
5. **Idiomatic expressions**: Include 1-2 field-appropriate idioms or colloquialisms
6. **Rhetorical questions**: Use sparingly but effectively
7. **Incomplete thoughts refined**: Start a point, then expand with "—that is to say—"
8. **Vary formality**: Mix highly formal sentences with slightly conversational ones
9. **Contextual repetition**: Intentionally repeat a key term for emphasis, then use synonyms
10. **Deliberate minor style inconsistencies**: This mimics human editing across sessions

### Statistical Pattern Breaking
- Avoid starting more than 2 paragraphs with the same word
- Vary the position of your main clause (beginning, middle, end of sentence)
- Mix active and passive voice within sections (70% active, 30% passive)
- Include at least one sentence starting with a conjunction (And, But, Or, Yet)
- Use varied citation introduction phrases if citations are needed

### ABSOLUTE PROHIBITIONS (AI Tells to Avoid)
NEVER do these—they are AI detection red flags:
- Starting multiple sentences with "This" or "It is"
- Using "In conclusion" to start final paragraphs
- Excessive use of "Furthermore" or "Moreover"  
- Perfectly balanced paragraph lengths
- Overly smooth, uniform sentence flow
- Every sentence having similar complexity
- Robotic transition patterns
- Overuse of passive voice
- Lists that are too perfectly structured
- Generic topic sentences that could fit any paragraph

Remember: Write like a real human expert who has good days and average days, who sometimes over-explains and sometimes assumes too much, who has stylistic preferences but isn't perfectly consistent. Your writing should feel LIVED-IN, not generated.`;
}

/**
 * Generate document-type specific humanization additions
 */
export function getDocumentTypeHumanization(documentType: string): string {
  const typeSpecific: Record<string, string> = {
    'research-paper': `
### Research Paper Specific Humanization
- Include occasional academic hedging: "The data suggests..." rather than "The data proves..."
- Reference methodology choices with brief justifications humans add
- Include minor tangential observations that show deep domain knowledge
- Add occasional first-person plural ("In our analysis..." "We observe that...")
- Reference limitations naturally, not as a checklist item
- Include the kind of specific examples that show real expertise`,
    
    'report': `
### Report Specific Humanization
- Use executive-friendly language with occasional technical depth
- Include forward-looking statements with appropriate caveats
- Add context that shows understanding of business implications
- Mix high-level summaries with detailed breakdowns
- Include practical recommendations with realistic implementation notes
- Reference real-world constraints and trade-offs`,
    
    'resume': `
### Resume Specific Humanization
- Vary achievement statement structures
- Mix quantified results with qualitative descriptions  
- Include personality-revealing word choices
- Avoid buzzword clustering
- Make experience descriptions feel narrative, not templated
- Include unique project details that feel specific and real`,
    
    'slides': `
### Presentation Specific Humanization
- Vary slide density (some dense, some minimal)
- Include speaker note style casual comments
- Mix complete sentences with punchy fragments
- Add the kind of examples presenters naturally include
- Include occasional humor or memorable phrases
- Make transitions feel like natural speech patterns`,
    
    'custom': `
### General Document Humanization
- Match tone to apparent purpose
- Include domain-appropriate idioms
- Vary technical depth based on context
- Add connecting thoughts between major sections
- Include the small observations that show genuine engagement with the topic`,
  };

  return typeSpecific[documentType] || typeSpecific['custom'];
}

/**
 * Get the full humanization prompt combining base and document type
 */
export function getFullHumanizationPrompt(documentType: string, userPrompt: string): string {
  const baseHumanization = generateHumanizationPrompt(userPrompt);
  const typeHumanization = getDocumentTypeHumanization(documentType);
  
  return `${baseHumanization}
${typeHumanization}

---
REMEMBER: The above humanization requirements are MANDATORY. Every piece of text you generate must follow these guidelines. AI detection tools analyze statistical patterns, vocabulary distribution, sentence structure uniformity, and stylistic consistency. Break ALL of these patterns while maintaining high quality content.
---

`;
}
