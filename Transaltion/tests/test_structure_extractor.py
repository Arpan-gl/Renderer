from unittest.mock import MagicMock

from src.structure_extractor import StructureExtractor
from src.translation_engine import TranslationEngine
from src.models import (
    BoundingBox,
    FontStyle,
    TextAlignment,
    TextElement,
    Page,
)


def _make_paragraph(text: str, y: float) -> TextElement:
    return TextElement(
        text=text,
        bbox=BoundingBox(x=72.0, y=y, width=471.0, height=90.0),
        font=FontStyle(family="Times New Roman", size=13.4),
        alignment=TextAlignment(),
        element_type="paragraph",
    )


def test_detect_alignment_prefers_justify_for_dense_body_text():
    """Full-width body paragraphs should be detected as justified, not left or center."""
    extractor = StructureExtractor()
    extractor.average_font_size = 13.0

    base_text = (
        "यह एक लंबा पैराग्राफ है जो कई वाक्यों में फैला हुआ है और जिसे सामान्य "
        "बॉडी टेक्स्ट जैसा दिखना चाहिए ताकि हम देख सकें कि संतुलित मार्जिन के बावजूद "
        "इसे केंद्र-संरेखित न माना जाए। लंबी पंक्तियाँ और पर्याप्त शब्द गणना उस वास्तविक "
        "उदाहरण से मेल खाती हैं जिसने Dracula PDF में समस्या पैदा की थी।"
    )

    para_top = _make_paragraph(base_text + "\n" + base_text, y=180.0)
    para_bottom = _make_paragraph(base_text, y=320.0)

    page = Page(number=0, width=612.0, height=792.0, elements=[para_top, para_bottom])

    alignment = extractor.detect_alignment(para_top, [para_top, para_bottom], page)

    # Full-width body paragraphs with balanced margins should be JUSTIFIED
    assert alignment.horizontal == "justify"


def test_detect_alignment_retains_center_for_short_lines():
    extractor = StructureExtractor()
    extractor.average_font_size = 13.0

    centered = TextElement(
        text="Celebrating the Carpathians",
        bbox=BoundingBox(x=206.0, y=100.0, width=200.0, height=24.0),
        font=FontStyle(family="Times New Roman", size=16.0, bold=True),
        alignment=TextAlignment(horizontal="center"),
        element_type="heading",
    )

    page = Page(number=0, width=612.0, height=792.0, elements=[centered])

    alignment = extractor.detect_alignment(centered, [centered], page)

    assert alignment.horizontal == "center"


def test_multiline_chapter_block_detected_as_toc_entry():
    extractor = StructureExtractor()
    extractor.average_font_size = 13.0

    text = "\n".join([
        "CHAPTER I. Jonathan Harker’s Journal",
        "CHAPTER II. Jonathan Harker’s Journal",
        "CHAPTER XXIV. Dr. Seward’s Phonograph Diary, spoken by Van Helsing",
        "CHAPTER XXV. Dr. Seward’s Diary",
    ])

    element = TextElement(
        text=text,
        bbox=BoundingBox(x=72.0, y=100.0, width=420.0, height=400.0),
        font=FontStyle(family="Times New Roman", size=13.4),
        alignment=TextAlignment(horizontal="left"),
        element_type="paragraph",
    )

    classified = extractor.classify_elements([element])
    classified_element = next(iter(classified.values()))

    assert classified_element.element_type == "toc_entry"


def test_split_multiline_toc_entry_into_individual_lines():
    engine = TranslationEngine(translation_client=MagicMock(), use_cache=False, max_workers=1)

    text = "\n".join([
        "CHAPTER I. Jonathan Harker’s Journal",
        "CHAPTER II. Jonathan Harker’s Journal",
        "CHAPTER III. Jonathan Harker’s Journal",
    ])

    toc_element = TextElement(
        text=text,
        bbox=BoundingBox(x=72.0, y=100.0, width=420.0, height=240.0),
        font=FontStyle(family="Times New Roman", size=13.4),
        alignment=TextAlignment(horizontal="left"),
        element_type="toc_entry",
    )

    page = Page(number=0, width=612.0, height=792.0, elements=[toc_element])

    engine._split_multiline_centered_elements(page)

    texts = [elem.text for elem in page.elements if isinstance(elem, TextElement)]

    assert len(texts) == 3
    assert texts[0].startswith("CHAPTER I")
    assert all(elem.element_type == "toc_entry" for elem in page.elements if isinstance(elem, TextElement))
