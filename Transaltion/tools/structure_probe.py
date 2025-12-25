import argparse
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from src.pdf_parser import PDFParser
from src.structure_extractor import StructureExtractor
from src.models import TextElement


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("page", type=int, help="Page number (1-indexed)")
    parser.add_argument("input_pdf", nargs="?", default="samples/input.pdf")
    args = parser.parse_args()

    pdf_parser = PDFParser()
    document = pdf_parser.parse(args.input_pdf)

    extractor = StructureExtractor()
    document = extractor.extract_structure(document)

    page_index = args.page - 1
    page = document.pages[page_index]
    text_elements = [elem for elem in page.elements if isinstance(elem, TextElement)]
    sorted_elements = sorted(text_elements, key=lambda e: e.bbox.y)

    for idx, element in enumerate(sorted_elements):
        is_toc = extractor._is_toc_or_index_entry(element, sorted_elements, idx)
        print(f"{idx:02d} | type={element.element_type:<12} toc={is_toc} text={element.text.strip()[:60]}")


if __name__ == "__main__":
    main()
