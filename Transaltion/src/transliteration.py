"""Backwards-compatible wrapper for Hindi transliteration utilities."""

from __future__ import annotations

from src.languages.hindi.transliteration import (
    contains_devanagari,
    devanagari_to_hinglish,
)

__all__ = [
    "contains_devanagari",
    "devanagari_to_hinglish",
]