# Document Translation Feature

This feature allows you to translate documents to different languages while preserving the original formatting.

## Overview

The translation feature integrates the PDF Translation Service with the DocuChat application, enabling users to:
- Translate any document to 12+ supported languages
- Preserve document formatting, layout, and structure
- Download the translated PDF directly
- Keep track of translated versions in the documents list

## Supported Languages

- English
- Hindi (हिंदी)
- Spanish (Español)
- French (Français)
- German (Deutsch)
- Chinese (中文)
- Japanese (日本語)
- Korean (한국어)
- Arabic (العربية)
- Portuguese (Português)
- Russian (Русский)
- Italian (Italiano)

## Setup

### 1. Environment Variables

Add the following to your `.env` file:

```env
# Translation Service URL
TRANSLATION_SERVICE_URL=http://localhost:8000

# Gemini API Key (required for translation)
GEMINI_API_KEY=your-gemini-api-key
```

### 2. Start the Translation Service

The translation service runs separately from the main app. To start it:

```bash
# From the Renderer directory
./start-translation-service.sh
```

Or manually:

```bash
cd ../Transaltion
source venv/bin/activate  # On Windows: .\venv\Scripts\Activate.ps1
python -m uvicorn src.api.app:app --host 0.0.0.0 --port 8000
```

The service will be available at:
- Web UI: http://localhost:8000/web/
- API: http://localhost:8000/translate-pdf

### 3. Verify the Service

Check that the service is running:

```bash
curl http://localhost:8000/health
```

Should return: `{"status": "ok"}`

## Usage

### From the Editor

1. Open any document in the editor
2. Click the "Translate" button in the header toolbar
3. Select the source language (default: English)
4. Select the target language
5. Click "Translate"
6. Wait for the translation to complete
7. Download the translated PDF

### From the Document Viewer

1. Open a document in the viewer (View page)
2. Click the "Translate" button
3. Follow the same steps as above

## API Endpoints

### Check Translation Service Status

```
GET /api/translate
```

Returns:
```json
{
  "healthy": true,
  "serviceUrl": "http://localhost:8000",
  "supportedLanguages": [...]
}
```

### Translate a PDF File

```
POST /api/translate
Content-Type: multipart/form-data

file: <PDF file>
targetLang: "hindi"
sourceLang: "english" (optional, default: "english")
```

### Translate a Document by ID

```
POST /api/documents/{documentId}/translate
Content-Type: application/json

{
  "targetLang": "hindi",
  "sourceLang": "english"
}
```

Returns:
```json
{
  "success": true,
  "translatedDocument": {
    "id": "...",
    "title": "Document Title (Hindi)",
    "documentType": "translated-document"
  },
  "downloadUrl": "http://localhost:8000/download-pdf-temp/...",
  "pdfBase64": "..."
}
```

## Technical Details

### Architecture

1. **Frontend Component**: `TranslateDocumentDialog` - React component with language selection UI
2. **Next.js API Routes**:
   - `/api/translate` - General PDF translation endpoint
   - `/api/documents/[id]/translate` - Document-specific translation
3. **Translation Service**: FastAPI backend that handles PDF parsing, translation, and reconstruction

### How It Works

1. User clicks "Translate" and selects target language
2. Frontend calls the document translation API
3. API generates a PDF from the document's content
4. PDF is sent to the Translation Service
5. Service extracts text while preserving layout
6. Gemini AI translates the text
7. Service reconstructs the PDF with translated text
8. Translated PDF is returned to the user
9. A new "translated document" entry is created in the database

### Caching

The translation service includes caching to avoid redundant API calls:
- Repeated translations of the same text are cached
- Cache improves performance for documents with repeated phrases

## Troubleshooting

### Translation Service Not Running

Error: "Translation service is not available"

Solution: Start the translation service with `./start-translation-service.sh`

### API Key Error

Error: "Gemini model selected but no API key provided"

Solution: Ensure `GEMINI_API_KEY` is set in both:
- Renderer's `.env` file
- Translation service's `.env` file (if separate)

### Timeout Errors

For large documents, translation may take longer. The service processes pages in parallel to improve performance.

### Font Issues

Some languages require specific fonts. The translation service handles font mapping automatically, but complex scripts (Arabic, Hindi) may have slight visual differences.
