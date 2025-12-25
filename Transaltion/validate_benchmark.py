"""
Validation script to check for syntax and import errors without running API calls.
"""
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent))

print("Validating imports...")

try:
    from src.multi_model_benchmark import (
        NetworkStats,
        ResourceMonitor,
        RateLimiter,
        ModelBenchmarkResult,
        MultiModelBenchmark
    )
    print("✓ All classes imported successfully")
except ImportError as e:
    print(f"✗ Import error: {e}")
    sys.exit(1)

try:
    from src.gemini_client import TranslationClient
    from src.pdf_parser import PDFParser
    from src.profiling_tools import TranslationProfiler, ProfilingTranslationClient
    from src.pdf_reconstructor import PDFReconstructor
    from src.models import Document
    print("✓ All dependencies imported successfully")
except ImportError as e:
    print(f"✗ Dependency import error: {e}")
    sys.exit(1)

print("\nValidating class instantiation...")

try:
    # Test RateLimiter
    rate_limiter = RateLimiter(max_requests=10, time_window=60.0)
    print("✓ RateLimiter initialized")
    
    # Test ResourceMonitor
    monitor = ResourceMonitor()
    print("✓ ResourceMonitor initialized")
    
    # Test NetworkStats
    stats = NetworkStats(bytes_sent=100, bytes_received=200)
    delta = stats.delta(NetworkStats())
    print("✓ NetworkStats working")
    
except Exception as e:
    print(f"✗ Class instantiation error: {e}")
    sys.exit(1)

print("\nValidating method signatures...")

try:
    # Check if MultiModelBenchmark has correct methods
    benchmark = MultiModelBenchmark.__init__
    assert benchmark is not None
    print("✓ MultiModelBenchmark.__init__ exists")
    
    benchmark_model = MultiModelBenchmark.benchmark_model
    assert benchmark_model is not None
    print("✓ MultiModelBenchmark.benchmark_model exists")
    
    benchmark_all = MultiModelBenchmark.benchmark_all_models
    assert benchmark_all is not None
    print("✓ MultiModelBenchmark.benchmark_all_models exists")
    
except Exception as e:
    print(f"✗ Method signature error: {e}")
    sys.exit(1)

print("\n" + "="*60)
print("✓ ALL VALIDATIONS PASSED")
print("="*60)
print("\nThe benchmark script should be ready to run.")
print("No API calls were made during validation.")
