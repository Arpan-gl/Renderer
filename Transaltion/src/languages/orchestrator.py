from __future__ import annotations

from typing import List, Optional

from .base import LanguageConfig
from .registry import LanguageRegistry


class LanguageOrchestrator:
    """Provides a single entry point for resolving language configs."""

    def get_config(self, language: Optional[str]) -> LanguageConfig:
        return LanguageRegistry.get(language)

    def get_all_configs(self) -> List[LanguageConfig]:
        return LanguageRegistry.all_configs()

    def normalize_code(self, language: Optional[str]) -> str:
        config = self.get_config(language)
        return config.language_code.lower()
