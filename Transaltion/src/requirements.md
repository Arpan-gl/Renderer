# Translation Service - Component Requirements

## Overview

This document details the component-level dependencies and integration requirements for the PDF Structure-Preserving Translation Service.

## Core Dependencies

### PDF Processing
| Package | Purpose | Min Version |
|---------|---------|-------------|
| `PyMuPDF` (fitz) | PDF parsing, optimization, link restoration | 1.23.0 |
| `pypdf` | PDF text extraction fallback | 3.0.0 |
| `reportlab` | PDF generation and reconstruction | 4.0.0 |
| `pikepdf` | PDF compression utilities | 8.0.0 |

### Text Processing
| Package | Purpose | Min Version |
|---------|---------|-------------|
| `uharfbuzz` | Complex script shaping (Hindi matras) | 0.37.0 |
| `fonttools` | Font metrics and glyph extraction | 4.40.0 |
| `freetype-py` | Font rendering and path extraction | 2.4.0 |

### Translation
| Package | Purpose | Min Version |
|---------|---------|-------------|
| `google-generativeai` | Gemini API client | 0.5.0 |
| `requests` | Ollama HTTP client | 2.31.0 |

### Web Interface
| Package | Purpose | Min Version |
|---------|---------|-------------|
| `fastapi` | REST API framework | 0.100.0 |
| `uvicorn` | ASGI server | 0.23.0 |
| `python-multipart` | File upload handling | 0.0.6 |
| `python-docx` | DOCX processing (legacy) | 0.8.11 |

### Utilities
| Package | Purpose | Min Version |
|---------|---------|-------------|
| `python-dotenv` | Environment variable loading | 1.0.0 |
| `tqdm` | Progress bars | 4.65.0 |
| `psutil` | Memory monitoring (benchmarking) | 5.9.0 |

## Optional Dependencies

### GPU Acceleration
```bash
# For CUDA 12.1 support
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121
```

### System Tools
- **Ghostscript** - Optional post-processing for rendering fixes (`--ghostscript` flag)
- **Tesseract OCR** - Optional for scanned PDF handling

## Module Integration Map

```
┌─────────────────────────────────────────────────────────────┐
│                        main.py                               │
│                    (CLI Entry Point)                         │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
┌───────────────┐   ┌─────────────────┐   ┌────────────────┐
│  pdf_parser   │   │ model_selector  │   │  benchmarking  │
│  (PyMuPDF)    │   │ (google-genai)  │   │   (psutil)     │
└───────────────┘   └─────────────────┘   └────────────────┘
        │                     │
        ▼                     ▼
┌───────────────┐   ┌─────────────────┐
│  structure_   │   │ gemini_client   │
│  extractor    │   │ (API calls)     │
└───────────────┘   └─────────────────┘
        │                     │
        ▼                     ▼
┌───────────────┐   ┌─────────────────┐
│   context_    │   │  translation_   │
│   manager     │   │    engine       │
└───────────────┘   └─────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
┌───────────────┐   ┌─────────────────┐   ┌────────────────┐
│ font_manager  │   │  text_shaper    │   │ text_renderer  │
│ (fonttools)   │   │  (uharfbuzz)    │   │ (reportlab)    │
└───────────────┘   └─────────────────┘   └────────────────┘
        │                     │                     │
        └─────────────────────┼─────────────────────┘
                              ▼
                    ┌─────────────────┐
                    │ pdf_reconstructor│
                    │  (reportlab)    │
                    └─────────────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │  pdf_optimizer  │
                    │   (PyMuPDF)     │
                    └─────────────────┘
```

## Language Module Structure

```
languages/
├── base.py          → Abstract LanguageConfig
├── registry.py      → LanguageRegistry with alias resolution
├── orchestrator.py  → Single entry point
├── english/
│   ├── config.py    → EnglishConfig
│   ├── fonts.py     → Standard + fallback fonts
│   └── prompts.py   → Translation instructions
├── hindi/
│   ├── config.py    → HindiConfig (requires_shaping=True)
│   ├── fonts.py     → Devanagari fonts
│   ├── prompts.py   → Hindi-specific instructions
│   ├── text_processing.py → Number mapping, validation
│   └── transliteration.py → Script conversion utilities
└── german/          → Placeholder for future
```

## API Integration Requirements

### Gemini API
- API key via `GEMINI_API_KEY` environment variable or `--api-key` flag
- Supports dynamic model discovery via `model_selector.py`
- Default model: `gemini-2.5-flash`
- Optional batch mode: `--enable-gemini-batching`

### Ollama
- Local server at `http://localhost:11434` (configurable via `--ollama-url`)
- Default model: `gemma3:latest`
- No API key required

## FastAPI Endpoints

See [`docs/fastapi_endpoints.md`](../docs/fastapi_endpoints.md) for complete API reference.

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/translate-pdf` | POST | Structure-preserving PDF translation |
| `/translate` | POST | Legacy DOCX translation |
| `/download-pdf-temp/{token}` | GET | Download translated PDF |
| `/download/{filename}` | GET | Download translated DOCX |
| `/summarize-pdf` | POST | PDF summarization |
| `/summarize-docx` | POST | DOCX summarization |
| `/api/tts` | POST | Text-to-speech generation |
| `/clear-cache` | POST | Clear translation cache |
| `/health` | GET | Health check |

## Configuration Files

| File | Purpose |
|------|---------|
| `.env` | Environment variables (API keys) |
| `requirements.txt` | Python package dependencies |
| `config/fonts/` | Bundled font files |
| `.github/copilot-instructions.md` | Development guidelines |

## Testing Requirements

```powershell
# Run all tests
.\venv\Scripts\python.exe -m pytest tests/ -v

# Run specific test suites
.\venv\Scripts\python.exe -m pytest tests/test_justification.py -v
.\venv\Scripts\python.exe -m pytest tests/test_context_manager.py -v
.\venv\Scripts\python.exe -m pytest tests/test_number_mapping.py -v
.\venv\Scripts\python.exe -m pytest tests/test_structure_extractor.py -v
```

## Docker Requirements

The `Dockerfile` provides a containerized deployment:
- Base: Debian slim
- System packages: HarfBuzz, font libraries
- Entry point: FastAPI via uvicorn
- Exposed port: 8000

```bash
docker build -t translation-service .
docker run --rm -p 8000:8000 translation-service
```