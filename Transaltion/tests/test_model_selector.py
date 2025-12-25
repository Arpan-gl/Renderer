from typing import Optional

from src.model_selector import (
    GeminiModelInfo,
    find_best_matching_model,
    select_top_gemini_models,
)


def _make_model(name: str, display_name: Optional[str] = None) -> GeminiModelInfo:
    return GeminiModelInfo(
        name=f"models/{name}",
        base_name=name,
        display_name=display_name or name,
        description="",
        input_token_limit=None,
        output_token_limit=None,
        supported_generation_methods=["generateContent"],
    )


def test_select_top_gemini_models_prioritizes_recommendations():
    models = [
        _make_model("gemini-2.5-flash"),
        _make_model("gemini-2.5-pro"),
        _make_model("gemini-2.5-flash-lite"),
        _make_model("gemini-1.5-pro-latest"),
    ]

    selected = select_top_gemini_models(models, limit=3)
    ordered_names = [model.base_name for model in selected]

    assert ordered_names == [
        "gemini-2.5-flash",
        "gemini-2.5-pro",
        "gemini-2.5-flash-lite",
    ]


def test_select_top_gemini_models_falls_back_when_not_enough_matches():
    models = [
        _make_model("aqua"),
        _make_model("terra"),
        _make_model("ignis"),
    ]

    selected = select_top_gemini_models(models, limit=4)
    assert [model.base_name for model in selected] == ["aqua", "terra", "ignis"]


def test_find_best_matching_model_accepts_partial_identifiers():
    models = [
        _make_model("gemini-2.5-pro", display_name="Gemini 2.5 Pro"),
        _make_model("gemini-2.5-flash-lite", display_name="Gemini 2.5 Flash Lite"),
    ]

    match = find_best_matching_model(models, "gemini-2.5-pro")
    assert match is not None
    assert match.base_name == "gemini-2.5-pro"

    display_match = find_best_matching_model(models, "gemini 2.5 flash lite")
    assert display_match is not None
    assert display_match.base_name == "gemini-2.5-flash-lite"
