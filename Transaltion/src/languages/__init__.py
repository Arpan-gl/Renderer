from __future__ import annotations

from .orchestrator import LanguageOrchestrator

# Register built-in languages
from . import english as _english  # noqa: F401
from . import hindi as _hindi  # noqa: F401

language_orchestrator = LanguageOrchestrator()

__all__ = ["LanguageOrchestrator", "language_orchestrator"]
