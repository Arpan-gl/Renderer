/**
 * Writing Personas and Style Patterns
 * Used to create unique fingerprints and natural writing variations
 */

// Writing Personas - Rotate to create unique fingerprints
export const WRITING_PERSONAS = [
  {
    id: 'academic_senior',
    style: 'Seasoned academic with occasional verbose tendencies',
    traits: [
      'Uses parenthetical asides (like this one) frequently',
      'Occasionally starts sentences with "Indeed," or "Notably,"',
      'Prefers "whilst" over "while" sometimes',
      'Uses em-dashes liberally—often mid-sentence—for emphasis',
      'Occasionally uses semicolons where periods would suffice',
    ],
    quirks: ['Tends to over-qualify statements', 'Uses "one might argue" constructions'],
  },
  {
    id: 'pragmatic_researcher',
    style: 'Direct, no-nonsense researcher focused on clarity',
    traits: [
      'Short, punchy sentences mixed with longer explanatory ones',
      'Uses "Here," to start explanatory sentences',
      'Prefers active voice almost exclusively',
      'Uses numbered lists in prose occasionally',
      'Employs rhetorical questions sparingly',
    ],
    quirks: ['Sometimes drops articles in informal sections', 'Uses contractions in less formal parts'],
  },
  {
    id: 'methodical_analyst',
    style: 'Careful, systematic thinker who builds arguments step-by-step',
    traits: [
      'Frequently uses transition words: "Furthermore," "Moreover," "Consequently"',
      'Structures paragraphs with clear topic sentences',
      'Uses "it is worth noting" and similar hedges',
      'Prefers longer, complex sentences with multiple clauses',
      'Occasionally uses footnote-style parentheticals',
    ],
    quirks: ['Over-explains connections between ideas', 'Uses "viz." or "i.e." occasionally'],
  },
  {
    id: 'concise_expert',
    style: 'Confident expert who assumes reader knowledge',
    traits: [
      'Minimal hedging language',
      'Uses technical jargon without excessive explanation',
      'Short paragraphs, often 2-3 sentences',
      'Employs sentence fragments for emphasis. Deliberately.',
      'Uses colons to introduce: lists, examples, elaborations',
    ],
    quirks: ['Occasional one-word sentences', 'Uses "simply" and "just" frequently'],
  },
  {
    id: 'narrative_scholar',
    style: 'Storytelling approach to academic writing',
    traits: [
      'Uses anecdotal openings when appropriate',
      'Employs "Consider..." to introduce examples',
      'Mixes first person plural (we) with passive voice',
      'Uses metaphors and analogies',
      'Longer, flowing sentences with natural rhythm',
    ],
    quirks: ['Occasionally addresses reader directly', 'Uses "Imagine..." constructions'],
  },
];

// Sentence Pattern Variations - Break AI uniformity
export const SENTENCE_STARTERS = {
  continuation: [
    'Additionally,', 'Furthermore,', 'Moreover,', 'Building on this,',
    'In a similar vein,', 'Along these lines,', 'Extending this idea,',
    'Taking this further,', 'On a related note,', 'Correspondingly,',
  ],
  contrast: [
    'However,', 'Nevertheless,', 'Conversely,', 'On the other hand,',
    'That said,', 'Yet,', 'Still,', 'Even so,', 'Despite this,',
    'Notwithstanding,', 'In contrast,', 'Alternatively,',
  ],
  emphasis: [
    'Importantly,', 'Crucially,', 'Notably,', 'Significantly,',
    'It bears mentioning that', 'What stands out is that',
    'A key point here is that', 'Worth emphasizing is that',
  ],
  example: [
    'For instance,', 'For example,', 'To illustrate,', 'Consider',
    'Take, for instance,', 'As an example,', 'Case in point:',
    'To give a concrete example,', 'Illustratively,',
  ],
  conclusion: [
    'In sum,', 'To summarize,', 'Ultimately,', 'In the final analysis,',
    'All things considered,', 'Taking everything into account,',
    'When all is said and done,', 'At the end of the day,',
  ],
  qualification: [
    'It should be noted that', 'One caveat is that', 'Admittedly,',
    'To be fair,', 'Granted,', 'It must be acknowledged that',
    'With some reservations,', 'Bearing in mind that',
  ],
};

