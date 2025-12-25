# Number Mapping Feature

## Overview

The Translation Service now automatically handles number mapping for Hindi translations, ensuring numbers are displayed in the appropriate format based on the input.

## Features

### 1. Automatic Devanagari to English Number Conversion

When translating to Hindi, any Devanagari numerals (०-९) that appear in the translated output are automatically converted to English/Arabic numerals (0-9).

**Devanagari to English Mapping:**
- ० → 0
- १ → 1
- २ → 2
- ३ → 3
- ४ → 4
- ५ → 5
- ६ → 6
- ७ → 7
- ८ → 8
- ९ → 9

**Example:**
- Input (English): "Chapter 12"
- Translation (Hindi with Devanagari numbers): "अध्याय १२"
- Final Output (After mapping): "अध्याय 12"

### 2. Roman Numeral Preservation

If the input text contains Roman numerals (I, II, III, IV, V, etc.), they are automatically detected and preserved in the translation output.

**Example:**
- Input (English): "Volume III"
- Translation (Hindi): "खंड III"
- Roman numeral "III" is preserved as-is

The system detects Roman numerals using pattern matching and instructs the translation model to preserve them exactly as they appear in the original text.

## Implementation Details

### Key Components

1. **`_contains_roman_numerals(text)`**
   - Detects if input text contains Roman numerals
   - Uses regex pattern `\b[IVXLCDM]+\b` to match standalone Roman numerals
   - Case-insensitive matching

2. **`_map_devanagari_to_english_numbers(text)`**
   - Converts Devanagari numerals to English numerals
   - Applied to all Hindi translations automatically
   - Preserves text structure and formatting

3. **Enhanced Translation Prompt**
   - Automatically adds Roman numeral preservation instruction when detected
   - Ensures translation model understands to keep Roman numerals intact

### Workflow

```
Input Text
    ↓
1. Detect Roman numerals
    ↓
2. Build translation prompt (with Roman numeral instruction if needed)
    ↓
3. Translate using model (Gemini/Ollama)
    ↓
4. Convert any Devanagari numbers to English (for Hindi target)
    ↓
Final Translated Output
```

## Usage

The feature works automatically - no additional configuration or flags are needed. Simply use the translation service as normal:

```powershell
# Activate virtual environment
.\activate.ps1

# Translate a PDF (Gemini - default, requires API key)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --api-key YOUR_KEY

# Or with Ollama (local, no API key needed)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --model ollama --ollama-model gemma3:latest
```

The number mapping is applied automatically via the Hindi `LanguageConfig.postprocess_text()` method in `src/languages/hindi/text_processing.py`.

## Testing

Run the number mapping tests to verify functionality:

```powershell
.\venv\Scripts\python.exe -m pytest tests/test_number_mapping.py -v
```

The test suite includes:
- Devanagari to English number conversion tests
- Roman numeral detection tests
- Edge cases and mixed content scenarios

## Technical Notes

### Why Convert Devanagari Numbers?

1. **Consistency**: English/Arabic numerals (0-9) are more commonly used in digital Hindi text
2. **Readability**: Most readers are familiar with Arabic numerals
3. **Digital Display**: Better support across different fonts and systems
4. **Original Format**: Maintains the number format from the source document

### Roman Numeral Detection

The regex pattern `\b[IVXLCDM]+\b` matches:
- Single Roman numerals: I, V, X, L, C, D, M
- Compound Roman numerals: II, III, IV, VII, IX, XII, etc.
- Word boundaries ensure "I" in "This" doesn't match
- Case-insensitive matching (i, ii, iii, IV, VIII, etc.)

### Supported Characters

**Devanagari Numerals (Unicode U+0966 to U+096F):**
- ० (U+0966) - DEVANAGARI DIGIT ZERO
- १ (U+0967) - DEVANAGARI DIGIT ONE
- २ (U+0968) - DEVANAGARI DIGIT TWO
- ३ (U+0969) - DEVANAGARI DIGIT THREE
- ४ (U+096A) - DEVANAGARI DIGIT FOUR
- ५ (U+096B) - DEVANAGARI DIGIT FIVE
- ६ (U+096C) - DEVANAGARI DIGIT SIX
- ७ (U+096D) - DEVANAGARI DIGIT SEVEN
- ८ (U+096E) - DEVANAGARI DIGIT EIGHT
- ९ (U+096F) - DEVANAGARI DIGIT NINE

**Roman Numerals:**
- I, V, X, L, C, D, M (and combinations)
- Supports both uppercase and lowercase

## Examples

### Example 1: Chapter Numbers
```
Input:     "Chapter 5: The Beginning"
Hindi:     "अध्याय 5: शुरुआत"
```

### Example 2: Roman Numerals
```
Input:     "Volume III, Part II"
Hindi:     "खंड III, भाग II"
```

### Example 3: Mixed Numbers
```
Input:     "Page 123 of Volume IV"
Hindi:     "खंड IV का पृष्ठ 123"
```

### Example 4: Dates
```
Input:     "Published in 2024"
Hindi:     "2024 में प्रकाशित"
```

## Benefits

1. **Automatic**: No manual intervention required
2. **Consistent**: Ensures uniform number representation
3. **Accurate**: Preserves the original number format intent
4. **Flexible**: Handles both standard and Roman numerals
5. **Reliable**: Thoroughly tested with comprehensive test suite

## Future Enhancements

Potential improvements for future versions:
- Support for other Indian scripts (Bengali, Tamil, etc.)
- Configurable number format preference
- Support for ordinal numbers (1st, 2nd, 3rd)
- Date format localization
