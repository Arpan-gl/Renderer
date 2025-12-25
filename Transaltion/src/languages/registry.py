from __future__ import annotations

from typing import Dict, List, Optional, Type, TypeVar

from .base import LanguageConfig

T = TypeVar("T", bound=LanguageConfig)


class LanguageRegistry:
    """Central registry keeping track of available language configs."""

    _configs: Dict[str, LanguageConfig] = {}
    _alias_to_code: Dict[str, str] = {}
    _default_code: Optional[str] = None

    @classmethod
    def register(cls, config_cls: Type[T]) -> Type[T]:
        """Class decorator to register a concrete LanguageConfig."""

        instance = config_cls()
        code = instance.language_code.lower()
        cls._configs[code] = instance

        # Use the first registered language as default unless overridden later.
        if cls._default_code is None:
            cls._default_code = code

        aliases = set([instance.language_code, instance.language_name, *instance.aliases])
        for alias in aliases:
            if alias:
                cls._alias_to_code[alias.lower()] = code

        return config_cls

    @classmethod
    def set_default(cls, language_code: str) -> None:
        code = language_code.lower()
        if code in cls._configs:
            cls._default_code = code

    @classmethod
    def _default(cls) -> LanguageConfig:
        if not cls._configs:
            raise RuntimeError("No languages have been registered.")
        if cls._default_code and cls._default_code in cls._configs:
            return cls._configs[cls._default_code]
        # Fallback to first registered config
        return next(iter(cls._configs.values()))

    @classmethod
    def get(cls, identifier: Optional[str]) -> LanguageConfig:
        if not identifier:
            return cls._default()

        key = identifier.lower()
        code = cls._alias_to_code.get(key, key)
        return cls._configs.get(code, cls._default())

    @classmethod
    def all_configs(cls) -> List[LanguageConfig]:
        return list(cls._configs.values())

    @classmethod
    def available_codes(cls) -> List[str]:
        return list(cls._configs.keys())
