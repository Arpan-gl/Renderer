import pytest

from src.translation_engine import TranslationEngine
from src.models import (
    Document,
    Page,
    TextElement,
    BoundingBox,
    FontStyle,
    TextAlignment,
)


class StubClient:
    def __init__(self, mapping):
        self.mapping = mapping
        self.calls = []

    def translate(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        context: str = "",
        element_type: str = "text",
        **kwargs,
    ) -> str:
        self.calls.append(text)
        return self.mapping.get(text, text)


def _make_text_element(text: str, element_type: str) -> TextElement:
    return TextElement(
        text=text,
        bbox=BoundingBox(x=0, y=0, width=200, height=40),
        font=FontStyle(family="Times-Roman", size=12),
        alignment=TextAlignment(horizontal="left"),
        element_type=element_type,
    )


def test_drop_cap_translation_prefixed_word():
    drop_cap = _make_text_element("S", "drop_cap")
    paragraph = _make_text_element("ome hunted for sport", "paragraph")

    page = Page(number=0, width=600, height=800, elements=[drop_cap, paragraph])
    document = Document(pages=[page])

    mapping = {
        "Some hunted for sport": "क\u0941छ लोग शिकार करते थे",
    }
    client = StubClient(mapping)

    engine = TranslationEngine(
        translation_client=client,
        use_cache=False,
        use_intelligent_context=False,
    )

    translated = engine.translate_document(
        document,
        source_lang="english",
        target_lang="hindi",
        parallel=False,
    )

    translated_drop_cap = translated.pages[0].elements[0]
    translated_paragraph = translated.pages[0].elements[1]

    # Ensure the translation client saw the full word including the drop cap prefix
    assert "Some hunted for sport" in client.calls

    # Drop cap should adopt the leading grapheme (क + ु)
    assert translated_drop_cap.text == "क\u0941"

    # Remaining paragraph should start with the rest of the word
    assert translated_paragraph.text.startswith("छ लोग")
    assert (translated_drop_cap.text + translated_paragraph.text).startswith("क\u0941छ")
