"""
Tests for number mapping functionality in translation.
"""

import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src.gemini_client import TranslationClient


def test_devanagari_to_english_numbers():
    """Test conversion of Devanagari numerals to English numerals."""
    # Create a client (we won't actually make API calls, just test the utility method)
    # Use Ollama to avoid API key requirement for testing
    try:
        client = TranslationClient(model_type="ollama")
    except Exception:
        # If Ollama is not available, create a minimal client for testing
        client = TranslationClient.__new__(TranslationClient)
        client.model_type = "ollama"
    
    # Test cases with Devanagari numerals
    test_cases = [
        # (input, expected_output)
        ("अध्याय १", "अध्याय 1"),
        ("पृष्ठ २", "पृष्ठ 2"),
        ("संख्या ३४५", "संख्या 345"),
        ("वर्ष २०२४", "वर्ष 2024"),
        ("खंड ०१", "खंड 01"),
        ("पाठ १०", "पाठ 10"),
        # Mixed Devanagari numbers
        ("यह १२३ और ४५६ है", "यह 123 और 456 है"),
        # Already English numbers (should remain unchanged)
        ("यह 123 और 456 है", "यह 123 और 456 है"),
        # No numbers
        ("यह केवल टेक्स्ट है", "यह केवल टेक्स्ट है"),
    ]
    
    print("Testing Devanagari to English number conversion:\n")
    all_passed = True
    
    for input_text, expected in test_cases:
        result = client._map_devanagari_to_english_numbers(input_text)
        passed = result == expected
        all_passed = all_passed and passed
        status = "✓" if passed else "✗"
        print(f"{status} Input:    {input_text}")
        print(f"  Expected: {expected}")
        print(f"  Got:      {result}")
        if not passed:
            print(f"  ERROR: Mismatch!")
        print()
    
    return all_passed


def test_roman_numeral_detection():
    """Test detection of Roman numerals in text."""
    try:
        client = TranslationClient(model_type="ollama")
    except Exception:
        client = TranslationClient.__new__(TranslationClient)
        client.model_type = "ollama"
    
    # Test cases for Roman numeral detection
    test_cases = [
        # (text, expected_result)
        ("Chapter I", True),
        ("Volume II", True),
        ("Part III", True),
        ("Book IV", True),
        ("Section V", True),
        ("Episode VI", True),
        ("Act VII", True),
        ("Page VIII", True),
        ("Chapter IX", True),
        ("Volume X", True),
        # Multiple Roman numerals
        ("Chapter I, Section II", True),
        # No Roman numerals
        ("Chapter 1", False),
        ("Volume Two", False),
        ("Page 123", False),
        ("Just text", False),
        # Edge cases
        ("I love this", True),  # "I" is a Roman numeral (standalone)
        ("This is good", False),  # "is" contains 'i' but not standalone Roman
        ("chapter i", True),  # Lowercase (should still detect with re.IGNORECASE)
        ("VOLUME III", True),  # Uppercase
    ]
    
    print("Testing Roman numeral detection:\n")
    all_passed = True
    
    for text, expected in test_cases:
        result = client._contains_roman_numerals(text)
        passed = result == expected
        all_passed = all_passed and passed
        status = "✓" if passed else "✗"
        print(f"{status} Text: '{text}' -> {result} (expected: {expected})")
        if not passed:
            print(f"  ERROR: Expected {expected}, got {result}")
    
    print()
    return all_passed


def main():
    """Run all tests."""
    print("=" * 70)
    print("NUMBER MAPPING TESTS")
    print("=" * 70)
    print()
    
    test1_passed = test_devanagari_to_english_numbers()
    print("-" * 70)
    print()
    
    test2_passed = test_roman_numeral_detection()
    print("-" * 70)
    print()
    
    if test1_passed and test2_passed:
        print("✓ ALL TESTS PASSED!")
        return 0
    else:
        print("✗ SOME TESTS FAILED")
        return 1


if __name__ == "__main__":
    sys.exit(main())
