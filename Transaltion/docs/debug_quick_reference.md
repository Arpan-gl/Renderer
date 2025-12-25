# Translation Input Debug Tool - Quick Reference

## What It Does

Shows **exactly** what the translation engine sees when processing a specific page - before any translation happens.

## Quick Start

```powershell
# Debug page 6 (creates debug_page_6.md)
.\venv\Scripts\python.exe tools/debug_page.py 6

# Debug page 8 with custom output
.\venv\Scripts\python.exe tools/debug_page.py 8 my_debug.md
```

## What You Get

A markdown file with:

1. **Page Overview** - dimensions, element count
2. **Page-Level Context** - what long elements see
3. **Context Segments** - how elements are grouped
4. **Individual Elements** - each element's details:
   - Text content (before translation)
   - Position & bounding box
   - Font & alignment
   - Adjacent context
   - Drop cap info (if any)

## Common Issues & Solutions

| Problem | What to Check in Debug Output |
|---------|------------------------------|
| **Missing text in translation** | Look for the text in "Text Content" blocks. If missing, it's a parsing issue. If present but not translated, it's a translation engine issue. |
| **Separate items merged** | Check element alignment. Centered/right items should be separate. Look at "Adjacent Context" to see if elements are incorrectly grouped. |
| **Inaccurate translations** | Review "Context Level" and "Context Text". MINIMAL context might lack information. Check if adjacent elements provide proper context. |
| **Layout/formatting wrong** | Inspect bounding boxes, fonts, and drop cap layouts. Verify positions match expected layout. |
| **Text order scrambled** | Check element indices in "Individual Elements". They should follow reading order. |

## Files

- **Main Tool:** `src/debug_translation_input.py`
- **Quick Helper:** `tools/debug_page.py`
- **Documentation:** `docs/debug_tool_usage.md`
- **Example:** `docs/debug_example.md`
- **Output:** `debug_page_N.md` (where N = page number)

## Advanced Options

```powershell
# Full tool with all options
.\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf 6 \
    --output custom_debug.md \
    --no-context-manager

# Save intermediate PDFs during translation
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --debug-steps
```

Options for debug_translation_input.py:
- `--output` - Custom output file path
- `--no-context-manager` - Disable intelligent context analysis (shows fallback behavior)

Options for main.py:
- `--debug-steps` - Save intermediate PDFs to `debug_output/`:
  - `step2_structure.pdf` - After structure extraction (before translation)
  - `step3_translated.pdf` - After translation (before optimization)
- `--verbose` - Show detailed progress information
- `--show-gemini-models` - Display available Gemini models

## Tips

✅ **Do:**
- Compare working vs. broken pages
- Check context levels for accuracy issues
- Verify element ordering matches reading flow
- Look for drop cap + paragraph pairs

❌ **Don't:**
- Assume text extraction is perfect - verify in debug output
- Ignore context - it's critical for translation quality
- Skip checking alignment - it affects element grouping
- Forget about drop caps - they merge with following text
