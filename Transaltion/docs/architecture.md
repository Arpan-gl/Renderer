# System Architecture

This document details the end-to-end architecture of the PDF Structure-Preserving Translator. It explains the processing stages, core components, data models, and extension points that allow the system to translate richly formatted PDFs without losing layout fidelity.

---

## Table of contents

1. [System overview](#system-overview)
2. [Processing pipeline](#processing-pipeline)
3. [Runtime sequence](#runtime-sequence)
4. [Component responsibilities](#component-responsibilities)
5. [Data model relationships](#data-model-relationships)
6. [Font and rendering pipeline](#font-and-rendering-pipeline)
7. [Translation connectors](#translation-connectors)
8. [Caching and performance considerations](#caching-and-performance-considerations)
9. [Benchmarking and observability](#benchmarking-and-observability)
10. [Deployment context](#deployment-context)
11. [Extension checklist](#extension-checklist)

---

## System overview

The translator is composed of four primary stages orchestrated by the CLI entry point:

1. **Parsing** – `PDFParser` loads the source PDF, extracts structural elements, fonts, images, and metadata into normalized data models.
2. **Structure analysis** – `StructureExtractor` annotates text blocks, infers columns, headings, lists, and alignment, and captures per-page margin information.
3. **Translation** – `TranslationEngine` dispatches text for translation via a pluggable `TranslationClient`, applies caching, reflows content, and respects drop-cap and justification constraints.
4. **Reconstruction** – `PDFReconstructor` and `TextRenderer` rebuild the PDF with ReportLab, map fonts across scripts, render tables/images, and restore hyperlinks using PyMuPDF post-processing.

Each stage operates on strongly typed data models from `src/models.py`, enabling predictable transformations and easy serialization for debugging.

![High-level system overview showing the CLI entry, parser, structure extractor, translation engine, reconstructor, and shared caches.](diagrams/system-overview.svg)

---

## Processing pipeline

![Processing pipeline diagram detailing data flow from the CLI through parsing, structure extraction, translation, reconstruction, and shared subsystems.](diagrams/processing-pipeline.svg)

The pipeline is intentionally linear at the top level while allowing internal parallelism (e.g., page-level translation) and shared subsystems (font management, caching) across stages.

---

## Runtime sequence

![Sequence diagram illustrating CLI invocation through parsing, structure extraction, translation, reconstruction, and link restoration.](diagrams/runtime-sequence.svg)

---

## Component responsibilities

| Module | Role | Highlights |
| --- | --- | --- |
| `src/main.py` | CLI driver | Input validation, progress reporting, benchmarking orchestration, Gemini model discovery. |
| `src/pdf_parser.py` | Ingest source PDF | Extracts text blocks, detects drop caps, images, links, tables, and collects font metadata. |
| `src/structure_extractor.py` | Layout analysis | Classifies headings/lists, infers columns and margins, captures alignment and spacing heuristics. |
| `src/context_manager.py` | Intelligent context | Manages 6 context levels (MINIMAL, ADJACENT, PARAGRAPH, SECTION, STORY, PAGE) for optimal translation quality. |
| `src/translation_engine.py` | Translation coordination | Applies caching, handles paragraph segmentation, wraps text, manages drop caps, and shifts bounding boxes when reflowing. |
| `src/gemini_client.py` | Translation connectors | Implements concrete translation clients (Gemini API, Ollama, or custom services). |
| `src/model_selector.py` | Model discovery | Fetches available Gemini models dynamically, ranks them, and validates user requests. |
| `src/font_manager.py` | Font handling | Registers fonts, maps source families to target script-friendly variants, simulates bold/italic when unavailable. |
| `src/text_renderer.py` | Text drawing | Justifies paragraphs, manages indentation, draws backgrounds, underlines, and synthetic bold strokes. |
| `src/text_shaper.py` | Complex script shaping | Uses HarfBuzz for proper glyph positioning, adds invisible text layer for selectability. |
| `src/pdf_reconstructor.py` | PDF synthesis | Streams elements to ReportLab, converts coordinates, draws tables/images, and restores hyperlinks with PyMuPDF. |
| `src/pdf_optimizer.py` | File size optimization | Compresses streams, recompresses images, runs garbage collection for 30-40% size reduction. |
| `src/languages/` | Language configs | Modular system for language-specific fonts, prompts, text processing, and transliteration rules. |
| `src/benchmarking.py` | Instrumentation | Tracks per-stage timings, memory usage, pages per minute, and logs benchmark results. |

---

## Data model relationships

![Class diagram of Document, Page, TextElement, TableElement, ImageElement, and related value objects.](diagrams/data-model.svg)

These models are shared across every pipeline stage, ensuring that transformations remain consistent and serializable for diagnostics.

---

## Font and rendering pipeline

![Font and rendering pipeline showing extraction, font manager mapping, renderer usage, and PDF output.](diagrams/font-pipeline.svg)

The font pipeline ensures glyph coverage for target languages and keeps visual continuity with the source document. When exact variants are missing, synthetic styling (e.g., faux bold) is applied while recording metrics for later tuning.

---

## Translation connectors

The `TranslationClient` abstraction supports interchangeable backends:

- **Gemini API** (default) leverages Google's Gemini 2.5 Flash model with automatic model discovery and ranking via `model_selector.py`.
- **Ollama** communicates with locally hosted models (e.g., Gemma) for offline translation without API keys.
- **Custom servers** can be integrated by extending the `TranslationClient` class.

To add a new connector:

1. Extend `TranslationClient.__init__` and `_translate_with_<name>` with your integration logic.
2. Update the CLI choices in `src/main.py` if you introduce a new flag.
3. Use existing caching utilities to avoid redundant network calls.
4. Document credential expectations in the README and (optionally) add validation to `validate_inputs`.

### Model Discovery

When using Gemini, the CLI can:
- **Auto-select** the best available model based on capabilities
- **Validate** user-requested models against the live API catalog
- **Display** available models with `--show-gemini-models`
- **Support batch translation** with `--enable-gemini-batching`

Refer to the sequence diagram above to see where connectors interact with the pipeline.

---

## Language configuration system

The `src/languages/` module provides a modular, extensible system for language-specific configurations:

### Architecture

```
src/languages/
├── base.py           # Abstract LanguageConfig contract
├── registry.py       # Central registry with alias resolution
├── orchestrator.py   # Single entry point for language lookup
├── utils.py          # Shared utilities
├── english/          # English language configuration
│   ├── config.py     # EnglishConfig implementation
│   ├── fonts.py      # Font definitions
│   └── prompts.py    # Translation prompt instructions
├── hindi/            # Hindi language configuration
│   ├── config.py     # HindiConfig implementation
│   ├── fonts.py      # Devanagari font definitions
│   ├── prompts.py    # Hindi-specific instructions
│   ├── text_processing.py  # Number mapping, validation
│   └── transliteration.py  # Transliteration utilities
└── german/           # German language (placeholder)
```

### LanguageConfig contract

Each language implements the `LanguageConfig` abstract class:

| Property/Method | Purpose |
| --- | --- |
| `language_code` | ISO code (e.g., "en", "hi") |
| `language_name` | Human name (e.g., "English", "Hindi") |
| `aliases` | Alternative identifiers for lookup |
| `standard_fonts` | Preferred fonts for the language |
| `fallback_fonts` | Fallback fonts if preferred unavailable |
| `requires_shaping` | Whether HarfBuzz shaping is needed |
| `get_prompt_instructions()` | Language-specific translation prompts |
| `validate_output(text)` | Validate translation output |
| `postprocess_text(text)` | Post-processing (e.g., number mapping) |
| `get_packaged_font_families()` | Bundled fonts to register |

### Adding a new language

1. Create a new directory under `src/languages/<lang>/`
2. Implement a `LanguageConfig` subclass in `config.py`
3. Decorate with `@LanguageRegistry.register`
4. Define fonts, prompts, and any text processing
5. Import the config in `src/languages/__init__.py`

---

## Caching and performance considerations

- **Translation cache** – `TranslationCache` memoizes text segments by language pair. Cache hits skip network calls and accelerate repeated phrases (e.g., table headers or boilerplate).
- **Parallelism** – `TranslationEngine` can translate pages concurrently via `ThreadPoolExecutor`. Use `--sequential` for deterministic debugging or `--max-workers` to tune concurrency.
- **Intelligent context** – `ContextManager` dynamically selects context levels (MINIMAL through STORY) to balance quality and token usage. Use `--simple-context` to disable.
- **Reflow safeguards** – `_wrap_text_element` expands bounding boxes and shifts downstream elements to absorb longer translations.
- **Drop cap synchronization** – `_synchronize_drop_caps` ensures decorative first letters align with translated paragraphs and recalculates indentation.
- **PDF optimization** – Post-generation optimization compresses streams and images for 30-40% size reduction.

Tune these behaviours via constructor arguments, CLI flags, or by subclassing `TranslationEngine` where necessary.

---

## Benchmarking and observability

![Benchmarking state flow for start, component timing, and completion.](diagrams/benchmarking.svg)

`PerformanceBenchmark` captures:

- Wall-clock timings per component (`start_component` / `end_component`).
- Total duration and throughput metrics.
- Peak resident memory using `psutil`.
- Human-readable logs summarizing the run.

Integrate the results with CI/CD pipelines or dashboards to track regressions.

---

## Deployment context

![Deployment context showing workstation components and optional external services.](diagrams/deployment.svg)

The system runs entirely on a workstation by default. Remote services are optional and controlled via CLI flags. Persist cache data or model weights according to your infrastructure policies.

---

## Extension checklist

When modifying or extending the system:

1. **Identify the stage** your feature touches (parse, structure, translation, reconstruction).
2. **Update data models** if new metadata is needed; ensure all stages respect the additions.
3. **Add tests** covering new behaviours (unit tests for utilities, integration tests for pipeline changes).
4. **Update documentation** – refresh this file’s diagrams or tables to reflect architectural changes.
5. **Measure performance** with `--benchmark` before and after significant changes.
6. **Validate rendering** by comparing output PDFs to the originals, especially when altering text wrapping or font logic.

---

For further questions or proposed refinements, open an issue or discussion in the repository.
