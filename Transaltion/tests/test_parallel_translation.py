import pytest

from src.translation_engine import TranslationEngine
from src.models import Document, Page, TextElement, BoundingBox, FontStyle, TextAlignment


class DummyClient:
    supports_batch_translation = False

    def translate(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        context: str = "",
        element_type: str = "text",
    ) -> str:
        return f"{text}|{target_lang}"


def _make_page(number: int) -> Page:
    element = TextElement(
        text=f"Sample text {number}",
        bbox=BoundingBox(x=0, y=0, width=100, height=20),
        font=FontStyle(family="Arial", size=12),
        alignment=TextAlignment(horizontal="left", vertical="top"),
        element_type="paragraph",
    )
    return Page(number=number, width=600, height=800, elements=[element])


def test_translate_document_parallel_returns_all_pages():
    document = Document(pages=[_make_page(0), _make_page(1), _make_page(2)])
    engine = TranslationEngine(
        translation_client=DummyClient(),
        use_cache=False,
        use_intelligent_context=False,
        max_workers=3,
    )

    translated = engine.translate_document(
        document,
        source_lang="english",
        target_lang="hindi",
        parallel=True,
    )

    assert len(translated.pages) == len(document.pages)
    for original, translated_page in zip(document.pages, translated.pages):
        assert translated_page.number == original.number
        assert translated_page.elements
        assert translated_page.elements[0].text.endswith("|hindi")
