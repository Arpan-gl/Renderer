# Logo Embedding Feature - Quick Test Guide

## Testing Steps

### 1. Upload a Document with Logo

Navigate to the **Convert** page (`/convert`) and:
1. Upload an image that contains a logo (e.g., university letterhead, company document)
2. The system will analyze it and detect the logo
3. You should get a success response with `hasEmbeddedImage: true`

### 2. View Generated Document

1. Go to your **Documents** page
2. Find the newly converted document
3. Click to view it in the editor

### 3. Check LaTeX Content

1. Click the **Source** tab to see the generated LaTeX
2. Look for `\includegraphics{logo.png}` commands
3. These indicate the logo was detected and included

### 4. Download PDF

1. Click **Download PDF** button
2. Wait for compilation (3-8 seconds)
3. Open the downloaded PDF
4. **Verify the logo appears in the same position as the original image**

## Expected Behavior

✅ **What Should Happen:**
- Logo is detected during image analysis
- LaTeX includes image references
- Downloaded PDF contains the logo
- Logo position matches original document
- Quality is preserved

❌ **If Logo Doesn't Appear:**
- Check image size (must be < 5MB)
- Verify image format (JPEG, PNG, WebP, GIF)
- Check if `hasEmbeddedImage` is `true` in API response
- Review database for metadata storage

## Key Indicators

### In API Response
```json
{
  "success": true,
  "hasEmbeddedImage": true,  // Should be true
  "title": "Document Title"
}
```

### In Document Metadata
Check browser console and look for metadata with:
- `sourceImageBase64` - actual image data
- `sourceImageMimeType` - image format
- `hasEmbeddedImage: true` - confirmation

### In LaTeX
Lines like:
```latex
\includegraphics[width=3cm]{logo.png}
```

## Files to Reference

- Documentation: `IMAGE_LOGO_EMBEDDING.md`
- Image Analysis Prompt: `src/app/api/convert/image-to-pdf/route.ts` (lines 100-130)
- Compilation: `src/app/api/latex/compile-with-images/route.ts`
- Download Handler: `src/app/editor/[documentId]/page.tsx` (handleDownload function)

## Example Documents to Test

1. **University Letterhead** - Has logo at top
2. **Certificate** - Contains seal/logo
3. **Official Document** - Multiple logos
4. **Scan of Receipt** - Company logo
5. **Screenshot with Logo** - Watermarks

## Debugging

### Enable Verbose Logging
Add to image-to-pdf route (line 3):
```typescript
console.log('Analysis:', analysisText);
console.log('Generated LaTeX:', cleanedLatex);
```

### Check Database
Connect to RAG database and query:
```sql
SELECT metadata FROM documents WHERE document_type = 'document-from-image' LIMIT 1;
```

### Verify Compiler
Test with manual LaTeX:
```latex
\documentclass{article}
\usepackage{graphicx}
\begin{document}
\includegraphics[width=3cm]{logo.png}
\end{document}
```

## Performance Metrics

- Image upload: < 1 second
- Gemini analysis: 2-5 seconds
- LaTeX generation: 1-2 seconds
- PDF compilation: 3-8 seconds
- **Total**: ~7-15 seconds per conversion

## Troubleshooting Checklist

- [ ] Image file size < 5MB
- [ ] Image format is supported (JPEG/PNG/WebP/GIF)
- [ ] Gemini API key configured
- [ ] Database has metadata column
- [ ] External LaTeX compiler accessible
- [ ] Base64 encoding is valid
- [ ] LaTeX syntax is correct
- [ ] Filename matches in LaTeX

## Success Criteria

✅ Test Passes When:
1. Image uploaded successfully
2. API returns `hasEmbeddedImage: true`
3. LaTeX contains `\includegraphics` commands
4. Downloaded PDF contains the logo
5. Logo appears in correct position
6. All text content is preserved
7. No compilation errors in console

## Next Steps

After confirming logo embedding works:
1. Test with various document types
2. Verify multi-image documents
3. Check performance under load
4. Test edge cases (very small/large logos)
5. Validate on different browsers
