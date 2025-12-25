# Translation Service – Structure-Preserving PDF Localization

Deliver multilingual PDFs that retain every detail of the source artifact—layout, hierarchy, hyperlinks, imagery, and typography—while meeting the expectations of enterprise localization teams. This service ingests a source document, models its structure, orchestrates translation through your preferred connector, and reconstructs an output PDF that mirrors the original down to the pixel grid.

## Service highlights

- **Layout fidelity** – headings, tables, columns, lists, figures, and cross-document links are preserved in their original positions.
- **Translation-ready segmentation** – paragraphs are normalized and tokenized to avoid overflows, drop caps are synchronized, and punctuation is guarded against duplication.
- **Hybrid batching** – every page is processed independently while its text elements are queued into a single connector batch call, cutting API chatter without sacrificing streaming progress.
- **Typography stewardship** – embedded fonts are analyzed and mapped to script-compatible alternatives with simulated styles when necessary.
- **Intelligent number mapping** – automatic conversion of Devanagari numerals to English/Arabic numerals, with preservation of Roman numerals from the source document.
- **Operational observability** – per-stage metrics, throughput tracking, and memory profiling are available on demand for SLA monitoring.
- **Connector neutrality** – the translation layer is pluggable, allowing you to integrate internal engines or third-party services without altering the pipeline.

## Delivery pipeline

### Pipeline snapshot

![Pipeline snapshot diagram showing the sequential stages and shared services](docs/diagrams/pipeline-snapshot.svg)

### Component map

![Component map diagram highlighting the orchestration, pipeline, and shared services](docs/diagrams/component-map.svg)

### Module responsibilities

| Module | Role | Highlights |
| --- | --- | --- |
| `src/main.py` | CLI entry point | Validates user input, routes options, and coordinates pipeline stages. |
| `src/pdf_parser.py` | Source PDF ingestion | Normalizes page geometry, extracts text elements, captures tables, figures, metadata, and hyperlinks. |
| `src/structure_extractor.py` | Layout understanding | Identifies reading order, classifies headings/lists, manages multi-column flows, and records spacing heuristics. |
| `src/translation_engine.py` | Translation coordination | Segments text intelligently, applies caching, batches per-page elements for Gemini/Ollama connectors, balances bounding boxes, and manages drop-cap alignment. |
| `src/gemini_client.py` | Connector integration | Houses the `TranslationClient` abstraction and reference adapters you can tailor to your internal services. |
| `src/font_manager.py` | Font stewardship | Registers bundled fonts, maps fallbacks, and synthesizes bold/italic variants when originals are unavailable. |
| `src/text_renderer.py` | Text rendering | Applies justification, handles indentation rules, and preserves decorative styling. |
| `src/text_shaper.py` | Complex script shaping | Uses HarfBuzz for proper glyph positioning (Hindi matras), adds invisible text layer for selectability. |
| `src/pdf_reconstructor.py` | PDF synthesis | Streams content to ReportLab, rehydrates hyperlinks, and merges vector assets back into the document. |
| `src/pdf_optimizer.py` | File size optimization | Compresses streams, recompresses images, removes unused objects (30-40% size reduction). |
| `src/context_manager.py` | Intelligent context | Manages context levels (MINIMAL, ADJACENT, PARAGRAPH, SECTION, STORY, PAGE) for optimal translation quality. |
| `src/model_selector.py` | Model discovery | Fetches and ranks available Gemini models dynamically, validates requested model availability. |
| `src/languages/` | Language configs | Modular language-specific settings including fonts, prompts, text processing, and transliteration rules. |
| `src/benchmarking.py` | Observability | Provides timers, counters, and summary reporters for performance and capacity planning. |

## Getting started

### Prerequisites

- Windows, macOS, or Linux workstation with Python 3.10+
- The bundled virtual environment located at `venv/`
- Optional CUDA-capable GPU for accelerating high-volume translation connectors

### Environment setup

1. Activate the managed environment:
   ```powershell
   & .\venv\Scripts\Activate.ps1
   ```
2. Ensure dependencies are present inside the environment (repeat after pulling updates):
   ```powershell
   .\venv\Scripts\pip.exe install -r requirements.txt
   ```

## Operating the translator

Execute the CLI from the repository root. Parameters are expressed as long-form flags for clarity.

