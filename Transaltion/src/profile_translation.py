"""CLI tool for profiling translation throughput and latency."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

# Ensure project root is importable when executed directly
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.benchmarking import BenchmarkResult, PerformanceBenchmark
from src.gemini_client import TranslationClient, TranslationClientError
from src.main import (
    PageSelectionError,
    execute_translation,
    parse_page_selection,
    validate_inputs,
)
from src.pdf_parser import PDFParseError
from src.profiling_tools import (
    ProfilingTranslationClient,
    TranslationProfiler,
)


@dataclass
class IterationResult:
    index: int
    success: bool
    duration: float
    page_count: int
    benchmark_result: Optional[BenchmarkResult]
    started_at: float
    finished_at: float
    error: Optional[str] = None

    def to_dict(self) -> Dict:
        component_timings = (
            self.benchmark_result.component_timings if self.benchmark_result else {}
        )
        return {
            "iteration": self.index,
            "success": self.success,
            "duration_seconds": self.duration,
            "page_count": self.page_count,
            "started_at": datetime.fromtimestamp(self.started_at).isoformat(),
            "finished_at": datetime.fromtimestamp(self.finished_at).isoformat(),
            "component_timings": component_timings,
            "error": self.error,
        }


class ProfilingRunner:
    def __init__(
        self,
        args: argparse.Namespace,
        selected_pages: Optional[List[int]],
    ) -> None:
        self.args = args
        self.selected_pages = selected_pages
        self.duration_seconds = args.duration
        self.max_iterations = args.max_iterations
        self.sleep_interval = args.sleep
        self.unique_outputs = args.unique_output
        self.verbose = args.verbose
        self.profiler = TranslationProfiler()
        self.results: List[IterationResult] = []
        self.api_key = args.api_key or os.environ.get("GEMINI_API_KEY")

        self._base_translation_client = self._create_translation_client()
        self._profiling_client = ProfilingTranslationClient(
            self._base_translation_client,
            self.profiler
        )

    def _create_translation_client(self) -> TranslationClient:
        model = self.args.model.lower()
        if model != "gemini":
            raise ValueError("Profiling only supports Gemini model. Use --model gemini")
        return TranslationClient(model_type="gemini", api_key=self.api_key, model_name="gemini-2.5-pro")

    def _make_iteration_args(self, iteration_index: int) -> argparse.Namespace:
        iteration_args = argparse.Namespace(**vars(self.args))
        if self.unique_outputs:
            base = Path(self.args.output_pdf)
            iteration_args.output_pdf = str(
                base.with_name(f"{base.stem}_iter{iteration_index:03d}{base.suffix}")
            )
            output_path = Path(iteration_args.output_pdf)
            output_path.parent.mkdir(parents=True, exist_ok=True)
        return iteration_args

    def run(self) -> Dict:
        run_start = time.time()
        iteration_index = 0

        while True:
            now = time.time()
            if iteration_index > 0 and now - run_start >= self.duration_seconds:
                break
            if self.max_iterations and iteration_index >= self.max_iterations:
                break

            iteration_index += 1
            iteration_args = self._make_iteration_args(iteration_index)
            benchmark = PerformanceBenchmark(log_enabled=self.verbose)
            benchmark.start_benchmark()

            iter_start = time.time()
            page_count = 0
            benchmark_result: Optional[BenchmarkResult] = None
            error_message: Optional[str] = None
            success = True

            try:
                result = execute_translation(
                    iteration_args,
                    selected_pages=self.selected_pages,
                    benchmark=benchmark,
                    translation_client=self._profiling_client,
                    progress_callback=None,
                    quiet=not self.verbose,
                    api_key=self.api_key
                )
                page_count = result["page_count"]
                benchmark_result = result["benchmark_result"]
            except PageSelectionError as exc:
                # Fatal configuration error; abort profiling run.
                raise
            except (TranslationClientError, PDFParseError) as exc:
                success = False
                error_message = str(exc)
                if benchmark_result is None:
                    try:
                        benchmark_result = benchmark.end_benchmark(page_count)
                    except Exception:
                        benchmark_result = None
            except Exception as exc:  # pylint: disable=broad-except
                success = False
                error_message = str(exc)
                if benchmark_result is None:
                    try:
                        benchmark_result = benchmark.end_benchmark(page_count)
                    except Exception:
                        benchmark_result = None

            iter_end = time.time()
            duration = iter_end - iter_start

            if self.verbose:
                status = "ok" if success else "failed"
                detail = f"Iteration {iteration_index:02d} {status}"
                if success:
                    detail += f" - {page_count} page(s) in {duration:.2f}s"
                else:
                    detail += f" - error: {error_message}"
                print(detail)

            self.results.append(
                IterationResult(
                    index=iteration_index,
                    success=success,
                    duration=duration,
                    page_count=page_count,
                    benchmark_result=benchmark_result,
                    started_at=iter_start,
                    finished_at=iter_end,
                    error=error_message,
                )
            )

            elapsed = time.time() - run_start
            if elapsed >= self.duration_seconds:
                break

            if self.sleep_interval > 0:
                remaining = self.duration_seconds - elapsed
                if remaining <= 0:
                    break
                time.sleep(min(self.sleep_interval, remaining))

        total_elapsed = time.time() - run_start
        successes = [result for result in self.results if result.success]
        failures = [result for result in self.results if not result.success]

        total_pages = sum(result.page_count for result in successes)
        avg_iteration_duration = (
            sum(result.duration for result in successes) / len(successes)
            if successes else 0.0
        )
        avg_pages_per_iteration = (
            total_pages / len(successes) if successes else 0.0
        )
        throughput_pages_per_minute = (
            (total_pages / total_elapsed) * 60 if total_elapsed > 0 else 0.0
        )

        component_totals: Dict[str, float] = {}
        component_counts: Dict[str, int] = {}
        for result in successes:
            if not result.benchmark_result:
                continue
            for name, duration in result.benchmark_result.component_timings.items():
                component_totals[name] = component_totals.get(name, 0.0) + duration
                component_counts[name] = component_counts.get(name, 0) + 1
        component_averages = {
            name: (component_totals[name] / component_counts[name])
            for name in component_totals
            if component_counts.get(name)
        }

        summary = {
            "target_duration_seconds": self.duration_seconds,
            "actual_duration_seconds": total_elapsed,
            "iterations_executed": len(self.results),
            "successful_iterations": len(successes),
            "failed_iterations": len(failures),
            "total_pages_translated": total_pages,
            "throughput_pages_per_minute": throughput_pages_per_minute,
            "average_pages_per_iteration": avg_pages_per_iteration,
            "average_iteration_duration_seconds": avg_iteration_duration,
            "component_totals_seconds": component_totals,
            "component_averages_seconds": component_averages,
            "translation_call_stats": self.profiler.summary(),
            "iteration_details": [result.to_dict() for result in self.results],
        }

        self._print_summary(summary)
        return summary

    def _print_summary(self, summary: Dict) -> None:
        print("\n" + "=" * 60)
        print("TRANSLATION PROFILING SUMMARY")
        print("=" * 60)
        print(
            f"Target Duration:   {summary['target_duration_seconds']:.2f}s | "
            f"Actual: {summary['actual_duration_seconds']:.2f}s"
        )
        print(
            f"Iterations:        {summary['successful_iterations']} success / "
            f"{summary['failed_iterations']} failure"
        )
        print(
            f"Pages Translated:  {summary['total_pages_translated']} | "
            f"Throughput: {summary['throughput_pages_per_minute']:.2f} pages/min"
        )
        print(
            f"Avg Iteration:     {summary['average_iteration_duration_seconds']:.2f}s | "
            f"Avg Pages/Iter: {summary['average_pages_per_iteration']:.2f}"
        )

        print("\nComponent Averages (seconds):")
        if summary['component_averages_seconds']:
            for name, duration in summary['component_averages_seconds'].items():
                print(f"  {name:24s} {duration:8.2f}s")
        else:
            print("  No successful component metrics recorded.")

        stats = summary['translation_call_stats']
        print("\nTranslation Call Metrics:")
        print(f"  Total Calls:           {stats['total_calls']}")
        print(f"  Success / Failure:     {stats['success_count']} / {stats['failure_count']}")
        print(f"  Total Wait Time:       {stats['total_wait_time']:.2f}s")
        print(f"  Average Wait Time:     {stats['average_wait_time'] * 1000:.2f} ms")
        print(f"  Median Wait Time:      {stats['median_wait_time'] * 1000:.2f} ms")
        print(f"  P90 / P95 / P99:       {stats['p90_wait_time'] * 1000:.2f} | "
              f"{stats['p95_wait_time'] * 1000:.2f} | {stats['p99_wait_time'] * 1000:.2f} ms")
        print(f"  Max Wait Time:         {stats['max_wait_time'] * 1000:.2f} ms")
        print(f"  Char Throughput:       {stats['throughput_chars_per_second']:.2f} chars/sec")
        print("=" * 60 + "\n")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Profile PDF translation throughput for a fixed duration",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument("input_pdf", type=str, help="Path to input PDF file")
    parser.add_argument("output_pdf", type=str, help="Base path for output PDF")
    parser.add_argument("--target-lang", required=True, help="Target language")
    parser.add_argument("--source-lang", default="english", help="Source language")
    parser.add_argument(
        "--model",
        default="nllb",
        choices=["nllb", "gemini", "ollama"],
        help="Translation model to use",
    )
    parser.add_argument("--ollama-model", default="gemma3:latest", help="Ollama model name")
    parser.add_argument("--api-key", default=None, help="API key for Gemini")
    parser.add_argument(
        "--pages",
        type=str,
        default="1-30",
        help="Page selection specification, e.g. 1,3,5-7",
    )

    parser.add_argument(
        "--no-text-layer",
        action="store_true",
        help="Disable invisible text layer for glyph alignment (smaller files, non-selectable text)",
    )

    parser.add_argument(
        "--no-optimize",
        action="store_true",
        help="Skip the PDF optimization pass",
    )

    parser.add_argument(
        "--simple-context",
        action="store_true",
        help="Use page-level context only (disables intelligent context manager)",
    )

    parser.add_argument(
        "--no-intelligent-context",
        dest="intelligent_context",
        action="store_false",
        help="Force-disable intelligent context manager even if simple-context is off",
    )

    parser.set_defaults(intelligent_context=True)
    parser.add_argument(
        "--duration",
        type=float,
        default=60.0,
        help="Profiling duration in seconds",
    )
    parser.add_argument(
        "--max-iterations",
        type=int,
        default=None,
        help="Optional cap on number of iterations",
    )
    parser.add_argument(
        "--sleep",
        type=float,
        default=0.0,
        help="Sleep duration in seconds between iterations",
    )
    parser.add_argument(
        "--summary-json",
        type=str,
        default=None,
        help="Optional path to write summary JSON",
    )
    parser.add_argument(
        "--unique-output",
        action="store_true",
        help="Append iteration index to each output PDF filename",
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Display per-iteration progress details",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    if not validate_inputs(args):
        sys.exit(1)

    try:
        selected_pages = parse_page_selection(args.pages)
    except ValueError as exc:
        print(f"Error: Invalid page selection - {exc}", file=sys.stderr)
        sys.exit(1)

    # Estimate total iterations and API calls
    estimated_iterations = max(1, int(args.duration / 2.0))  # Rough estimate: ~2s per iteration
    
    print(f"\n{'='*60}")
    print(f"  PROFILING RUN")
    print(f"{'='*60}")
    print(f"  Duration: {args.duration}s")
    print(f"  Estimated iterations: ~{estimated_iterations}")
    print(f"  Model: {args.model}")
    if args.model == "gemini":
        print(f"  WARNING: This will make multiple API calls to Gemini")
    print(f"{'='*60}\n")
    
    print("\nStarting profiling run...\n")

    runner = ProfilingRunner(args, selected_pages)
    summary = runner.run()

    if args.summary_json:
        output_path = Path(args.summary_json)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with output_path.open("w", encoding="utf-8") as handle:
            json.dump(summary, handle, indent=2)
        if args.verbose:
            print(f"Summary written to {output_path}")


if __name__ == "__main__":
    main()
