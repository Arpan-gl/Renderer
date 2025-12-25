"""Utilities for profiling translation performance."""

from __future__ import annotations

import math
import statistics
import time
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List

from src.gemini_client import TranslationClient


@dataclass
class TranslationProfiler:
    """Collects metrics about translation client calls."""

    durations: List[float] = field(default_factory=list)
    text_lengths: List[int] = field(default_factory=list)
    success_count: int = 0
    failure_count: int = 0

    def record_call(self, duration: float, text_length: int, success: bool = True) -> None:
        """Record a translation call."""
        self.durations.append(duration)
        self.text_lengths.append(max(0, text_length))
        if success:
            self.success_count += 1
        else:
            self.failure_count += 1

    @property
    def total_calls(self) -> int:
        return self.success_count + self.failure_count

    @property
    def total_duration(self) -> float:
        return sum(self.durations)

    @property
    def total_characters(self) -> int:
        return sum(self.text_lengths)

    def average_duration(self) -> float:
        return statistics.mean(self.durations) if self.durations else 0.0

    def median_duration(self) -> float:
        return statistics.median(self.durations) if self.durations else 0.0

    def min_duration(self) -> float:
        return min(self.durations) if self.durations else 0.0

    def max_duration(self) -> float:
        return max(self.durations) if self.durations else 0.0

    def percentile(self, percentile: float) -> float:
        if not self.durations:
            return 0.0
        if not 0 <= percentile <= 100:
            raise ValueError("percentile must be between 0 and 100")
        sorted_values = sorted(self.durations)
        if not sorted_values:
            return 0.0
        k = (len(sorted_values) - 1) * (percentile / 100.0)
        f = math.floor(k)
        c = math.ceil(k)
        if f == c:
            return sorted_values[int(k)]
        d0 = sorted_values[f] * (c - k)
        d1 = sorted_values[c] * (k - f)
        return d0 + d1

    def throughput_chars_per_second(self) -> float:
        total_time = self.total_duration
        if total_time <= 0:
            return 0.0
        return self.total_characters / total_time

    def summary(self) -> Dict[str, Any]:
        """Return a dictionary of summarised statistics."""
        return {
            "total_calls": self.total_calls,
            "success_count": self.success_count,
            "failure_count": self.failure_count,
            "total_wait_time": self.total_duration,
            "average_wait_time": self.average_duration(),
            "median_wait_time": self.median_duration(),
            "min_wait_time": self.min_duration(),
            "max_wait_time": self.max_duration(),
            "p90_wait_time": self.percentile(90),
            "p95_wait_time": self.percentile(95),
            "p99_wait_time": self.percentile(99),
            "total_characters": self.total_characters,
            "throughput_chars_per_second": self.throughput_chars_per_second(),
        }


class ProfilingTranslationClient:
    """Wraps a TranslationClient to record timing information."""

    def __init__(self, base_client: TranslationClient, profiler: TranslationProfiler):
        self._client = base_client
        self._profiler = profiler

    def translate(self, *args: Any, **kwargs: Any):
        start = time.perf_counter()
        success = True
        text_arg = ""
        if args:
            text_arg = args[0] or ""
        elif "text" in kwargs:
            text_arg = kwargs.get("text") or ""
        try:
            return self._client.translate(*args, **kwargs)
        except Exception:
            success = False
            raise
        finally:
            duration = time.perf_counter() - start
            self._profiler.record_call(duration, len(text_arg), success=success)

    def __getattr__(self, item: str):
        return getattr(self._client, item)

    @property
    def base_client(self) -> TranslationClient:
        return self._client


def aggregate_component_timings(results: Iterable[Dict[str, float]]) -> Dict[str, float]:
    """Aggregate component durations across iterations."""
    totals: Dict[str, float] = {}
    for timing in results:
        for name, duration in timing.items():
            totals[name] = totals.get(name, 0.0) + duration
    return totals


def average_component_timings(
    totals: Dict[str, float],
    count: int
) -> Dict[str, float]:
    if count <= 0:
        return {name: 0.0 for name in totals}
    return {name: duration / count for name, duration in totals.items()}
