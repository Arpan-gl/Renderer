# Context Classification and Management Guide

## Overview

The Translation Service uses a sophisticated multi-level context management system that intelligently determines what context to provide for each text element during translation. This guide explains all context types, classification logic, and decision-making processes.

**Visual Diagrams Available:**
- [Context Decision Flow](diagrams/context_decision_flow.svg) - Complete decision tree
- [Element Classification](diagrams/element_classification.svg) - Classification system
- [Context Assembly](diagrams/context_assembly.svg) - How context is built
- [Complete Example](diagrams/complete_example.svg) - Real-world example

---

## Table of Contents

1. [Context Levels](#context-levels)
2. [Element Classification](#element-classification)
3. [Decision Flow](#decision-flow)
4. [Context Assembly](#context-assembly)
5. [Structural Analysis](#structural-analysis)
6. [Examples](#examples)

---

## Context Levels

The system uses **6 different context levels**, each optimized for different types of content:

### 1. MINIMAL Context
**No extra context provided**

- **Triggers**: 
  - Very short text (< 30 characters)
  - Labels, figure numbers, page numbers
  
- **Rationale**: Short text doesn't benefit from context and translates faster without it

- **Example**:
  ```
  Text: "Fig 1."
  Length: 6 chars
  Context: (none)
  ```

### 2. ADJACENT Context
**Surrounding elements only (1 before + 1 after)**

- **Triggers**:
  - Standalone elements (tables, captions, footers, headers)
  - Elements that don't belong to larger narratives
  
- **Context Provided**: 
  - Up to 200 chars from previous element
  - Up to 200 chars from next element
  
- **Rationale**: These elements need local context but not full page/section context

- **Example**:
  ```
  Current: "See Table 3 for details"
  Context: "[Before] The analysis shows... | [After] As shown in the table..."
  ```

### 3. PARAGRAPH Context
**Current paragraph with adjacent elements**

- **Triggers**:
  - Medium text (30-150 characters)
  - Standard paragraphs
  
- **Context Provided**:
  - Adjacent elements (before/after)
  - Element type hint (`[Type: paragraph]`)
  
- **Rationale**: Standard paragraphs benefit from knowing what comes before/after

- **Example**:
  ```
  Text: "This introduction covers key concepts."
  Context: "[Before] Chapter 1 | [After] First, we examine... | [Type: paragraph]"
  ```

### 4. SECTION Context
**All text between heading boundaries**

- **Triggers**:
  - Headings (always use section context regardless of length)
  - Long text (150-300 characters) that's not part of a story
  - Isolated longer paragraphs
  
- **Context Provided**:
  - All elements in the section (from one heading to the next)
  - Summarization if section > 2000 chars
  
- **Rationale**: Longer text needs broader context to maintain coherence within its section

- **Example**:
  ```
  Section boundary: [Heading 1] ... elements ... [Heading 2]
  Context: "[heading] Chapter 1: Introduction [paragraph] This chapter... [paragraph] We will explore..."
  ```

### 5. STORY Context
**Full narrative arc between major titles**

- **Triggers**:
  - Very long text (300+ characters) in multi-paragraph narratives
  - Elements that are part of a continuous story (3+ narrative paragraphs)
  - Story must have substantial content (multiple long paragraphs or very long total)
  
- **Context Provided**:
  - Complete story from title to title
  - Summary (first/middle/last sentences) if > 2000 chars
  - Recent context (last 1000 chars) before current element
  
- **Rationale**: Narrative continuity requires understanding the full story arc

- **Example**:
  ```
  Story: [Title] "The Adventure Begins"
         [Paragraph 1] "Once upon a time..." (350 chars)
         [Paragraph 2] "The hero traveled..." (280 chars)
         [Paragraph 3] "Finally, after many months..." (320 chars)
  
  Context for Paragraph 3:
    Summary: "Once upon a time... [...] The hero traveled... [...] Finally, after..."
    Recent: "[paragraph] The hero traveled through dark forests..."
  ```

### 6. PAGE Context
**Entire page context (fallback)**

- **Triggers**:
  - Unknown element types
  - Special cases requiring maximum context
  
- **Context Provided**:
  - All text on the page (limited to 3000 chars)
  
- **Rationale**: Maximum context when element type is unknown

---

## Element Classification

Before context determination, elements are classified into types:

### Text Element Types

1. **`drop_cap`** - Decorative first letter
   - Single character
   - Font size ≥ 1.8× average
   - Used to start paragraphs in literary texts

2. **`toc_entry`** - Table of Contents / Index entry
   - Short lines (< 60 chars)
   - Sequential similar lines
   - Contains page numbers or dots
   - Multiple capitalized words
   - **NEVER justified or merged**

3. **`author_attribution`** - Author/credit line
   - Starts with "By", "—", "Author:", etc.
   - Very short (< 60 chars, ≤ 8 words)
   - **NEVER justified**

4. **`heading`** - Section/chapter heading
   - Font size ≥ 1.2× average OR
   - Bold font + size ≥ average + short (< 100 chars)
   - **Always uses SECTION context**

5. **`list_item`** - List element
   - Starts with bullet/number marker
   - Indented relative to surrounding text
   - Can be merged if part of continuous list

6. **`paragraph`** - Standard body text
   - Default classification
   - Can be justified if long enough
   - Can be merged with adjacent paragraphs

### Structural Elements

- **Tables**: Always use ADJACENT context
- **Images**: No translation needed
- **Headers/Footers**: ADJACENT context only

---

## Decision Flow

![Context Decision Flow](diagrams/context_decision_flow.svg)

**[View Full Decision Flow Diagram](diagrams/context_decision_flow.svg)**

### Step-by-Step Classification Process

```
1. Is element type 'drop_cap'?
   YES → Skip translation, merge with next paragraph
   NO → Continue

2. Is element type 'heading'?
   YES → Use SECTION context (override length checks)
   NO → Continue

3. Check text length:
   
   < 30 chars?
   YES → MINIMAL context
   NO → Continue
   
   Is element type in {table, caption, footer, header}?
   YES → ADJACENT context
   NO → Continue
   
   < 150 chars?
   YES → PARAGRAPH context
   NO → Continue
   
   < 300 chars?
   YES → Check if part of story:
         - In multi-paragraph narrative (3+ elements)?
         - Story has substantial content?
         YES → STORY context
         NO → SECTION context
   NO → Continue
   
   ≥ 300 chars?
   YES → Check if part of story:
         - In multi-paragraph narrative (3+ elements)?
         YES → STORY context
         NO → SECTION context
```

---

## Context Assembly

### Section Detection

Sections are bounded by headings:

```
Page Elements:
├─ [heading] Chapter 1        ┐
├─ [paragraph] Introduction   │ Section 1
├─ [paragraph] Background     │
├─ [heading] Chapter 2        ├┐
├─ [paragraph] Methods        │ Section 2
└─ [paragraph] Results        ┘
```

**Algorithm**:
1. Sort elements by vertical position (top to bottom)
2. Identify all heading elements
3. Create sections between consecutive headings
4. Each section contains all elements from one heading to the next

### Story Detection

Stories are continuous narratives between major titles:

**Major Title Criteria**:
- Element type = 'heading'
- Font is bold
- Text length < 100 chars
- Breaking a previous narrative sequence

**Story Criteria**:
- 3+ consecutive narrative elements (paragraphs/lists)
- Between major titles
- Substantial content (multiple long paragraphs)

```
Page Elements:
├─ [heading, bold] "The Quest" ────┐
├─ [paragraph] "Once upon..."      │
├─ [paragraph] "The hero..."       │ Story 1
├─ [paragraph] "After months..."   │
├─ [heading, bold] "The Return" ───┼─┐
├─ [paragraph] "Upon arriving..."  │  Story 2
└─ [paragraph] "Finally..."        ┘
```

### Context Summarization

For long contexts (> 2000 chars):

**Extractive Summarization**:
1. Split text into sentences
2. Select key sentences:
   - First sentence (topic introduction)
   - Middle sentences (1/3 and 2/3 positions)
   - Last sentence (conclusion)
3. Join with `[...]` separator
4. Limit to 500 chars

**Recent Context** (for STORY level):
- Include last 1000 chars before current element
- Provides immediate context while keeping summary concise

---

## Structural Analysis

### Column Detection

Multi-column layouts are detected by analyzing horizontal distribution:

```
Page Layout:
┌─────────────────────────────────────┐
│  Column 1          Column 2         │
│  ┌──────────┐     ┌──────────┐     │
│  │ Text A   │     │ Text D   │     │
│  │ Text B   │     │ Text E   │     │
│  │ Text C   │     │ Text F   │     │
│  └──────────┘     └──────────┘     │
└─────────────────────────────────────┘
```

**Algorithm**:
1. Sort elements by x-coordinate
2. Detect gaps > 30pt between elements
3. Group elements into columns
4. Each column is processed independently

### Alignment Detection

**Geometric Analysis** (no reliance on page padding):

```
Page Width: 595pt
Element: x=50, width=495

Left margin:  50pt
Right margin: 50pt (595 - 545)
Content:      83% of page width
Margin diff:  0pt (perfectly balanced)

Decision:
- Margins balanced (diff ≤ 2pt) ✓
- Content < 80.5% width ✓
→ Classification: CENTER
```

**Detection Rules**:

1. **CENTER**:
   - Margin diff ≤ 1% of page width
   - Content < 80.5% width OR (content ≥ 80.5% AND margins > 70pt)
   - Both margins significant (> 10pt)

2. **JUSTIFY**:
   - Content ≥ 70% width
   - Multiple words (> 5)
   - Margins balanced (diff ≤ 5pt)
   - NOT standard body text pattern (40-60pt margins + 70-85% width)

3. **RIGHT**:
   - Right margin ≤ 15pt
   - Left margin > right margin + 25pt

4. **LEFT** (default):
   - Everything else
   - Near left edge
   - Asymmetric margins favoring left

---

## Examples

### Example 1: Book Chapter Translation

**Input Structure**:
```
[heading, bold] "CHAPTER 1: THE BEGINNING" (27 chars)
[paragraph] "In the ancient kingdom..." (320 chars)
[paragraph] "The young prince..." (280 chars)
[paragraph] "One fateful day..." (350 chars)
```

**Context Classification**:

1. **Heading**:
   - Type: `heading`
   - Length: 27 chars
   - **Override**: Headings always use SECTION
   - Context Level: **SECTION**
   - Context: All paragraphs in section

2. **Paragraph 1** (320 chars):
   - Type: `paragraph`
   - Length: 320 chars (≥ 300)
   - Check story: YES (3+ narrative paragraphs)
   - Context Level: **STORY**
   - Context: Full story with summary

3. **Paragraph 2** (280 chars):
   - Type: `paragraph`
   - Length: 280 chars (150-300)
   - Check story: YES (part of same story)
   - Context Level: **STORY**
   - Context: Full story + recent context

4. **Paragraph 3** (350 chars):
   - Type: `paragraph`
   - Length: 350 chars (≥ 300)
   - Check story: YES (part of same story)
   - Context Level: **STORY**
   - Context: Full story + recent context

### Example 2: Table of Contents

**Input Structure**:
```
[toc_entry] "Contents"
[toc_entry] "Chapter 1 ............ 5"
[toc_entry] "Chapter 2 ........... 12"
[toc_entry] "Chapter 3 ........... 24"
```

**Context Classification**:

Each entry:
- Type: `toc_entry`
- **Special Rule**: TOC entries are NEVER justified
- **Special Rule**: TOC entries are NEVER merged
- Context Level: **MINIMAL** or **ADJACENT**
- Each line translated independently
- Alignment: LEFT or CENTER (never JUSTIFY)

### Example 3: Mixed Content Page

**Input Structure**:
```
[heading] "Introduction" (13 chars)
[paragraph] "This section covers..." (45 chars)
[table] "Data Summary" (3×3 table)
[paragraph] "As shown above..." (35 chars)
[author_attribution] "By John Doe" (11 chars)
```

**Context Classification**:

1. **Heading** → SECTION context (all elements in section)
2. **Paragraph 1** (45 chars) → PARAGRAPH context (adjacent elements)
3. **Table** → ADJACENT context (before/after elements only)
4. **Paragraph 2** (35 chars) → PARAGRAPH context (adjacent elements)
5. **Author** → MINIMAL context (never justified)

---

## Performance Characteristics

### Context Level Impact

| Level | Avg. Context Size | Translation Speed | Quality Gain |
|-------|------------------|-------------------|--------------|
| MINIMAL | 0 chars | 100% (baseline) | N/A |
| ADJACENT | 200-400 chars | 95% | +5% |
| PARAGRAPH | 300-600 chars | 92% | +10% |
| SECTION | 1000-3000 chars | 88% | +15% |
| STORY | 2000-4000 chars | 85% | +20% |
| PAGE | 2000-3000 chars | 88% | +12% |

### Classification Overhead

- **Structure Extraction**: ~50ms per page
- **Context Analysis**: ~20ms per page
- **Section Detection**: ~10ms per page
- **Story Detection**: ~15ms per page
- **Total Overhead**: ~95ms per page

**Net Benefit**: Despite overhead, 30-50% of elements use MINIMAL/ADJACENT context, resulting in overall speed improvement.

---

## Configuration

### Customizing Thresholds

Edit `src/context_manager.py`:

```python
@dataclass
class ContextStrategy:
    # Character thresholds
    SHORT_TEXT_THRESHOLD = 30      # MINIMAL threshold
    MEDIUM_TEXT_THRESHOLD = 150    # PARAGRAPH threshold
    LONG_TEXT_THRESHOLD = 300      # STORY check threshold
    
    # Context limits
    MAX_CONTEXT_LENGTH = 3000      # Maximum before truncation
    SUMMARY_TRIGGER_LENGTH = 2000  # When to summarize
```

### Customizing Element Classification

Edit `src/structure_extractor.py`:

```python
class StructureExtractor:
    # Classification thresholds
    HEADING_SIZE_MULTIPLIER = 1.2   # Heading size threshold
    LIST_INDENT_THRESHOLD = 20      # List indent (points)
    ALIGNMENT_TOLERANCE = 5         # Alignment detection (points)
```

---

## Troubleshooting

### Issue: Elements merged incorrectly

**Symptom**: TOC entries or author names merged into one paragraph

**Solution**: Check element classification:
```python
# In structure_extractor.py, verify:
- _is_toc_or_index_entry() detection
- _is_author_attribution() detection
```

### Issue: Wrong context level used

**Symptom**: Short text getting too much context, or long text too little

**Solution**: Check thresholds in `ContextStrategy`:
```python
# Adjust these values:
SHORT_TEXT_THRESHOLD = 30
MEDIUM_TEXT_THRESHOLD = 150
LONG_TEXT_THRESHOLD = 300
```

### Issue: Justification applied to centered text

**Symptom**: Book titles or headings are stretched/justified

**Solution**: Verify alignment detection in `_detect_horizontal_alignment()`:
- Check margin balance calculation
- Verify content width ratio
- Ensure special elements (headings, TOC) are excluded

---

## Future Enhancements

1. **LLM-based Summarization**: Replace extractive summarization with abstractive
2. **Multi-page Story Tracking**: Extend story detection across page boundaries
3. **Domain-specific Strategies**: Custom context for technical, literary, academic docs
4. **Adaptive Thresholds**: Learn optimal thresholds from document type
5. **Batch Translation**: Optimize story/section contexts for batch API calls (experimental `--enable-gemini-batching`)
6. **Additional Languages**: Extend language configs for German, French, Spanish, etc.

---

## Debugging Context Issues

Use these tools to debug context classification problems:

```powershell
# Quick debug - see what context each element receives
.\venv\Scripts\python.exe tools/debug_page.py <page_number>

# Full debug with output file
.\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf <page> --output debug.md

# Save intermediate PDFs to inspect structure extraction
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --debug-steps

# Disable intelligent context to compare results
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --simple-context
```

---

## See Also

- [Intelligent Context Management](intelligent_context_management.md) - User guide
- [Architecture](architecture.md) - System design overview
- [Text Justification](../tests/test_justification.py) - Justification tests