```powershell
.\venv\Scripts\python.exe src/main.py <input.pdf> <output.pdf> --target-lang <target-code> [--source-lang <source-code>] [--model <connector-id>] [--pages <ranges>] [--no-text-layer] [--no-optimize] [--benchmark] [--verbose]
```

Common options:

- `--source-lang` / `--target-lang` – BCP 47 or ISO language codes recognized by your configured connector.
- `--model` – Translation connector: `gemini` (default, Gemini 2.5 Flash API) or `ollama` (local Gemma, no API key required).
- `--gemini-model` – Override the Gemini API slug (default: `gemini-2.5-flash`). The CLI dynamically validates this against available models.
- `--ollama-model` – Name of Ollama model to use (default: `gemma3:latest`).
- `--pages` – Comma- and range-based selection (e.g., `1,3,5-7`) when translating slices.
- `--no-text-layer` – Disable invisible text layer (reduces file size by ~30% but text won't be selectable).
- `--no-optimize` – Skip PDF optimization (results in larger files, use only for debugging).
- `--benchmark` – Enables instrumentation output for throughput, stage timings, and peak memory.
- `--verbose` – Surfaces intermediate stage summaries, cache hit ratios, and connector diagnostics.
- `--max-workers` – Maximum number of parallel translation workers (default: 10). Raise it to translate more pages at once or lower it to stay within rate limits.
- `--sequential` – Force sequential translation (disables page-level parallelism) for debugging or ultra-constrained environments.
- `--enable-gemini-batching` – Enable experimental Gemini batch translation using `batch_generate_content`. May boost throughput but can add latency on long pages.
- `--show-gemini-models` – Display the live top Gemini model list (requires API key) before translating.
- `--debug-steps` – Save intermediate PDF states for debugging (structure extraction, translation) to a `debug_output/` folder.
- `--ghostscript` – Run Ghostscript optimization as a final step to fix rendering artifacts (requires Ghostscript installed).

### Translation examples

```powershell
# Default: Gemini 2.5 Flash with parallel pages (set GEMINI_API_KEY or pass --api-key)
# Includes automatic PDF optimization (30-40% file size reduction)
Always add the --pages to limit pages in testing
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --api-key YOUR_KEY

# Explicit Ollama with custom model (no API key required)
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --model ollama --ollama-model gemma:latest

# Maximum file size reduction (text won't be selectable)
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --no-text-layer

# Force sequential translation (disables page-level concurrency)
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --sequential

# Show available Gemini models before translation
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --show-gemini-models

# Enable debug mode to save intermediate PDFs
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --debug-steps

# Use Ghostscript post-processing to fix rendering artifacts
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --ghostscript
```

For detailed information about file size optimization, see [`docs/file_size_optimization.md`](docs/file_size_optimization.md).

Inspect `--help` to review all available arguments, including connector-specific credential flags defined in your deployment. Any sensitive configuration should be provided via environment variables or secure secrets stores according to your governance policies.

### FastAPI web console & API

Run the FastAPI service when you want a browser-based console, SSE progress streaming, or to integrate the HTTP API with other systems.

1. Activate the virtual environment (see [Environment setup](#environment-setup)).
2. Launch the server:
   ```powershell
   .\venv\Scripts\python.exe -m uvicorn src.api.app:app --host 0.0.0.0 --port 8000
   ```
3. Open `http://localhost:8000/` (or `/web/`) to use the bundled interface located under `web/`. Drag a PDF, pick the translation engine, and watch the SSE log stream.
4. API consumers can hit the same server programmatically:
   - `POST /translate` – accepts DOCX uploads or PDFs (auto-converted to DOCX via pdf2docx) and streams legacy paragraph translation progress. Returns a `downloadUrl` pointing at the finalized DOCX plus, when requested, an inline summary of the translated document.
   - `POST /translate-pdf` – wraps the structure-preserving CLI for PDFs (page ranges, Ollama/Gemini selection, cache stats).
   - `GET /download/{filename}` – retrieve DOCX translations referenced by the `/translate` stream.
   - `GET /download-pdf-temp/{token}` – download the translated PDF once the stream hands back a token.
   - `POST /summarize-docx` / `POST /summarize-pdf` – run Gemini-powered summarization on uploaded DOCX/PDF files with the same SSE progress channel.
   - `POST /export-summary` – convert any summary payload into a DOCX download so content strategists can forward edits without copy/paste.
   - `POST /clear-cache` – flush the legacy DOCX translation cache used by the advanced translator.
   - `POST /api/tts` – generate WAV audio via Gemini TTS (voice + emotion controls) for any translated content block.
   - `GET /web/*` – optional static asset host for the built-in console.

Static assets are served directly by FastAPI (`/web/*`) so no extra CDN or build tooling is required. The UI automatically sends every upload to `/translate-pdf` and exposes all CLI flags (page ranges, Ollama URL/model, Gemini keys, etc.).

### Profiling throughput

The profiling utility repeats end-to-end runs within a bounded interval to surface capacity metrics.

```powershell
.\venv\Scripts\python.exe src/profile_translation.py <input.pdf> <output.pdf> --target-lang <target-code> --duration 60 --summary-json output/profile-summary.json
```

#### Quick recipe: sample the first 10 pages

If you specifically want to gauge performance for the opening section of a document (e.g., “first 10 pages”), combine `--pages` with a short fixed iteration count:

```powershell
.
\venv\Scripts\python.exe src/profile_translation.py samples/input.pdf profiling/output.pdf --target-lang hindi --pages 1-10 --max-iterations 1 --summary-json profiling/summary-first-10.json
```

Pointers:

- `--pages 1-10` applies the same page filtering used by the CLI and FastAPI endpoint, so your profiling run mirrors the production workload exactly.
- Use `--max-iterations 1` (or a very small number) when you only care about those pages once; keep `--duration` high if you want multiple passes.
- Inspect the generated JSON for `component_timings.translation` vs parsing/reconstruction to see where the minute is being spent. Translation dominating? Consider a faster connector or enabling Gemini batching. Reconstruction or optimization dominating? Try `--no-optimize` or disable the text layer temporarily to compare.
- Run the same command with `--simple-context` to see how much the intelligent context walker contributes to latency.

Flag highlights:

| Flag | Purpose |
| --- | --- |
| `--duration <seconds>` | Total wall-clock budget for the profiling session (default: 60 seconds). |
| `--max-iterations <n>` | Caps iteration count irrespective of elapsed time. |
| `--summary-json <path>` | Writes aggregated metrics to disk for dashboards or regression tracking. |
| `--unique-output` | Preserves every generated PDF by suffixing iteration numbers. |
| `--verbose` | Emits per-iteration diagnostics for root-cause analysis. |

## Performance and quality assurance

Activating instrumentation (via `--benchmark` or the profiling CLI) captures:

- Wall-clock duration and pages-per-minute throughput
- Stage-level timings spanning parsing, structure analysis, translation, and reconstruction
- Peak resident memory and connector latency distributions
- Cache utilization statistics for phrase-level reuse

These metrics can feed CI pipelines, operational dashboards, or regression suites to ensure the service meets localization SLAs.

## Project layout

```
Transaltion-Service/
├── config/                    # Packaged fonts and configuration assets
├── docs/
│   └── architecture.md        # Comprehensive architecture and design reference
├── samples/                   # Example input/output PDFs
├── src/
│   ├── benchmarking.py        # Performance instrumentation helpers
│   ├── context_manager.py     # Intelligent context level management
│   ├── font_manager.py        # Font registration, substitution, metrics
│   ├── gemini_client.py       # Connector abstraction and adapters
│   ├── main.py                # CLI entry point
│   ├── model_selector.py      # Dynamic Gemini model discovery and ranking
│   ├── models.py              # Core data structures
│   ├── pdf_optimizer.py       # PDF compression and file size reduction
│   ├── pdf_parser.py          # Source PDF parsing & extraction
│   ├── pdf_reconstructor.py   # ReportLab-based PDF synthesis
│   ├── structure_extractor.py # Layout analysis and classification
│   ├── text_renderer.py       # Rendering, justification, drop caps
│   ├── text_shaper.py         # HarfBuzz shaping for complex scripts
│   ├── translation_engine.py  # Orchestration, caching, wrapping
│   └── languages/             # Modular language configuration system
├── web/
│   ├── index.html             # FastAPI web console
│   ├── styles.css             # Glassmorphic styling for the UI
│   └── translator.js          # Drag-and-drop front-end + SSE client
├── tools/                     # Auxiliary scripts
├── requirements.txt
└── README.md
```

## Reference documentation

- [`docs/architecture.md`](docs/architecture.md) – end-to-end system deep dive, including deployment considerations and new components.
- [`docs/context_classification_guide.md`](docs/context_classification_guide.md) – **comprehensive guide to context management and classification**
  - [Visual diagrams](docs/diagrams/) showing decision flows, element classification, and context assembly
- [`docs/context_index.md`](docs/context_index.md) – quick reference index for context management with lookup tables
- [`docs/intelligent_context_management.md`](docs/intelligent_context_management.md) – user guide for intelligent context features
- [`docs/file_size_optimization.md`](docs/file_size_optimization.md) – comprehensive guide to PDF file size optimization strategies and trade-offs.
- [`docs/number_mapping.md`](docs/number_mapping.md) – detailed documentation on automatic number mapping and Roman numeral preservation.
- [`docs/debug_tool_usage.md`](docs/debug_tool_usage.md) – guide for debugging translation issues on specific pages.
- [`docs/diagrams/`](docs/diagrams/) – exports of the architecture diagrams referenced throughout the documentation set.
- [`src/requirements.md`](src/requirements.md) – component-level dependencies and integration notes.
- [`docs/fastapi_endpoints.md`](docs/fastapi_endpoints.md) – reference for every FastAPI route, payloads, and streaming semantics.

## Support & contribution workflow

- Submit feature proposals or questions through repository issues to ensure traceability.
- Branch from `main`, activate the packaged virtual environment, and run the test suite before opening a pull request.
- Update documentation (README, architecture notes, diagrams) whenever the pipeline, connectors, or operational model evolve.

## Testing

Run the automated tests to validate changes:

```powershell
.\venv\Scripts\python.exe -m pytest tests -v
```

Consider `--cov=src --cov-report=html` for coverage visibility in continuous integration environments.

## Docker deployment

The root `Dockerfile` now targets Linux (Debian slim). It mirrors the retry logic and dependency hardening used by the legacy `prod_book` image, installs the HarfBuzz/font packages required for justification, and spins up `uvicorn` with the FastAPI stack. Build and run it whenever you need an isolated API container:

```bash
# Build the image
docker build -t translation-service .

# Run the API on port 8000 (mount uploads if desired)
docker run --rm -p 8000:8000 -v $(pwd)/uploads:/app/uploads translation-service
```

- The container exposes only the FastAPI backend; host the `web/` frontend anywhere you like, or keep it bundled and access it via `http://<host>:8000/web/`.
- Mount a host directory to `/app/uploads` if you want translated artifacts to persist beyond the container lifecycle.
- When deploying alongside a separate SPA, tighten the CORS list in `src/api/app.py` or front the service with an API gateway.

## Debugging Tools

### Translation Input Debugger

When troubleshooting translation issues on specific pages, use the translation input debugger to see exactly what the translation engine receives:

```powershell
# Quick debug of page 6
.\venv\Scripts\python.exe tools/debug_page.py 6

# Full debug tool with all options
.\venv\Scripts\python.exe src/debug_translation_input.py samples/input.pdf 6 --output debug_page_6.md
```

The debugger captures:
- All text elements and their content before translation
- Context passed to the translation API
- Element ordering and grouping
- Font, alignment, and layout information
- Intelligent context manager segments

### Intermediate PDF States

Save intermediate PDF states during translation for visual debugging:

```powershell
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --debug-steps
```

This creates:
- `debug_output/step2_structure.pdf` - After structure extraction (original layout preserved)
- `debug_output/step3_translated.pdf` - After translation (before optimization)

### Gemini Model Inspection

View available Gemini models and their capabilities:

```powershell
.\venv\Scripts\python.exe src/main.py input.pdf output.pdf --target-lang hindi --show-gemini-models
```

See [`docs/debug_tool_usage.md`](docs/debug_tool_usage.md) and [`docs/debug_quick_reference.md`](docs/debug_quick_reference.md) for detailed usage instructions.

## License

All source code, assets, documentation, binaries, outputs, and derivatives in this repository are the exclusive property of Ayush Kumar. No copying, distribution, modification, publication, sublicensing, commercialization, or other use is permitted without prior written consent from the owner. The full license text in `LICENSE` governs all access and explicitly disclaims warranties and liability.
