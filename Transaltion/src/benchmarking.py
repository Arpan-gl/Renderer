"""
Benchmarking module for measuring PDF translation performance.

This module provides tools for tracking timing, throughput, and memory usage
during the PDF translation process.
"""

import time
import psutil
from dataclasses import dataclass, field
from typing import Callable, Dict, Optional
from datetime import datetime


@dataclass
class ComponentTiming:
    """Stores timing information for a specific component."""
    name: str
    start_time: Optional[float] = None
    end_time: Optional[float] = None
    duration: float = 0.0
    
    def start(self):
        """Start timing this component."""
        self.start_time = time.time()
    
    def end(self):
        """End timing this component and calculate duration."""
        if self.start_time is None:
            raise ValueError(f"Component '{self.name}' was not started")
        self.end_time = time.time()
        self.duration = self.end_time - self.start_time


@dataclass
class BenchmarkResult:
    """Results from a performance benchmark."""
    total_duration: float
    page_count: int
    pages_per_minute: float
    component_timings: Dict[str, float]
    peak_memory_mb: float
    start_timestamp: str
    end_timestamp: str


@dataclass
class PerformanceBenchmark:
    """
    Tracks performance metrics for PDF translation operations.
    
    Measures:
    - Total processing time
    - Component-level timing (parsing, translation, reconstruction)
    - Pages per minute throughput
    - Memory usage
    """
    
    log_enabled: bool = True
    log_fn: Optional[Callable[[str], None]] = None
    _start_time: Optional[float] = field(default=None, init=False)
    _end_time: Optional[float] = field(default=None, init=False)
    _start_timestamp: Optional[str] = field(default=None, init=False)
    _end_timestamp: Optional[str] = field(default=None, init=False)
    _component_timings: Dict[str, ComponentTiming] = field(default_factory=dict, init=False)
    _process: psutil.Process = field(default=None, init=False)
    _initial_memory_mb: float = field(default=0.0, init=False)
    _peak_memory_mb: float = field(default=0.0, init=False)
    
    def __post_init__(self):
        """Initialize process monitoring."""
        self._process = psutil.Process()
        if self.log_fn is None:
            self.log_fn = print

    def _log(self, message: str):
        """Conditionally log a message based on configuration."""
        if self.log_enabled and self.log_fn:
            self.log_fn(message)
    
    def start_benchmark(self):
        """Start the overall benchmark timing and memory monitoring."""
        self._start_time = time.time()
        self._start_timestamp = datetime.now().isoformat()
        self._initial_memory_mb = self._process.memory_info().rss / 1024 / 1024
        self._peak_memory_mb = self._initial_memory_mb
        self._log(f"[Benchmark] Started at {self._start_timestamp}")
        self._log(f"[Benchmark] Initial memory: {self._initial_memory_mb:.2f} MB")
    
    def end_benchmark(self, page_count: int) -> BenchmarkResult:
        """
        End the benchmark and calculate final metrics.
        
        Args:
            page_count: Number of pages processed
            
        Returns:
            BenchmarkResult with all performance metrics
        """
        if self._start_time is None:
            raise ValueError("Benchmark was not started")
        
        self._end_time = time.time()
        self._end_timestamp = datetime.now().isoformat()
        total_duration = self._end_time - self._start_time
        
        # Update peak memory one final time
        self._update_peak_memory()
        
        # Calculate pages per minute
        pages_per_minute = (page_count / total_duration) * 60 if total_duration > 0 else 0
        
        # Collect component timings
        component_timings = {
            name: timing.duration 
            for name, timing in self._component_timings.items()
        }
        
        result = BenchmarkResult(
            total_duration=total_duration,
            page_count=page_count,
            pages_per_minute=pages_per_minute,
            component_timings=component_timings,
            peak_memory_mb=self._peak_memory_mb,
            start_timestamp=self._start_timestamp,
            end_timestamp=self._end_timestamp
        )
        
        return result
    
    def start_component(self, component_name: str):
        """
        Start timing a specific component.
        
        Args:
            component_name: Name of the component (e.g., 'parsing', 'translation', 'reconstruction')
        """
        if component_name not in self._component_timings:
            self._component_timings[component_name] = ComponentTiming(name=component_name)
        
        self._component_timings[component_name].start()
        self._log(f"[Benchmark] Started component: {component_name}")
    
    def end_component(self, component_name: str):
        """
        End timing a specific component.
        
        Args:
            component_name: Name of the component
        """
        if component_name not in self._component_timings:
            raise ValueError(f"Component '{component_name}' was not started")
        
        self._component_timings[component_name].end()
        duration = self._component_timings[component_name].duration
        self._log(f"[Benchmark] Completed component: {component_name} ({duration:.2f}s)")
        
        # Update peak memory after each component
        self._update_peak_memory()
    
    def _update_peak_memory(self):
        """Update peak memory usage."""
        current_memory_mb = self._process.memory_info().rss / 1024 / 1024
        if current_memory_mb > self._peak_memory_mb:
            self._peak_memory_mb = current_memory_mb
    
    def log_metrics(self, result: BenchmarkResult):
        """
        Log performance metrics in a formatted way.
        
        Args:
            result: BenchmarkResult to log
        """
        self._log("\n" + "=" * 60)
        self._log("PERFORMANCE BENCHMARK RESULTS")
        self._log("=" * 60)
        self._log(f"Start Time:          {result.start_timestamp}")
        self._log(f"End Time:            {result.end_timestamp}")
        self._log(f"Total Duration:      {result.total_duration:.2f} seconds")
        self._log(f"Pages Processed:     {result.page_count}")
        self._log(f"Throughput:          {result.pages_per_minute:.2f} pages/minute")
        self._log(f"Peak Memory Usage:   {result.peak_memory_mb:.2f} MB")
        
        if result.component_timings:
            self._log("\nComponent Breakdown:")
            self._log("-" * 60)
            for component, duration in result.component_timings.items():
                percentage = (duration / result.total_duration * 100) if result.total_duration > 0 else 0
                self._log(f"  {component:20s}: {duration:8.2f}s ({percentage:5.1f}%)")
        
        self._log("=" * 60 + "\n")
    
    def get_current_memory_mb(self) -> float:
        """
        Get current memory usage in MB.
        
        Returns:
            Current memory usage in megabytes
        """
        return self._process.memory_info().rss / 1024 / 1024
    
    def get_peak_memory_mb(self) -> float:
        """
        Get peak memory usage in MB.
        
        Returns:
            Peak memory usage in megabytes
        """
        return self._peak_memory_mb


