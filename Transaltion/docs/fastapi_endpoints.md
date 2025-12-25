# FastAPI Endpoint Reference

Here’s the HTTP surface area I actually ship to other developers. PDF ➜ PDF translation is still the primary flow, but the legacy DOCX translator, summarizers, cache controls, and TTS hook are now back behind FastAPI as well.

> **Base URL**: `http://<host>:8000`
>
> Hitting `/web/` serves the bundled console if I include it in the image. Otherwise I point teammates to whatever SPA we deploy separately.

---

## Health & Entry Points

| Method | Path      | What it’s for |
| ------ | --------- | ------------- |
| GET    | `/health` | Lightweight liveness check that returns `{ "status": "ok" }`. I use it for k8s probes and smoke tests. |
| GET    | `/`       | Serves `web/index.html` when it exists; otherwise just returns `{ "status": "ok" }`. Handy sanity check in a browser. |

## PDF Translation Flow

| Method | Path                        | Notes for teammates |
| ------ | --------------------------- | ------------------- |
| POST   | `/translate-pdf`            | Accepts a `multipart/form-data` payload with: `file` (PDF), `targetLang`, `sourceLang`, `model` (`gemini` defaulting to Gemini 2.5 Flash or `ollama`), optional `ollamaModel`, `ollamaUrl`, `apiKey`, `pages`, `noTextLayer`, `noOptimize`, `simpleContext`, `verbose`, plus the performance knobs `parallelPages` and `maxWorkers`. The response is newline-delimited JSON (`text/event-stream`). Each chunk includes `progress`, `status`, `message`, plus cache stats when available. When the translation is done you’ll see a `downloadUrl`. |
| GET    | `/download-pdf-temp/{token}` | Streams the translated PDF referenced by that `downloadUrl`. Tokens expire roughly 30 minutes after creation or immediately after download. |

### `/translate-pdf` form fields