// Vocabulary Variations - Avoid repetitive word choices
export const WORD_VARIATIONS: Record<string, string[]> = {
  'important': ['crucial', 'vital', 'essential', 'significant', 'key', 'critical', 'paramount', 'pivotal'],
  'show': ['demonstrate', 'illustrate', 'reveal', 'indicate', 'exhibit', 'manifest', 'display', 'evidence'],
  'use': ['employ', 'utilize', 'apply', 'leverage', 'harness', 'make use of', 'draw upon'],
  'increase': ['grow', 'rise', 'expand', 'surge', 'climb', 'escalate', 'amplify', 'boost'],
  'decrease': ['decline', 'drop', 'fall', 'diminish', 'reduce', 'shrink', 'dwindle', 'wane'],
  'therefore': ['thus', 'hence', 'consequently', 'as a result', 'accordingly', 'so', 'ergo'],
  'however': ['nevertheless', 'nonetheless', 'yet', 'still', 'even so', 'that said', 'though'],
  'analyze': ['examine', 'investigate', 'explore', 'scrutinize', 'assess', 'evaluate', 'probe'],
  'suggest': ['indicate', 'imply', 'point to', 'hint at', 'intimate', 'propose', 'posit'],
  'method': ['approach', 'technique', 'methodology', 'procedure', 'strategy', 'framework'],
  'result': ['outcome', 'finding', 'conclusion', 'consequence', 'effect', 'upshot'],
  'problem': ['issue', 'challenge', 'difficulty', 'obstacle', 'hurdle', 'complication'],
  'develop': ['create', 'devise', 'formulate', 'construct', 'establish', 'build', 'craft'],
  'significant': ['substantial', 'considerable', 'notable', 'meaningful', 'marked', 'pronounced'],
  'provide': ['offer', 'supply', 'furnish', 'deliver', 'present', 'give', 'yield'],
  'support': ['bolster', 'reinforce', 'substantiate', 'corroborate', 'back', 'underpin'],
  'study': ['research', 'investigation', 'analysis', 'examination', 'inquiry', 'exploration'],
  'different': ['various', 'diverse', 'distinct', 'varied', 'disparate', 'assorted'],
  'main': ['primary', 'principal', 'chief', 'central', 'core', 'fundamental', 'key'],
  'large': ['substantial', 'considerable', 'extensive', 'vast', 'sizable', 'significant'],
};

// Natural Imperfections - Human writing artifacts
export const NATURAL_IMPERFECTIONS = {
  hedges: [
    'perhaps', 'possibly', 'seemingly', 'apparently', 'ostensibly',
    'to some extent', 'in a sense', 'arguably', 'presumably',
  ],
  fillers: [
    'in fact', 'actually', 'essentially', 'basically', 'indeed',
    'certainly', 'of course', 'naturally', 'clearly',
  ],
  selfCorrections: [
    '—or rather,', '—that is to say,', '—more precisely,',
    '—in other words,', '—to put it differently,',
  ],
  parentheticals: [
    '(at least in this context)', '(for the most part)', '(broadly speaking)',
    '(in most cases)', '(generally)', '(with some exceptions)',
    '(though not exclusively)', '(to varying degrees)',
  ],
  qualifiers: [
    'tends to', 'appears to', 'seems to', 'is likely to',
    'may well', 'can often', 'typically', 'generally',
  ],
};

// Burstiness Patterns - Vary sentence lengths naturally
export interface BurstinessPattern {
  name: string;
  pattern: number[]; // Relative sentence lengths (1=short, 2=medium, 3=long)
}

export const BURSTINESS_PATTERNS: BurstinessPattern[] = [
  { name: 'academic_flow', pattern: [3, 2, 1, 3, 2, 3, 1, 2] },
  { name: 'punchy_style', pattern: [1, 1, 3, 1, 2, 1, 3, 2] },
  { name: 'building_rhythm', pattern: [1, 2, 2, 3, 1, 2, 3, 3] },
  { name: 'conversational', pattern: [2, 1, 2, 3, 1, 1, 2, 3] },
  { name: 'analytical', pattern: [3, 3, 2, 1, 3, 2, 2, 1] },
];

// Statistical Fingerprint Breakers
export const PUNCTUATION_VARIATIONS = {
  // Vary em-dash usage
  emDash: ['—', ' — ', '-- ', ' -- '],
  // Vary list separators
  listSep: [', and', ', as well as', ', along with', ', plus', ', and also'],
  // Quote style variations
  quotes: ['"', "'", '``', "''"],
};
