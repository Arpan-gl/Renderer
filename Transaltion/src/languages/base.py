from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Dict, List


@dataclass(frozen=True)
class FontFamilyDefinition:
    """Describes a packaged font family and its style variants."""

    name: str
    variants: Dict[str, List[str]]


class LanguageConfig(ABC):
    """Abstract contract for all language-specific components."""

    @property
    @abstractmethod
    def language_code(self) -> str:
        """Return the ISO language code (e.g., 'en', 'hi')."""

    @property
    @abstractmethod
    def language_name(self) -> str:
        """Return the human-friendly language name."""

    @property
    def aliases(self) -> List[str]:
        """Optional additional identifiers for this language."""
        return [self.language_code, self.language_name]

    @property
    def standard_fonts(self) -> List[str]:
        """Ordered list of preferred fonts for this language."""
        return []

    @property
    def fallback_fonts(self) -> List[str]:
        """List of fallback fonts if preferred ones are missing."""
        return []

    @property
    def preferred_font(self) -> str:
        """Primary font to use when no mapping is available."""
        return self.fallback_fonts[0] if self.fallback_fonts else "Helvetica"

    @property
    def requires_shaping(self) -> bool:
        """Whether glyph shaping is required for this language."""
        return False

    def get_prompt_instructions(self) -> List[str]:
        """Language-specific instructions appended to translation prompts."""
        return []

    def validate_output(self, text: str) -> bool:
        """Validate model output for this language."""
        return True

    def postprocess_text(self, text: str) -> str:
        """Apply language-specific post-processing to translated text."""
        return text

    def get_packaged_font_families(self) -> List[FontFamilyDefinition]:
        """Return packaged font families that should be registered."""
        return []