@dataclass
class MemoryProfiler:
    """
    Monitors memory usage during PDF translation operations.
    
    Tracks:
    - Current memory usage
    - Peak memory usage
    - Memory deltas between operations
    """
    
    _process: psutil.Process = field(default=None, init=False)
    _baseline_memory_mb: float = field(default=0.0, init=False)
    _peak_memory_mb: float = field(default=0.0, init=False)
    _memory_snapshots: Dict[str, float] = field(default_factory=dict, init=False)
    
    def __post_init__(self):
        """Initialize process monitoring."""
        self._process = psutil.Process()
        self._baseline_memory_mb = self.get_current_memory_mb()
        self._peak_memory_mb = self._baseline_memory_mb
    
    def get_current_memory_mb(self) -> float:
        """
        Get current memory usage in MB.
        
        Returns:
            Current memory usage in megabytes
        """
        return self._process.memory_info().rss / 1024 / 1024
    
    def get_peak_memory_mb(self) -> float:
        """
        Get peak memory usage since profiler initialization.
        
        Returns:
            Peak memory usage in megabytes
        """
        self._update_peak()
        return self._peak_memory_mb
    
    def get_memory_delta_mb(self) -> float:
        """
        Get memory increase since baseline.
        
        Returns:
            Memory delta in megabytes
        """
        current = self.get_current_memory_mb()
        return current - self._baseline_memory_mb
    
    def snapshot(self, label: str):
        """
        Take a memory snapshot with a label.
        
        Args:
            label: Description of the snapshot point
        """
        current_memory = self.get_current_memory_mb()
        self._memory_snapshots[label] = current_memory
        self._update_peak()
        print(f"[Memory] {label}: {current_memory:.2f} MB")
    
    def _update_peak(self):
        """Update peak memory if current is higher."""
        current = self.get_current_memory_mb()
        if current > self._peak_memory_mb:
            self._peak_memory_mb = current
    
    def log_memory_summary(self):
        """Log a summary of memory usage."""
        print("\n" + "=" * 60)
        print("MEMORY PROFILING SUMMARY")
        print("=" * 60)
        print(f"Baseline Memory:     {self._baseline_memory_mb:.2f} MB")
        print(f"Peak Memory:         {self._peak_memory_mb:.2f} MB")
        print(f"Memory Increase:     {self.get_memory_delta_mb():.2f} MB")
        
        if self._memory_snapshots:
            print("\nMemory Snapshots:")
            print("-" * 60)
            for label, memory in self._memory_snapshots.items():
                delta = memory - self._baseline_memory_mb
                print(f"  {label:30s}: {memory:8.2f} MB (+{delta:6.2f} MB)")
        
        print("=" * 60 + "\n")
