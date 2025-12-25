"""Hindi-specific transliteration and detection helpers."""

from __future__ import annotations

from typing import List

INDEPENDENT_VOWELS = {
    "अ": "a",
    "आ": "aa",
    "इ": "i",
    "ई": "ee",
    "उ": "u",
    "ऊ": "oo",
    "ऋ": "ri",
    "ॠ": "ri",
    "ऌ": "li",
    "ॡ": "li",
    "ए": "e",
    "ऐ": "ai",
    "ओ": "o",
    "औ": "au",
    "ऑ": "o",
    "ऍ": "e",
    "ॐ": "om",
}

MATRAS = {
    "ा": "aa",
    "ि": "i",
    "ी": "ee",
    "ु": "u",
    "ू": "oo",
    "ृ": "ri",
    "ॄ": "ri",
    "ॅ": "e",
    "ॉ": "o",
    "ॆ": "e",
    "ॊ": "o",
    "े": "e",
    "ै": "ai",
    "ो": "o",
    "ौ": "au",
}

CONSONANTS = {
    "क": "k",
    "ख": "kh",
    "ग": "g",
    "घ": "gh",
    "ङ": "ng",
    "च": "ch",
    "छ": "chh",
    "ज": "j",
    "झ": "jh",
    "ञ": "ny",
    "ट": "t",
    "ठ": "th",
    "ड": "d",
    "ढ": "dh",
    "ण": "n",
    "त": "t",
    "थ": "th",
    "द": "d",
    "ध": "dh",
    "न": "n",
    "प": "p",
    "फ": "ph",
    "ब": "b",
    "भ": "bh",
    "म": "m",
    "य": "y",
    "र": "r",
    "ल": "l",
    "व": "v",
    "श": "sh",
    "ष": "sh",
    "स": "s",
    "ह": "h",
    "ळ": "l",
    "क्ष": "ksh",
    "ज्ञ": "gy",
    "त्र": "tr",
    "श्र": "shr",
    "क़": "q",
    "ख़": "kh",
    "ग़": "gh",
    "ज़": "z",
    "ड़": "r",
    "ढ़": "rh",
    "फ़": "f",
    "य़": "y",
}

NUKTA_COMBINATIONS = {
    ("क", "़"): "q",
    ("ख", "़"): "kh",
    ("ग", "़"): "gh",
    ("ज", "़"): "z",
    ("ड", "़"): "r",
    ("ढ", "़"): "rh",
    ("फ", "़"): "f",
    ("य", "़"): "y",
}

DIACRITICS = {
    "ं": "n",
    "ँ": "n",
    "ः": "h",
}

VIRAMA = "्"
WORD_BOUNDARIES = set(" \t\n\r.,;:!?—-–—()[]{}\"'“”‘’…*«»")


def contains_devanagari(text: str) -> bool:
    """Return True if any Devanagari characters appear in *text*."""
    return any("\u0900" <= ch <= "\u097f" for ch in text)


def _merge_vowels(base: str, vowel: str) -> str:
    if not vowel:
        return base
    if base and base[-1] in {"a", "i", "u", "e", "o"}:
        return base + vowel
    return base + vowel


def _should_drop_inherent_vowel(next_char: str) -> bool:
    if not next_char:
        return True
    if next_char in WORD_BOUNDARIES:
        return True
    return False


def _apply_nukta(consonant: str, next_char: str) -> str:
    mapped = NUKTA_COMBINATIONS.get((consonant, next_char))
    return mapped or CONSONANTS.get(consonant, consonant)


def devanagari_to_hinglish(text: str) -> str:
    """Convert basic Hindi text written in Devanagari into Hinglish."""
    if not text:
        return text

    output: List[str] = []
    length = len(text)
    index = 0

    while index < length:
        char = text[index]

        if char in INDEPENDENT_VOWELS:
            output.append(INDEPENDENT_VOWELS[char])
            index += 1
            continue

        if char in CONSONANTS:
            base = CONSONANTS[char]
            index += 1
            if index < length and text[index] == "़":
                base = _apply_nukta(char, "़")
                index += 1

            vowel = ""
            nasal = ""
            drop_inherent = False

            while index < length:
                next_char = text[index]
                if next_char == VIRAMA:
                    drop_inherent = True
                    index += 1
                    break
                if next_char in MATRAS:
                    vowel = _merge_vowels(vowel, MATRAS[next_char])
                    index += 1
                    continue
                if next_char in DIACRITICS:
                    nasal += DIACRITICS[next_char]
                    index += 1
                    continue
                break

            segment = base
            if vowel:
                segment += vowel
            elif not drop_inherent:
                upcoming = text[index] if index < length else ""
                if not _should_drop_inherent_vowel(upcoming):
                    segment += "a"

            segment += nasal
            output.append(segment)
            continue

        if char in MATRAS:
            output.append(MATRAS[char])
            index += 1
            continue

        if char in DIACRITICS:
            output.append(DIACRITICS[char])
            index += 1
            continue

        output.append(char)
        index += 1

    transliterated = "".join(output)
    while "  " in transliterated:
        transliterated = transliterated.replace("  ", " ")
    return transliterated.strip()


__all__ = [
    "contains_devanagari",
    "devanagari_to_hinglish",
]
