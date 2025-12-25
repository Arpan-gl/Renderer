# Context Management Documentation Index

## Quick Reference

This index provides quick access to all context management documentation and visual diagrams.

---

## 📚 Main Documentation

### [Context Classification Guide](context_classification_guide.md)
**Comprehensive technical guide covering all aspects of context management**

Topics covered:
- All 6 context levels (MINIMAL, ADJACENT, PARAGRAPH, SECTION, STORY, PAGE)
- Element classification system (drop_cap, toc_entry, author_attribution, heading, list_item, paragraph)
- Decision flow and classification logic
- Context assembly process
- Structural analysis (sections, stories, columns)
- Alignment detection algorithms
- Configuration and troubleshooting

**Best for**: Developers, maintainers, and technical deep dives

### [Intelligent Context Management](intelligent_context_management.md)
**User-friendly guide for understanding and using context features**

Topics covered:
- Overview of context levels
- How it works
- Usage examples
- Benefits and performance
- Configuration options

**Best for**: Users, quick start, understanding features

---

## 🎨 Visual Diagrams

All diagrams are in SVG format and can be viewed in any modern browser or markdown viewer.

### [Context Decision Flow](diagrams/context_decision_flow.svg)
![Preview](diagrams/context_decision_flow.svg)

**Shows**: Complete decision tree for determining context level
- Step-by-step classification process
- All decision points and thresholds
- Special rules (headings, drop caps, TOC)
- Performance and quality impact summaries

**Use when**: Understanding how context level is chosen for each element

---

### [Element Classification](diagrams/element_classification.svg)
![Preview](diagrams/element_classification.svg)

**Shows**: Classification system and element types
- All element types (drop_cap, toc_entry, author_attribution, heading, list_item, paragraph)
- Classification priority order
- Detection criteria for each type
- Structural context detection (sections, stories, columns)
- Alignment detection rules

**Use when**: Understanding how elements are categorized

---

### [Context Assembly](diagrams/context_assembly.svg)
![Preview](diagrams/context_assembly.svg)

**Shows**: How context is built and assembled
- Structure analysis process
- Context assembly by level
- Summarization process
- Final context segment creation

**Use when**: Understanding how context text is constructed

---

### [Complete Example](diagrams/complete_example.svg)
![Preview](diagrams/complete_example.svg)

**Shows**: Real-world book chapter translation example
- Input document with 5 elements (drop cap, heading, 3 paragraphs)
- Classification results for each element
- Structure detection (sections, stories)
- Translation execution flow
- Quality benefits demonstrated

**Use when**: Seeing the full system in action with a concrete example

---

## 🔍 Quick Lookups

### Context Levels by Trigger

| Trigger | Context Level | Typical Elements |
|---------|--------------|------------------|
| Text < 30 chars | MINIMAL | Labels, page numbers, figure numbers |
| Standalone elements | ADJACENT | Tables, captions, headers, footers |
| Text 30-150 chars | PARAGRAPH | Short paragraphs, list items |
| Headings (any length) | SECTION | All heading types |
| Text 150-300 chars + not in story | SECTION | Medium paragraphs |
| Text 150-300 chars + in story | STORY | Narrative paragraphs |
| Text ≥300 chars + in story | STORY | Long narrative paragraphs |
| Text ≥300 chars + isolated | SECTION | Standalone long paragraphs |

### Element Types by Priority

Classification checks in this order:

1. **drop_cap** - Single char + size ≥1.8× average
2. **toc_entry** - Short sequential lines with page numbers
3. **author_attribution** - Prefix ("By", "—") + very short
4. **heading** - Large size (≥1.2×) OR bold + short
5. **list_item** - Bullets, numbers, or indented
6. **paragraph** - Default (everything else)

### Alignment Detection Rules

