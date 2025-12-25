# Translation Input Debug Example - Page 8

This is a sample output showing what the debug tool captures. Below are key sections from `debug_page_8.md`:

## Page Overview
```
Page Size: 612.00 × 792.00 points
Total Elements: 6
Columns: 0
```

## Context Analysis

The debug tool shows how the **Intelligent Context Manager** groups elements:

```
Segment 3 - Context Level: story
Elements: 1 elements (indices: [2])
Context Text: [paragraph] Introduction
             [paragraph] S
             [paragraph] ome hunted for sport, others for commercial reasons...
```

This tells us:
- Element 2 is treated as a "story" element (comprehensive context)
- It receives context from surrounding paragraphs
- The context includes the introduction and drop cap

## Individual Element Details

For each element, you see exactly what gets translated:

```
Element 1
Type: TextElement (paragraph)
Position: x=62.04, y=194.01, w=26.01, h=46.79
Font: LiberationSerif, 46.8pt
Alignment: h=left, v=top, spacing=1.00

Text Content:
S

Adjacent Context (for translation):
[Previous] Introduction | [Next] ome hunted for sport, others...
```

**This reveals:**
- Element 1 is a drop cap ("S")
- Large font size (46.8pt) confirms it's decorative
- The "Next" context shows it should merge with following text
- Adjacent context helps the translation API understand the relationship

## Use Cases

### 1. Debug Missing Text
If translated output is missing text, check the debug output:
- Is the text being extracted? Look for it in "Text Content"
- Is it being merged incorrectly? Check "Adjacent Context"
- Is it being skipped? Look at element ordering

### 2. Debug Incorrect Merging
If separate items are combined (like book titles in a TOC):
- Check element alignment (centered/right-aligned should stay separate)
- Look at context segments to see how elements are grouped
- Verify element types (paragraph, heading, list_item)

### 3. Debug Context Issues
If translations are inaccurate:
- Check "Context Level" - MINIMAL might lack needed context
- Review "Context Text" to ensure it's relevant
- Look at "Adjacent Context" for short elements

### 4. Debug Formatting Issues
If layout is wrong:
- Check bounding box coordinates and dimensions
- Verify font sizes and styles are correct
- Look for drop cap layouts and indentation values

## Quick Debugging Workflow

1. **Run on problem page:**
   ```powershell
   .\venv\Scripts\python.exe tools/debug_page.py 8
   ```

2. **Open `debug_page_8.md`** in your editor

3. **Scan for issues:**
   - Wrong element order? Check "Individual Elements" section
   - Missing context? Check "Intelligent Context Segments"
   - Text extraction problem? Look at "Text Content" blocks
   - Layout wrong? Check "Position" and "Font" details

4. **Compare with working page:**
   Run debug on a page that translates correctly and compare the structure

## Key Insights from Page 8

Looking at the debug output for page 8, we can see:

1. **Drop Cap Handling:** Element 1 is "S" (drop cap) followed by Element 2 "ome hunted..." 
   - The context shows they should be merged: "Some hunted..."
   - Drop cap layout ensures proper rendering

2. **Long Paragraphs:** Elements 2, 3, 4 are all long paragraphs (>100 chars)
   - They receive "story" level context (comprehensive)
   - This helps maintain coherent translation across the introduction

3. **Element Spacing:** Bounding boxes show proper vertical spacing
   - Element 0 (Introduction): y=135.20
   - Element 1 (S): y=194.01 (58.81pt gap)
   - Element 2 (paragraph): y=207.18 (72.98pt from top)

This information is invaluable for diagnosing and fixing translation issues!
