"""CLI entry point for PDF Structure-Preserving Translator"""

import argparse
import sys
import os
import time
from typing import List, Optional
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.pdf_parser import PDFParser, PDFParseError
from src.structure_extractor import StructureExtractor
from src.translation_engine import TranslationEngine
from src.gemini_client import TranslationClient, TranslationClientError
from src.model_selector import (
    GeminiModelDiscoveryError,
    GeminiModelInfo,
    fetch_available_gemini_models,
    find_best_matching_model,
    select_top_gemini_models,
)
from src.pdf_reconstructor import PDFReconstructor
from src.benchmarking import PerformanceBenchmark


class PageSelectionError(Exception):
    """Raised when requested page indices are invalid for the document."""
    pass


def parse_arguments():
    """Parse command-line arguments"""
    parser = argparse.ArgumentParser(
        description="Translate PDF documents while preserving structure and formatting",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  %(prog)s input.pdf output.pdf --target-lang hindi
  %(prog)s input.pdf output.pdf --target-lang english --api-key YOUR_KEY
  %(prog)s input.pdf output.pdf --target-lang hindi --benchmark
        """
    )
    
    parser.add_argument(
        "input_pdf",
        type=str,
        help="Path to input PDF file"
    )
    
    parser.add_argument(
        "output_pdf",
        type=str,
        help="Path to output PDF file"
    )
    
    parser.add_argument(
        "--target-lang",
        type=str,
        required=True,
        help="Target language for translation (e.g., english, hindi, french, spanish)"
    )
    
    parser.add_argument(
        "--source-lang",
        type=str,
        default="english",
        help="Source language (default: english)"
    )
    
    parser.add_argument(
        "--model",
        type=str,
        default="gemini",
        choices=["gemini", "ollama"],
        help="Translation model to use (default: gemini-2.5-flash via Gemini API, or ollama for local)"
    )

    parser.add_argument(
        "--gemini-model",
        type=str,
        default="gemini-2.5-flash",
        help=(
            "Specific Gemini model slug to use (default: gemini-2.5-flash). If omitted, the"
            " top recommended Gemini model will be selected dynamically."
        ),
    )

    parser.add_argument(
        "--enable-gemini-batching",
        action="store_true",
        help=(
            "Enable experimental Gemini batch translation (uses batch_generate_content). "
            "May boost throughput but can add significant latency on long pages."
        ),
    )

    parser.add_argument(
        "--show-gemini-models",
        action="store_true",
        help="Display the live top Gemini model list (requires API key) before translating",
    )
    
    parser.add_argument(
        "--ollama-model",
        type=str,
        default="gemma3:latest",
        help="Ollama model name (default: gemma3:latest)"
    )
    
    parser.add_argument(
        "--ollama-url",
        type=str,
        default="http://localhost:11434",
        help="Ollama server URL (default: http://localhost:11434)"
    )
    
    parser.add_argument(
        "--api-key",
        type=str,
        default=None,
        help="API key for Gemini (or set GEMINI_API_KEY in .env file)"
    )
    
    parser.add_argument(
        "--benchmark",
        action="store_true",
        help="Enable performance benchmarking"
    )
    
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Enable verbose output"
    )

    parser.add_argument(
        "--pages",
        type=str,
        default=None,
        help=(
            "Comma-separated list of page numbers or ranges to translate (1-indexed). "
            "Examples: 1,3,5-7"
        )
    )
    
    parser.add_argument(
        "--no-text-layer",
        action="store_true",
        help=(
            "Disable invisible text layer for Hindi glyphs (reduces file size but text won't be selectable/copyable). "
            "Note: PDF optimization is always applied to reduce file size."
        )
    )
    
    parser.add_argument(
        "--no-optimize",
        action="store_true",
        help="Skip PDF optimization step (may result in larger file sizes)"
    )
    
    parser.add_argument(
        "--intelligent-context",
        action="store_true",
        default=True,
        help="Use intelligent context management for better translation quality (enabled by default)"
    )
    
    parser.add_argument(
        "--simple-context",
        action="store_true",
        help="Disable intelligent context and use simple page-level context (faster but may reduce quality)"
    )

    parser.add_argument(
        "--max-workers",
        type=int,
        default=10,
        help="Maximum number of parallel worker threads for translation (default: 10)"
    )

    parser.add_argument(
        "--sequential",
        action="store_true",
        help="Force sequential translation (disables page-level parallelism)"
    )
    
    parser.add_argument(
        "--debug-steps",
        action="store_true",
        help="Save intermediate PDF states for debugging (structure extraction, translation)"
    )
    
    parser.add_argument(
        "--ghostscript",
        action="store_true",
        help="Run Ghostscript optimization as a final step to fix rendering artifacts (requires Ghostscript installed)"
    )
    
    return parser.parse_args()


def parse_page_selection(spec: Optional[str]) -> Optional[List[int]]:
    """Parse a comma-separated list of page numbers or ranges into 0-based indices."""
    if spec is None:
        return None

    entries = [part.strip() for part in spec.split(',') if part.strip()]
    if not entries:
        raise ValueError("page list is empty")

    selection = set()
    for token in entries:
        if '-' in token:
            start_str, end_str = token.split('-', 1)
            if not start_str.strip() or not end_str.strip():
                raise ValueError(f"invalid range '{token}'")
            try:
                start = int(start_str)
                end = int(end_str)
            except ValueError as exc:
                raise ValueError(f"invalid number in range '{token}'") from exc
            if start <= 0 or end <= 0:
                raise ValueError("page numbers must be positive")
            if end < start:
                raise ValueError(f"range '{token}' is descending")
            selection.update(range(start - 1, end))
        else:
            try:
                value = int(token)
            except ValueError as exc:
                raise ValueError(f"invalid page number '{token}'") from exc
            if value <= 0:
                raise ValueError("page numbers must be positive")
            selection.add(value - 1)

    if not selection:
        raise ValueError("no valid pages extracted")

    return sorted(selection)


def validate_inputs(args):
    """Validate input arguments"""
    # Check if input file exists
    if not os.path.exists(args.input_pdf):
        print(f"Error: Input file '{args.input_pdf}' does not exist", file=sys.stderr)
        return False
    
    # Check if input is a PDF
    if not args.input_pdf.lower().endswith('.pdf'):
        print("Error: Input file must be a PDF", file=sys.stderr)
        return False
    
    # Check for API key (Gemini is default, so ensure credentials are available)
    if args.model == "gemini":
        api_key = args.api_key or os.environ.get('GEMINI_API_KEY')
        if not api_key:
            print("Error: Gemini API key required. Set GEMINI_API_KEY in .env file or provide via --api-key", file=sys.stderr)
            return False
    
    # Create output directory if it doesn't exist
    output_dir = os.path.dirname(args.output_pdf)
    if output_dir and not os.path.exists(output_dir):
        try:
            os.makedirs(output_dir)
        except Exception as e:
            print(f"Error: Cannot create output directory: {e}", file=sys.stderr)
            return False
    
    return True


def print_progress(message: str, verbose: bool = False):
    """Print progress message"""
    if verbose:
        print(f"[Progress] {message}")
    else:
        print(message)


def execute_translation(
    args,
    selected_pages: Optional[List[int]] = None,
    benchmark: Optional[PerformanceBenchmark] = None,
    translation_client: Optional[TranslationClient] = None,
    progress_callback=None,
    quiet: bool = False,
    api_key: Optional[str] = None
):
    """Run the end-to-end translation pipeline for a single document."""

    should_print = not quiet
    verbose = args.verbose

    def emit(message: str, include_progress: bool = True):
        if not should_print:
            return
        if include_progress:
            print_progress(message, verbose)
        else:
            print(message)

    def describe_gemini_model(model: GeminiModelInfo) -> str:
        token_summary = (
            f"tokens in/out: {model.input_token_limit or '-'} / "
            f"{model.output_token_limit or '-'}"
        )
        parts = [f"{model.display_name} [{model.base_name}]", token_summary]
        if model.description:
            parts.append(model.description)
        return " | ".join(parts)

    effective_api_key = api_key or args.api_key or os.environ.get('GEMINI_API_KEY')

    # Step 1: Parse PDF
    emit("Step 1/5: Parsing PDF...")
    if benchmark:
        benchmark.start_component('parsing')

    parser = PDFParser()
    document = parser.parse(args.input_pdf)

    if selected_pages is not None:
        total_pages = len(document.pages)
        invalid = [idx for idx in selected_pages if idx < 0 or idx >= total_pages]
        if invalid:
            human = ", ".join(str(i + 1) for i in invalid)
            raise PageSelectionError(
                f"Page selection references out-of-range pages: {human}"
            )

        document.pages = [document.pages[idx] for idx in selected_pages]
        for new_number, page in enumerate(document.pages):
            page.number = new_number

        emit(
            f"  ℹ Selected {len(document.pages)} page(s) from specification '{args.pages}'"
        )

    if benchmark:
        benchmark.end_component('parsing')

    emit(f"  ✓ Parsed {len(document.pages)} pages")
    try:
        input_size = os.path.getsize(args.input_pdf)
        emit(f"     ↳ Input size: {input_size/1024:.1f} KB")
    except OSError:
        pass

    # Step 2: Extract structure
    emit("Step 2/5: Extracting document structure...")
    if benchmark:
        benchmark.start_component('structure_extraction')

    extractor = StructureExtractor()
    structured_document = extractor.extract_structure(document)

    if benchmark:
        benchmark.end_component('structure_extraction')

    total_elements = sum(
        len([e for e in page.elements if hasattr(e, 'text')])
        for page in structured_document.pages
    )
    emit(f"  ✓ Identified {total_elements} text elements")
    if structured_document.pages:
        avg_elements = total_elements / len(structured_document.pages)
        emit(f"     ↳ Avg elements/page: {avg_elements:.1f}")

    # Debug: Save structure extraction state
    if getattr(args, 'debug_steps', False):
        emit("  ℹ Debug: Saving structure extraction state...")
        debug_dir = os.path.join(os.path.dirname(args.output_pdf) or '.', "debug_output")
        os.makedirs(debug_dir, exist_ok=True)
        
        try:
            # Reconstruct original document (using source language)
            debug_reconstructor = PDFReconstructor(
                target_language=args.source_lang,
                enable_text_layer=not args.no_text_layer
            )
            debug_reconstructor.reconstruct(
                structured_document, 
                os.path.join(debug_dir, "step2_structure.pdf")
            )
            emit(f"  ✓ Saved debug output to {os.path.join(debug_dir, 'step2_structure.pdf')}")
        except Exception as e:
            emit(f"  ⚠ Failed to save debug structure: {e}")

    # Step 3: Translate content
    emit("Step 3/5: Translating content...")
    if benchmark:
        benchmark.start_component('translation')

    recommended_gemini_models: List[GeminiModelInfo] = []
    selected_gemini_model_name = getattr(args, "gemini_model", None)

    if args.model == "gemini":
        try:
            available_gemini_models = fetch_available_gemini_models(effective_api_key)
            recommended_gemini_models = select_top_gemini_models(
                available_gemini_models,
                limit=4,
            )

            if getattr(args, "show_gemini_models", False) and recommended_gemini_models:
                emit("  ℹ Top Gemini models currently available:")
                for idx, model in enumerate(recommended_gemini_models, start=1):
                    emit(f"    {idx}. {describe_gemini_model(model)}")

            requested_identifier = getattr(args, "gemini_model", None)
            if requested_identifier:
                matched_model = find_best_matching_model(available_gemini_models, requested_identifier)
                if not matched_model:
                    allowed = ", ".join(model.base_name for model in recommended_gemini_models) or "see Gemini docs"
                    raise TranslationClientError(
                        f"Gemini model '{requested_identifier}' is not available. Try one of: {allowed}"
                    )
                selected_gemini_model_name = matched_model.base_name
            elif recommended_gemini_models:
                selected_model = recommended_gemini_models[0]
                selected_gemini_model_name = selected_model.base_name
                emit(
                    "  ℹ Using recommended Gemini model: "
                    f"{selected_model.display_name} ({selected_model.base_name})"
                )
        except GeminiModelDiscoveryError as exc:
            emit(
                "  ⚠ Could not refresh the Gemini model catalog; "
                "falling back to the default configuration."
            )
            if verbose:
                emit(f"    Details: {exc}")
            if getattr(args, "gemini_model", None):
                emit("    Proceeding with the requested Gemini model name without validation.")

    # Initialize translation client based on model type
    client = translation_client
    if client is None:
        if args.model == "gemini":
            client = TranslationClient(
                model_type="gemini",
                api_key=effective_api_key,
                model_name=selected_gemini_model_name,
                enable_batch=getattr(args, "enable_gemini_batching", False),
            )
        elif args.model == "ollama":
            client = TranslationClient(
                model_type="ollama",
                model_name=args.ollama_model,
                ollama_url=args.ollama_url
            )

    worker_count = max(1, getattr(args, "max_workers", 10))
    context_mode = "intelligent" if not args.simple_context else "simple"
    parallel_enabled = not getattr(args, "sequential", False)
    model_label = getattr(client, 'model_type', client.__class__.__name__)
    emit(
        "  ℹ Translator setup: model="
        f"{model_label}::{getattr(client, 'model_name', 'n/a')} | "
        f"context={context_mode} | workers={worker_count} | parallel={'on' if parallel_enabled else 'off'} | "
        f"batch={'on' if getattr(client, 'supports_batch_translation', False) else 'off'}"
    )

    translator = TranslationEngine(
        translation_client=client,
        use_cache=True,
        use_intelligent_context=not args.simple_context,
        max_workers=worker_count
    )

    translated_document = translator.translate_document(
        structured_document,
        source_lang=args.source_lang,
        target_lang=args.target_lang,
        parallel=parallel_enabled,
        progress_callback=progress_callback if should_print else None
    )

    if should_print and progress_callback is not None:
        print()

    if benchmark:
        benchmark.end_component('translation')

    if verbose:
        cache_stats = translator.get_cache_stats()
        emit(f"  ✓ Translation complete (cache size: {cache_stats['cache_size']})")
    else:
        emit("  ✓ Translation complete")

    # Debug: Save translation state
    if getattr(args, 'debug_steps', False):
        emit("  ℹ Debug: Saving translation state...")
        debug_dir = os.path.join(os.path.dirname(args.output_pdf) or '.', "debug_output")
        os.makedirs(debug_dir, exist_ok=True)
        
        try:
            # Reconstruct translated document (using target language)
            debug_reconstructor = PDFReconstructor(
                target_language=args.target_lang,
                enable_text_layer=not args.no_text_layer
            )
            debug_reconstructor.reconstruct(
                translated_document, 
                os.path.join(debug_dir, "step3_translated.pdf")
            )
            emit(f"  ✓ Saved debug output to {os.path.join(debug_dir, 'step3_translated.pdf')}")
        except Exception as e:
            emit(f"  ⚠ Failed to save debug translation: {e}")

    # Step 4: Reconstruct PDF
    emit("Step 4/5: Reconstructing PDF...")
    if benchmark:
        benchmark.start_component('reconstruction')

    enable_text_layer = not args.no_text_layer
    reconstructor = PDFReconstructor(
        target_language=args.target_lang,
        enable_text_layer=enable_text_layer
    )
    reconstructor.reconstruct(translated_document, args.output_pdf)

    if benchmark:
        benchmark.end_component('reconstruction')

    if not enable_text_layer:
        emit(f"  ℹ Text layer disabled - PDF text won't be selectable")
    emit(f"  ✓ PDF reconstructed")

    # Step 5: Optimize PDF to reduce file size
    if not args.no_optimize:
        emit("Step 5/5: Optimizing PDF...")
        if benchmark:
            benchmark.start_component('optimization')

        from src.pdf_optimizer import optimize_pdf
        try:
            stats = optimize_pdf(
                args.output_pdf,
                compress_images=True,
                image_quality=85,
                verbose=False
            )
            reduction_mb = stats['size_reduction'] / (1024 * 1024)
            reduction_pct = stats['size_reduction_percent']
            emit(f"  ✓ PDF optimized (reduced by {reduction_mb:.2f} MB, {reduction_pct:.1f}%)")
        except Exception as e:
            emit(f"  ⚠ Optimization failed: {e}")

        if benchmark:
            benchmark.end_component('optimization')
    else:
        emit("Step 5/5: Skipping optimization...")

    emit(f"  ✓ Output saved to: {args.output_pdf}")

    # Step 6: Ghostscript Optimization (Optional)
    if getattr(args, 'ghostscript', False):
        emit("Step 6/6: Running Ghostscript optimization...")
        if benchmark:
            benchmark.start_component('ghostscript')
            
        from src.pdf_optimizer import PDFOptimizer
        optimizer = PDFOptimizer()
        
        # Create a temporary file for the output of Ghostscript
        import shutil
        
        temp_output = args.output_pdf + ".gs.pdf"
        
        success = optimizer.run_ghostscript(args.output_pdf, temp_output)
        
        if success:
            # Replace original with Ghostscript output
            try:
                shutil.move(temp_output, args.output_pdf)
                emit(f"  ✓ Ghostscript optimization complete")
            except Exception as e:
                emit(f"  ⚠ Failed to replace output file: {e}")
        else:
            emit(f"  ⚠ Ghostscript optimization failed or Ghostscript not found")
            
        if benchmark:
            benchmark.end_component('ghostscript')

    if should_print:
        emit("", include_progress=False)
        emit("✓ Translation completed successfully!", include_progress=False)

    benchmark_result = None
    if benchmark:
        benchmark_result = benchmark.end_benchmark(len(document.pages))
        if should_print:
            emit("", include_progress=False)
            benchmark.log_metrics(benchmark_result)

    return {
        'page_count': len(document.pages),
        'benchmark_result': benchmark_result,
        'cache_stats': translator.get_cache_stats(),
        'translation_client': client
    }


def main():
    """Main entry point"""
    args = parse_arguments()
    
    # Validate inputs
    if not validate_inputs(args):
        sys.exit(1)
    
    # Get API key
    api_key = args.api_key or os.environ.get('GEMINI_API_KEY')
    
    try:
        selected_pages = parse_page_selection(args.pages)
    except ValueError as exc:
        print(f"Error: Invalid page selection - {exc}", file=sys.stderr)
        sys.exit(1)

    if args.verbose:
        print(f"Input PDF: {args.input_pdf}")
        print(f"Output PDF: {args.output_pdf}")
        print(f"Source Language: {args.source_lang}")
        print(f"Target Language: {args.target_lang}")
        if selected_pages is not None:
            display_spec = args.pages.replace(' ', '') if args.pages else ''
            print(f"Page Selection: {display_spec or 'n/a'}")
        print(f"Benchmarking: {'Enabled' if args.benchmark else 'Disabled'}")
        print()
    
    # Initialize benchmarking if enabled
    benchmark = None
    if args.benchmark:
        benchmark = PerformanceBenchmark()
        benchmark.start_benchmark()

    # Progress bar callback for user-facing runs
    start_time = time.time()

    def format_eta(seconds: float) -> str:
        if seconds <= 0 or seconds == float('inf'):
            return "--:--"
        minutes, secs = divmod(int(seconds), 60)
        hours, minutes = divmod(minutes, 60)
        if hours:
            return f"{hours:02d}:{minutes:02d}:{secs:02d}"
        return f"{minutes:02d}:{secs:02d}"

    def progress_callback(current, total, detail=None):
        percent = (current / total) * 100
        bar_length = 40
        filled = int(bar_length * current / total)
        bar = '█' * filled + '░' * (bar_length - filled)
        elapsed = time.time() - start_time
        eta = format_eta(((total - current) * (elapsed / current)) if current else float('inf'))
        detail_parts = []
        if isinstance(detail, dict):
            page_number = detail.get('page_number')
            elements_in_page = detail.get('elements_in_page')
            elements_processed = detail.get('elements_processed')
            total_elements = detail.get('total_elements')
            mode = detail.get('mode')
            if page_number is not None and elements_in_page is not None:
                detail_parts.append(f"Page {page_number}: {elements_in_page} element(s)")
            if elements_processed is not None and total_elements:
                detail_parts.append(f"Elements {elements_processed}/{total_elements}")
            if mode:
                detail_parts.append(mode)
        detail_text = " • ".join(detail_parts)
        suffix = f" | {detail_text}" if detail_text else ""
        print(
            f"\r  Progress: [{bar}] {current}/{total} pages ({percent:.1f}%){suffix} | ETA {eta}",
            end='',
            flush=True
        )

    try:
        execute_translation(
            args,
            selected_pages=selected_pages,
            benchmark=benchmark,
            translation_client=None,
            progress_callback=progress_callback,
            quiet=False,
            api_key=api_key
        )

    except PageSelectionError as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)

    except PDFParseError as e:
        print(f"\nError: Failed to parse PDF - {e}", file=sys.stderr)
        if args.verbose:
            import traceback
            traceback.print_exc()
        sys.exit(1)
    
    except TranslationClientError as e:
        print(f"\nError: Translation failed - {e}", file=sys.stderr)
        print("Please check your API key and internet connection.", file=sys.stderr)
        if args.verbose:
            import traceback
            traceback.print_exc()
        sys.exit(1)
    
    except Exception as e:
        print(f"\nError: An unexpected error occurred - {e}", file=sys.stderr)
        if args.verbose:
            import traceback
            traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
