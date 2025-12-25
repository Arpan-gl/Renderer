from __future__ import annotations

from pathlib import Path
from typing import Optional


def get_repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def get_fonts_root() -> Path:
    return get_repo_root() / "config" / "fonts"


def normalize_identifier(identifier: Optional[str]) -> Optional[str]:
    return identifier.lower() if identifier else None
