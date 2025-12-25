from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional, Sequence

import google.generativeai as genai


RECOMMENDED_GEMINI_MODELS: Sequence[str] = (
    "gemini-2.5-flash",
    "gemini-2.5-pro",
    "gemini-2.5-flash-lite"
)


class GeminiModelDiscoveryError(RuntimeError):
    """Raised when Gemini model metadata cannot be retrieved."""


@dataclass(frozen=True)
class GeminiModelInfo:
    """Lightweight container with the most useful Gemini model metadata."""

    name: str
    base_name: str
    display_name: str
    description: str
    input_token_limit: Optional[int]
    output_token_limit: Optional[int]
    supported_generation_methods: Sequence[str]

    def matches(self, identifier: str) -> bool:
        slug = identifier.lower()
        candidates = {
            self.name.lower(),
            self.base_name.lower(),
            self.display_name.lower(),
        }
        return slug in candidates


def fetch_available_gemini_models(api_key: str) -> List[GeminiModelInfo]:
    """Fetch every Gemini model that supports text generation."""

    if not api_key:
        raise GeminiModelDiscoveryError(
            "Gemini API key is required to discover available models."
        )

    try:
        genai.configure(api_key=api_key)
        models = list(genai.list_models())
    except Exception as exc:  # pragma: no cover - underlying SDK raises many types
        raise GeminiModelDiscoveryError(
            f"Failed to fetch Gemini models: {exc}"
        ) from exc

    discovered: List[GeminiModelInfo] = []
    for model in models:
        supported = list(getattr(model, "supported_generation_methods", []) or [])
        if "generateContent" not in supported:
            continue

        name = getattr(model, "name", "") or ""
        if not name:
            continue

        base_name = name.split("/")[-1]
        display_name = getattr(model, "display_name", None) or base_name
        description = getattr(model, "description", None) or ""

        discovered.append(
            GeminiModelInfo(
                name=name,
                base_name=base_name,
                display_name=display_name,
                description=description,
                input_token_limit=getattr(model, "input_token_limit", None),
                output_token_limit=getattr(model, "output_token_limit", None),
                supported_generation_methods=supported,
            )
        )

    if not discovered:
        raise GeminiModelDiscoveryError(
            "No Gemini models supporting text generation were returned by the API."
        )

    return discovered


def select_top_gemini_models(
    models: List[GeminiModelInfo],
    limit: int = 4,
    preferred_keywords: Sequence[str] = RECOMMENDED_GEMINI_MODELS,
) -> List[GeminiModelInfo]:
    """Return a stable top-N slice prioritizing the most capable models first."""

    if limit <= 0:
        return []

    selected: List[GeminiModelInfo] = []
    seen = set()

    def _match_and_add(keyword: str) -> bool:
        lowered = keyword.lower()
        for model in models:
            if model.name in seen:
                continue
            if lowered in model.base_name.lower():
                selected.append(model)
                seen.add(model.name)
                return len(selected) >= limit
        return False

    for keyword in preferred_keywords:
        if _match_and_add(keyword):
            return selected[:limit]

    for model in models:
        if model.name in seen:
            continue
        selected.append(model)
        seen.add(model.name)
        if len(selected) >= limit:
            break

    return selected[:limit]


def find_best_matching_model(
    models: List[GeminiModelInfo],
    identifier: Optional[str],
) -> Optional[GeminiModelInfo]:
    """Resolve a human-provided identifier to the closest available model."""

    if not identifier:
        return None

    lowered = identifier.lower()

    for model in models:
        if model.matches(lowered):
            return model

    for model in models:
        if lowered in model.base_name.lower():
            return model

    return None


__all__ = [
    "GeminiModelDiscoveryError",
    "GeminiModelInfo",
    "fetch_available_gemini_models",
    "select_top_gemini_models",
    "find_best_matching_model",
]
