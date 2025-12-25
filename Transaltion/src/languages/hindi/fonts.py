from __future__ import annotations

from pathlib import Path
from typing import Dict, List

from src.languages.base import FontFamilyDefinition
from src.languages.utils import get_fonts_root

HINDI_FONTS = [
    "NotoSansDevanagari",
    "TiroDevanagariHindi",
    "NirmalaUI",
    "NotoSans",
    "Mangal",
    "ArialUnicodeMS",
    "DejaVuSans",
]

FALLBACK_FONT = "NotoSansDevanagari"


def _variant_path(directory: Path, filename: str) -> List[str]:
    path = directory / filename
    return [str(path)] if path.exists() else []


def packaged_font_definitions() -> List[FontFamilyDefinition]:
    fonts_root = get_fonts_root()
    definitions: List[FontFamilyDefinition] = []

    tiro_dir = fonts_root / "TiroDevanagariHindi"
    if tiro_dir.exists():
        variants: Dict[str, List[str]] = {}
        for style, filename in {
            "regular": "TiroDevanagariHindi-Regular.ttf",
            "italic": "TiroDevanagariHindi-Italic.ttf",
            "bold": "TiroDevanagariHindi-Bold.ttf",
            "bold_italic": "TiroDevanagariHindi-BoldItalic.ttf",
        }.items():
            paths = _variant_path(tiro_dir, filename)
            if paths:
                variants[style] = paths
        if variants:
            definitions.append(FontFamilyDefinition(name="TiroDevanagariHindi", variants=variants))

    noto_dir = fonts_root / "NotoSansDevanagari"
    user_dir = fonts_root / "NotoSansDevanagari-y"

    regular_paths: List[str] = []
    if user_dir.exists():
        candidate = user_dir / "NotoSansDevanagari-Regular.ttf"
        if candidate.exists():
            regular_paths = [str(candidate)]
        else:
            sfd_candidate = user_dir / "NotoSansDevanagari-Regular.sfd"
            if sfd_candidate.exists():
                print(
                    f"[HindiFonts] Warning: Found SFD source file at {sfd_candidate}, but ReportLab requires .ttf or .otf binaries. Falling back to packaged fonts."
                )

    if not regular_paths and noto_dir.exists():
        candidate = noto_dir / "NotoSansDevanagari-Regular.ttf"
        if candidate.exists():
            regular_paths = [str(candidate)]

    bold_paths: List[str] = []
    if noto_dir.exists():
        candidate = noto_dir / "NotoSansDevanagari-Bold.ttf"
        if candidate.exists():
            bold_paths = [str(candidate)]

    variants = {}
    if regular_paths:
        variants["regular"] = regular_paths
    if bold_paths:
        variants["bold"] = bold_paths

    if variants:
        definitions.append(FontFamilyDefinition(name="NotoSansDevanagari", variants=variants))

    return definitions