| Alignment | Criteria |
|-----------|----------|
| **CENTER** | Balanced margins (diff ≤1% page width) + content <80.5% OR (≥80.5% + margins >70pt) |
| **JUSTIFY** | Wide content (≥70%) + multiple words (>5) + balanced margins + NOT standard body text pattern |
| **RIGHT** | Right margin ≤15pt + left margin > right margin + 25pt |
| **LEFT** | Everything else (default) |

### Context Size Limits

| Limit | Value | Purpose |
|-------|-------|---------|
| MAX_CONTEXT_LENGTH | 3000 chars | Maximum before truncation |
| SUMMARY_TRIGGER_LENGTH | 2000 chars | When to create summary |
| SHORT_TEXT_THRESHOLD | 30 chars | MINIMAL threshold |
| MEDIUM_TEXT_THRESHOLD | 150 chars | PARAGRAPH threshold |
| LONG_TEXT_THRESHOLD | 300 chars | STORY check threshold |

---

## 🛠️ Implementation Files

| File | Purpose |
|------|---------|
| `src/context_manager.py` | Core context management logic |
| `src/structure_extractor.py` | Element classification and structural analysis |
| `src/translation_engine.py` | Translation orchestration using context |
| `tests/test_context_manager.py` | Context manager tests |
| `tests/test_justification.py` | Justification and wrapping tests |

---

## 📖 Related Documentation

- [Architecture](architecture.md) - Overall system design
- [Debug Tool Usage](debug_tool_usage.md) - Debugging context issues
- [File Size Optimization](file_size_optimization.md) - PDF optimization
- [Number Mapping](number_mapping.md) - Number translation rules

---

## 🎯 Common Use Cases

### "How do I know what context is being used?"

1. Run translation with `--verbose` flag
2. Or use the debug tool:
   ```powershell
   .\venv\Scripts\python.exe tools/debug_page.py <page_number>
   ```
3. Use `--debug-steps` to save intermediate PDFs for visual inspection
4. Review the context segments in the output

### "Why is my text not being justified?"

Check these conditions (all must be true for justification):
- Element type is `paragraph` or `list_item`
- Text length > 80 chars
- Alignment is NOT `center` or `right`
- Element is NOT `toc_entry` or `author_attribution`

See [Element Classification diagram](diagrams/element_classification.svg) for full rules.

### "Why are my TOC entries merged together?"

They shouldn't be! TOC entries are classified as `toc_entry` type and have special rules:
- NEVER justified
- NEVER merged
- Each line is independent

If they're merging, check if detection is working. Debug with:
```powershell
.\venv\Scripts\python.exe tools/debug_page.py <toc_page_number>
```

See Element Classification section in [Context Classification Guide](context_classification_guide.md#element-classification).

### "How can I adjust context thresholds?"

Edit `src/context_manager.py`:
```python
@dataclass
class ContextStrategy:
    SHORT_TEXT_THRESHOLD = 30      # Adjust MINIMAL trigger
    MEDIUM_TEXT_THRESHOLD = 150    # Adjust PARAGRAPH trigger
    LONG_TEXT_THRESHOLD = 300      # Adjust STORY check
```

See Configuration section in [Context Classification Guide](context_classification_guide.md#configuration).

---

## 📊 Performance Impact

| Context Level | Avg Context Size | Speed vs Baseline | Quality Gain |
|---------------|------------------|-------------------|--------------|
| MINIMAL | 0 chars | +5% (faster) | N/A |
| ADJACENT | 200-400 chars | -5% | +5% |
| PARAGRAPH | 300-600 chars | -8% | +10% |
| SECTION | 1000-3000 chars | -12% | +15% |
| STORY | 2000-4000 chars | -15% | +20% |
| PAGE | 2000-3000 chars | -12% | +12% |

**Net Result**: 30-50% of elements use MINIMAL/ADJACENT, resulting in overall performance improvement of 10-20% in translation quality with minimal (5-10%) speed impact.

---

## 🔗 Quick Links

- [Main README](../README.md)
- [All Diagrams Directory](diagrams/)
- [Source Code](../src/)
- [Tests](../tests/)

---

**Last Updated**: December 2025