| Field | Required | Type | What it controls |
| ----- | -------- | ---- | ---------------- |
| `file` | ✅ | File upload | The source PDF to translate. Max size ~16 MB per current server limit. |
| `targetLang` | ✅ | string | ISO-ish target language label the CLI understands (e.g., `hindi`, `english`). |
| `sourceLang` | ✅ | string | Source language hint; defaults to `english` but can be adjusted for better shaping/justification. |
| `model` | ✅ | string | Chooses translator backend: `gemini` (default, Gemini 2.5 Flash cloud connector with dynamic model discovery) or `ollama` (local Gemma). |
| `ollamaModel` | optional | string | Specific Ollama model tag (`gemma3:latest` etc.). Ignored unless `model=ollama`. |
| `ollamaUrl` | optional | string | Base URL of the Ollama daemon. Defaults to `http://localhost:11434`. |
| `apiKey` | optional | string | Gemini API key when `model=gemini` (default). Required unless the server already has `GEMINI_API_KEY` set. |
| `pages` | optional | string | Page selection syntax like `1,3,5-8`. Blank = translate entire document. Validation errors return HTTP 400. |
| `noTextLayer` | optional | boolean (`true` / `false`) | Disable invisible text layer (reduces file size by ~30% but text won't be selectable). Default `false`. |
| `noOptimize` | optional | boolean | Skips the post-translation PDF optimization pass. Default `false`. |
| `simpleContext` | optional | boolean | Bypasses the intelligent context engine for faster but less aware translations. Default `false`. |
| `verbose` | optional | boolean | Enables extra logging downstream so you get more chatty progress updates. Default `false`. |
| `parallelPages` | optional | boolean | Enables page-level parallel translation. Default `true`. Set to `false` if you need strictly sequential processing (e.g., strict rate limits). |
| `maxWorkers` | optional | integer | Caps the number of worker threads the CLI will use for translation (default `10`, max `64`). |

Every field is submitted via `multipart/form-data`; booleans accept checkbox semantics (`on`, `true`, `1`). The endpoint replies with `text/event-stream` where each line is a JSON blob containing `progress`, `status`, `message`, `apiCalls`, `cached`, and eventually `downloadUrl`.

### `/download-pdf-temp/{token}` path params

| Parameter | Required | Type | Purpose |
| --------- | -------- | ---- | ------- |
| `token` | ✅ | string | The opaque token emitted in the final `/translate-pdf` payload. Valid for roughly 30 minutes or until it’s redeemed once. |

Response is the translated PDF with `Content-Disposition: attachment; filename="translated_<original>.pdf"` and `Content-Type: application/pdf`.

## DOCX Translation Flow

| Method | Path           | Notes |
| ------ | -------------- | ----- |
| POST   | `/translate`   | Legacy DOCX translator resurrected behind SSE. Accepts DOCX uploads directly or PDFs that are auto-converted to DOCX using pdf2docx. Streams the same progress payload (plus optional on-the-fly summaries) and returns a `downloadUrl` pointing to `/download/{filename}`. |
| GET    | `/download/{filename}` | Serves DOCX downloads staged by `/translate`. Files are stored under `uploads/download_<filename>.docx` and deleted automatically after download or periodic cleanup. |

### `/translate` form fields

| Field | Required | Type | What it controls |
| ----- | -------- | ---- | ---------------- |
| `file` | ✅ | File upload | DOCX (preferred) or PDF (auto converted). Same 16 MB limit as the PDF endpoint. |
| `targetLang` | ✅ | string | Target language forwarded to the legacy translator and optional summary generator. |
| `engine` | ✅ | string | Translation backend. `gemini` reuses your API key, `groq` remains optional if you wire keys into the legacy module. |
| `generateSummary` | optional | boolean | When `true`, the server runs `SummaryClient` against the translated DOCX and includes the text in the final SSE payload. |
| `firstPageOnly` | optional | boolean | When uploading a PDF, toggle this to translate only page 1 before conversion. |
| `pdfEngine` | optional | string | Currently `pdf2docx` only. Left for compatibility with the old UI. |
| `tone` | optional | string | Legacy tone hint forwarded to `translate_docx_advanced`. Defaults to `professional`. |
| `max_total_chars` | optional | integer string | Hard limit for total characters translated (server defaults to 5 000). Useful for trial tiers. |

Final payload mirrors the PDF flow (`progress`, `status`, `message`, `downloadUrl`, `summary`). Use `/download/{filename}` to fetch the translated DOCX.

## Summaries, exports, and utilities

| Method | Path | Purpose |
| ------ | ---- | ------- |
| POST | `/summarize-docx` | Upload a DOCX, receive SSE updates, and retrieve a Gemini summary inline in the payload. Useful for quickly reviewing large translated docs. |
| POST | `/summarize-pdf` | Same summarizer but runs `SummaryClient.summarize_pdf` after extracting text with PyPDF2. |
| POST | `/export-summary` | Provide `{ "summary": "..." }` and get a DOCX download containing that text so reviewers can annotate offline. |
| POST | `/clear-cache` | Flushes the in-memory cache maintained by the legacy DOCX translator. Handy whenever you change connectors or need deterministic test runs. |
| POST | `/api/tts` | Accepts `voiceName`, `emotion`, and `content`, then uses Gemini TTS to return a WAV stream for quick narration previews. |

Each summarization endpoint emits the same SSE envelope (`progress`, `status`, `message`, `summary`). `/api/tts` responds immediately with `audio/wav` while logging usage metadata if `GEMINI_USAGE_LOG` is configured.

## Static Assets (Optional)

| Method | Path   | Description |
| ------ | ------ | ----------- |
| GET    | `/web/*` | The FastAPI `StaticFiles` mount. If I package the frontend with the backend, teammates can open `http://<host>:8000/web/` and use the drag-and-drop console. Feel free to ignore it if you deploy a separate UI. |

---

### Streaming Cheat Sheet

- Expect `text/event-stream` with newline-delimited JSON. In browsers I read via `ReadableStream`/`fetch`; in Python I iterate over `response.iter_lines()`.
- Each payload may include:
  - `progress` (0‑100) and `status` describing the current stage.
  - `message` strings that mirror the server logs.
  - `apiCalls` / `cached` counters when cache data is available.
  - `downloadUrl` once the PDF is staged for pickup.

  ### Profiling & tuning

  - For latency investigations (e.g., "first 10 pages take ~1 minute"), run `src/profile_translation.py` with the same `--pages` selection your API call used and capture a summary JSON: `.\venv\Scripts\python.exe src/profile_translation.py samples/input.pdf profiling/output.pdf --target-lang hindi --pages 1-10 --max-iterations 1 --summary-json profiling/summary-first-10.json`.
  - Compare `component_timings.translation` vs parsing/reconstruction to identify the dominant stage. Use `--simple-context`, `--no-text-layer`, or `--no-optimize` in separate runs to see the impact of those switches without touching the API surface.
  - For debugging specific page issues, use the debug tools: `.\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf 6 --output debug_page_6.md`
  - Use `--debug-steps` CLI flag to save intermediate PDFs during structure extraction and translation phases.
  - Use `--show-gemini-models` to see available Gemini models and their capabilities before translation.

### Auth & CORS

- There’s no auth baked in. I usually lock things down at the ingress or service mesh layer. Add API keys, JWT, or whatever scheme you prefer if this sits on the public internet.
- CORS currently allows `*`. For a separate frontend, edit `allow_origins` in `src/api/app.py` so only your UI origin can talk to the API.
