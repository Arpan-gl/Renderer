from __future__ import annotations

from typing import List

from src.languages.base import FontFamilyDefinition, LanguageConfig
from src.languages.registry import LanguageRegistry

from .fonts import FALLBACK_FONT, HINDI_FONTS, packaged_font_definitions
from .prompts import INSTRUCTIONS
from .text_processing import map_devanagari_to_english_numbers, validate_hindi_output


@LanguageRegistry.register
class HindiConfig(LanguageConfig):
    @property
    def language_code(self) -> str:
        return "hi"

    @property
    def language_name(self) -> str:
        return "Hindi"

    @property
    def aliases(self) -> List[str]:
        return ["hi", "hindi", "हिंदी"]

    @property
    def standard_fonts(self) -> List[str]:
        return HINDI_FONTS

    @property
    def fallback_fonts(self) -> List[str]:
        return [FALLBACK_FONT]

    @property
    def preferred_font(self) -> str:
        return FALLBACK_FONT

    @property
    def requires_shaping(self) -> bool:
        return True

    def get_prompt_instructions(self) -> List[str]:
        return INSTRUCTIONS

    def validate_output(self, text: str) -> bool:
        return validate_hindi_output(text)

    def postprocess_text(self, text: str) -> str:
        return map_devanagari_to_english_numbers(text)

    def get_packaged_font_families(self) -> List[FontFamilyDefinition]:
        return packaged_font_definitions()
