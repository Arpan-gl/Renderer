# Translation Input Debug Tool

## Overview

This tool lets you see **exactly** what the translation engine receives as input when processing a specific page. It captures all text elements, context, formatting, and metadata before translation happens.

## Purpose

Use this tool to:
- Debug translation issues on specific pages
- Understand how the context manager groups elements
- See what context is passed to the translation API
- Verify text extraction and element ordering
- Inspect formatting and layout information

## Usage

### Quick Debug (Recommended)

Use the shortcut script in the `tools/` directory for fast page debugging:

```powershell
.\venv\Scripts\python.exe tools/debug_page.py 6
```

### Full Debug Tool

To debug a specific page (e.g., page 6) with all options:

```powershell
.\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf 6
```

This creates `debug_page_6.md` with all the information.

### Custom Output File

Specify a custom output location:

```powershell
.\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf 6 --output docs/page6_debug.md
```

### Disable Context Manager Analysis

To see the fallback context extraction (without intelligent context management):

```powershell
.\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf 6 --no-context-manager
```

### Debug with Intermediate PDFs

Use the `--debug-steps` flag in the main CLI to save intermediate PDF states:

```powershell
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --debug-steps
```

This saves:
- `debug_output/step2_structure.pdf` - After structure extraction
- `debug_output/step3_translated.pdf` - After translation (before optimization)

## Output Format

The generated markdown file contains:

### 1. Page Overview
- Page dimensions
- Total element count
- Number of columns

### 2. Page-Level Context
- The full context extracted from all elements
- This is what long text elements receive as context

### 3. Intelligent Context Segments
- How the context manager groups elements
- Context level for each segment (MINIMAL, MODERATE, COMPREHENSIVE)
- Context text for each segment

### 4. Individual Elements
For each element, you'll see:
- **Element type** (TextElement, TableElement, ImageElement)
- **Position** (bounding box coordinates)
- **Font** (family, size, bold/italic)
- **Alignment** (horizontal, vertical, line spacing)
- **Text content** (the exact text that gets translated)
- **Adjacent context** (context from neighboring elements)
- **Drop cap layout** (if applicable)

### 5. Column Layout
- Column positions and element counts

## Example Workflow

1. **Identify problem page:** Notice page 6 has translation issues
2. **Run debug tool:**
   ```powershell
   .\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf 6
   ```
3. **Review output:** Open `debug_page_6.md` and examine:
   - Element ordering
   - Text content before translation
   - Context being passed to the translation API
   - Element groupings by context manager
4. **Fix issues:** Based on what you find, adjust the translation engine logic

## Common Use Cases

### Check Element Ordering
Look at the "Individual Elements" section to see if elements are in the correct order before translation.

### Verify Context Quality
Check the "Intelligent Context Segments" section to ensure elements are grouped logically and receiving appropriate context.

### Debug Missing Text
If text appears in the PDF but not in translation, check if it's being extracted correctly in the debug output.

### Inspect Formatting
Review font, alignment, and bounding box information to understand layout issues.

## Tips

- **Compare multiple pages:** Run the tool on both working and problematic pages to spot differences
- **Check context levels:** MINIMAL context might cause translation errors; COMPREHENSIVE might be overkill
- **Verify element types:** Ensure headings, paragraphs, and tables are correctly identified
- **Look for text merging:** Check if separate elements are being incorrectly combined

## Files

- **Tool:** `src/debug_translation_input.py`
- **Output:** `debug_page_N.md` (where N is the page number)
- **Dependencies:** Uses the same PDF parser and context manager as the main translation engine
