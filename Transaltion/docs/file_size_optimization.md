# PDF File Size Optimization

## Overview

The translation service generates high-quality PDFs with proper Hindi text rendering using glyphs. However, this can result in large file sizes due to:

1. **Glyph outlines** - Vector paths for each character (needed for proper matra rendering)
2. **Invisible text layer** - Stretched text for selection/copy functionality
3. **Uncompressed content streams** - Raw PDF content without compression
4. **Unoptimized images** - Full-resolution images without compression

## Optimization Solutions

### 1. Automatic PDF Optimization (Default)

The service now automatically optimizes PDFs after generation using PyMuPDF:

```bash
# Default behavior - automatic optimization
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi
```

**Optimization includes:**
- ✅ **Stream compression** - Deflate compression for content streams
- ✅ **Image recompression** - JPEG compression at 85% quality
- ✅ **Garbage collection** - Remove unused objects (level 4)
- ✅ **Object deduplication** - Merge duplicate font/image objects

**Expected reduction:** 30-40% file size reduction

### 2. Disable Text Layer for Maximum Compression

For maximum file size reduction, disable the invisible text layer:

```bash
# Smaller files, but text won't be selectable
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf \
    --target-lang hindi \
    --no-text-layer
```

**Trade-offs:**
- ✅ **Smaller file size** - Additional 20-30% reduction
- ❌ **No text selection** - Can't copy/paste text from PDF
- ❌ **No text search** - Can't search within PDF
- ✅ **Visual quality unchanged** - Still renders perfectly

### 3. Skip Optimization (Testing Only)

For debugging or when optimization causes issues:

```bash
# Skip optimization step
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf \
    --target-lang hindi \
    --no-optimize
```

## File Size Comparison

Example results for a 10-page Hindi translation:

| Configuration | File Size | Reduction | Text Selectable |
|---------------|-----------|-----------|-----------------|
| No optimization | 3.73 MB | 0% | ✅ Yes |
| With optimization (default) | 2.28 MB | 38.9% | ✅ Yes |
| No text layer + optimization | ~1.5 MB | ~60% | ❌ No |

## Technical Details

### Why Do We Need Glyphs?

Hindi text uses **matras** (diacritical marks) that combine with consonants. Standard PDF text rendering often misaligns these marks. By rendering glyphs as vector paths, we ensure perfect positioning.

### Why Add Invisible Text?

Without a text layer, PDFs would:
- Not allow text selection/copying
- Not be searchable
- Not work with screen readers

The invisible text layer adds ~30-40% to file size but enables these features.

### Optimization Process

**Step 1: PDF Generation**
```
For each text element:
  1. Shape text with HarfBuzz (get glyph positions)
  2. Draw invisible text layer (stretched to match glyphs)
  3. Draw visible glyph outlines (vector paths)
```

**Step 2: PDF Optimization**
```
1. Compress all content streams (deflate)
2. Recompress images (JPEG 85%)
3. Remove unused objects (garbage collection)
4. Deduplicate repeated objects
5. Clean and sanitize streams
```

## Command Reference

### Basic Usage (Recommended)
```bash
# Default - automatic optimization, text layer enabled
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi
```

### Maximum Compression
```bash
# Smallest file size - no text layer
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf \
    --target-lang hindi \
    --no-text-layer
```

### Testing/Debugging
```bash
# No optimization - largest file size
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf \
    --target-lang hindi \
    --no-optimize
```

### Standalone Optimization
```bash
# Optimize existing PDF
.\venv\Scripts\python.exe -c "from src.pdf_optimizer import optimize_pdf; \
    optimize_pdf('input.pdf', 'output.pdf', verbose=True)"
```

## Optimization Script

Use the standalone optimizer for existing PDFs:

```bash
# Test optimization on a PDF
.\venv\Scripts\python.exe test_optimizer.py path/to/file.pdf
```

## Performance Notes

- **Optimization time:** ~1-2 seconds per page
- **CPU usage:** Moderate (compression is CPU-intensive)
- **Memory usage:** ~50-100MB per page (temporary buffers)
- **Quality impact:** Negligible (JPEG 85% is high quality)

## Recommendations

### For Distribution
Use default settings (automatic optimization + text layer):
```bash
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi
```
**Good balance of size and functionality**

### For Print Only
If PDF is only for printing (no digital interaction):
```bash
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf \
    --target-lang hindi \
    --no-text-layer
```
**Maximum quality, minimum size**

### For Archival
If preserving original quality is critical:
```bash
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf \
    --target-lang hindi \
    --no-optimize
```
**Largest size, no compression artifacts**

### For Fixing Rendering Issues
If you have rendering artifacts, use Ghostscript post-processing:
```bash
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf \
    --target-lang hindi \
    --ghostscript
```
**Requires Ghostscript to be installed on your system**

## Troubleshooting

### PDF is still too large

1. **Check image count:**
   ```bash
   .\venv\Scripts\python.exe -c "from src.pdf_optimizer import PDFOptimizer; \
       print(PDFOptimizer().analyze_size('output.pdf'))"
   ```

2. **Try aggressive image compression:**
   Modify `src/main.py` and change `image_quality=85` to `image_quality=70`

3. **Disable text layer:**
   Use `--no-text-layer` flag

### Optimization fails

1. **Try without image compression:**
   Modify `src/main.py` and set `compress_images=False`

2. **Lower garbage collection:**
   Change `garbage_collect=4` to `garbage_collect=2`

### Text not selectable

This is expected if:
- You used `--no-text-layer` flag
- Check if text layer is enabled in your command

## Implementation Files

- `src/pdf_optimizer.py` - PDF optimization implementation
- `src/text_shaper.py` - Glyph rendering and invisible text layer
- `src/text_renderer.py` - Text rendering coordinator
- `test_optimizer.py` - Standalone optimization testing script

## Future Improvements

Potential enhancements for even better optimization:

1. **Font subsetting** - Only embed used glyphs (not full fonts)
2. **Glyph caching** - Reuse identical glyph paths across pages
3. **Adaptive text layer** - Only add text layer where needed
4. **Progressive optimization** - Balance size vs quality based on page count
