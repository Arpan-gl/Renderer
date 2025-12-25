import argparse
import time

import pytest

from src.profiling_tools import ProfilingTranslationClient, TranslationProfiler


class DummyClient:
    def __init__(self, should_fail: bool = False):
        self.should_fail = should_fail
        self.calls = 0

    def translate(self, text, **kwargs):
        self.calls += 1
        if self.should_fail:
            raise ValueError("boom")
        return (text or "").upper()


def test_translation_profiler_summary():
    profiler = TranslationProfiler()
    profiler.record_call(0.10, 12)
    profiler.record_call(0.20, 24)
    profiler.record_call(0.30, 18, success=False)

    summary = profiler.summary()

    assert summary["total_calls"] == 3
    assert summary["success_count"] == 2
    assert summary["failure_count"] == 1
    assert pytest.approx(summary["total_wait_time"], rel=1e-3) == 0.60
    assert summary["total_characters"] == 54
    assert summary["average_wait_time"] > 0
    assert summary["p95_wait_time"] >= summary["p90_wait_time"]


def test_profiling_translation_client_records_success_and_failure():
    profiler = TranslationProfiler()
    client = ProfilingTranslationClient(DummyClient(), profiler)

    assert client.translate("hello", source_lang="english", target_lang="hindi") == "HELLO"

    failing_client = ProfilingTranslationClient(DummyClient(should_fail=True), profiler)
    with pytest.raises(ValueError):
        failing_client.translate("world", source_lang="english", target_lang="hindi")

    summary = profiler.summary()
    assert summary["total_calls"] == 2
    assert summary["success_count"] == 1
    assert summary["failure_count"] == 1


@pytest.mark.parametrize("use_unique", [False, True])
def test_profiling_runner_aggregates(monkeypatch, tmp_path, use_unique):
    from src import profile_translation
    input_pdf = tmp_path / "input.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n")
    output_pdf = tmp_path / "output.pdf"

    args = argparse.Namespace(
        input_pdf=str(input_pdf),
        output_pdf=str(output_pdf),
        target_lang="hindi",
        source_lang="english",
        model="nllb",
        ollama_model="gemma3:latest",
        api_key=None,
        pages=None,
        duration=5.0,
        max_iterations=2,
        sleep=0.0,
        summary_json=None,
        unique_output=use_unique,
        verbose=False,
    )

    def fake_create_client(self):
        return DummyClient()

    def fake_execute_translation(args, selected_pages, benchmark, translation_client, progress_callback, quiet, api_key):
        if benchmark:
            benchmark.start_component("parsing")
            time.sleep(0.001)
            benchmark.end_component("parsing")
            benchmark.start_component("translation")
            time.sleep(0.002)
            benchmark.end_component("translation")
            benchmark.start_component("reconstruction")
            time.sleep(0.001)
            benchmark.end_component("reconstruction")
            result = benchmark.end_benchmark(page_count=2)
        else:
            result = None
        return {
            "page_count": 2,
            "benchmark_result": result,
            "cache_stats": {"cache_size": 0},
        }

    monkeypatch.setattr(profile_translation.ProfilingRunner, "_create_translation_client", fake_create_client)
    monkeypatch.setattr(profile_translation, "execute_translation", fake_execute_translation)

    runner = profile_translation.ProfilingRunner(args, selected_pages=None)
    summary = runner.run()

    assert summary["iterations_executed"] == 2
    assert summary["successful_iterations"] == 2
    assert summary["failed_iterations"] == 0
    assert summary["total_pages_translated"] == 4
    assert summary["translation_call_stats"]["total_calls"] >= 0
    assert "translation" in summary["component_totals_seconds"]
