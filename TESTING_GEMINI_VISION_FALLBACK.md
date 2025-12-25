# Testing Guide: Gemini Vision Image Detection Fallback

## Changes Made

I've implemented a Gemini Vision fallback for image detection. When Document AI fails to detect valid visual elements (logos, signatures, images), the system now:

1. **Detects images using Gemini Vision** - Uses the same Gemini model to analyze the image and detect visual elements
2. **Returns precise bounding box coordinates** - Gemini returns x%, y%, width%, height% for each element
3. **Crops detected regions** - Uses Sharp to crop the exact region from the source image
4. **Stores base64 data** - The cropped images are stored in the document metadata

## How to Test

### 1. Open the app in your browser
```
http://localhost:3000
```

### 2. Sign in with your account

### 3. Go to the Image to PDF conversion page

### 4. Upload your screenshot
Use the file: `D:\Renderer\Screenshot 2025-12-25 164215.png`

### 5. Monitor the logs

Open the terminal running `npm run dev` and look for these log messages:

```
Using Document AI for precise element extraction...
[DocumentAI] Mapped 'filled_checkbox' -> 'unknown'
[route] No valid images from Document AI - trying Gemini Vision fallback...
[gemini-vision] Detecting images with Gemini Vision...
[gemini-vision] Raw response: [{"type":"signature"...
[gemini-vision] Detected N visual elements
[gemini-vision] Element 0: signature at (x, y) size WxH
[gemini-vision] Successfully cropped element 0, base64 length: XXXXX
[route] Gemini Vision detected N visual elements with base64
[route] Using N Gemini-detected elements
[route] Total visual elements stored: N
```

### 6. View the generated PDF

After conversion, open the document in the editor and click "Compile PDF". The signature/logo should now appear in the output.

## Technical Details

### Files Modified

1. **`src/app/api/convert/image-to-pdf/route.ts`**
   - Added `detectImagesWithGemini()` function
   - Uses Gemini to detect visual elements when Document AI fails
   - Returns bounding boxes as percentages, converts to pixels
   - Crops regions using Sharp

2. **`src/lib/document-ai/types.ts`**
   - Added `EnrichedVisualElement` type with `base64`, `mimeType`, `width`, `height`
   - Added `EnrichedPageAnalysis` type for pages with enriched visual elements
   - Updated `EnrichedDocumentAnalysis` to use enriched pages

3. **`src/lib/document-ai/client.ts`**
   - Fixed `PICTURE` type mapping to use `'image'` instead of invalid `'picture'`

4. **`src/lib/document-ai/image-processing.ts`**
   - Removed `'picture'` from croppableTypes (invalid type)

### Flow

```
1. User uploads image
2. Document AI analyzes image (if configured)
3. If Document AI finds valid elements with base64 → Use them
4. If NOT → Call Gemini Vision fallback:
   a. Send image to Gemini with detection prompt
   b. Parse JSON response with bounding boxes
   c. Crop each detected region with Sharp
   d. Return array of elements with base64 data
5. Store elements in document metadata
6. LaTeX compiler receives images and embeds them
```

### Expected Output

The signature/image in your screenshot should now appear in the generated PDF, either:
- Detected by Document AI (ideal case)
- Detected by Gemini Vision fallback (when Document AI fails)
