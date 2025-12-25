from __future__ import annotations

from typing import Dict


def validate_hindi_output(text: str) -> bool:
    if not text or not text.strip():
        return True

    devanagari_count = 0
    latin_count = 0
    number_count = 0
    other_count = 0

    for char in text:
        if "\u0900" <= char <= "\u097F":
            devanagari_count += 1
        elif char.isalpha() and ("a" <= char.lower() <= "z"):
            latin_count += 1
        elif char.isdigit():
            number_count += 1
        elif not char.isspace():
            other_count += 1

    total_chars = devanagari_count + latin_count + number_count + other_count
    if total_chars == 0:
        return True

    latin_percentage = (latin_count / total_chars) * 100 if total_chars else 0
    devanagari_percentage = (devanagari_count / total_chars) * 100 if total_chars else 0

    if latin_percentage > 20 and devanagari_percentage < 40:
        return False

    if total_chars < 10:
        return True

    return True


DEVANAGARI_TO_ENGLISH_DIGITS: Dict[str, str] = {
    "०": "0",
    "१": "1",
    "२": "2",
    "३": "3",
    "४": "4",
    "५": "5",
    "६": "6",
    "७": "7",
    "८": "8",
    "९": "9",
}


def map_devanagari_to_english_numbers(text: str) -> str:
    if not text:
        return text

    result = text
    for devanagari, english in DEVANAGARI_TO_ENGLISH_DIGITS.items():
        result = result.replace(devanagari, english)
    return result
