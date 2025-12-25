from __future__ import annotations

from typing import List

from src.languages.base import LanguageConfig
from src.languages.registry import LanguageRegistry

from .fonts import FALLBACK_FONT, STANDARD_FONTS
from .prompts import INSTRUCTIONS


@LanguageRegistry.register
class EnglishConfig(LanguageConfig):
    @property
    def language_code(self) -> str:
        return "en"

    @property
    def language_name(self) -> str:
        return "English"

    @property
    def standard_fonts(self) -> List[str]:
        return STANDARD_FONTS

    @property
    def fallback_fonts(self) -> List[str]:
        return [FALLBACK_FONT]

    @property
    def preferred_font(self) -> str:
        return FALLBACK_FONT

    def get_prompt_instructions(self) -> List[str]:
        return INSTRUCTIONS
