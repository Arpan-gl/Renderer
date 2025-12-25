"""
PDF Parser module for extracting content and metadata from PDF files.

This module uses PyMuPDF (fitz) for low-level PDF parsing and pdfplumber
for table detection.
"""

import fitz  # PyMuPDF
import pdfplumber
import re
from typing import List, Dict, Optional, Tuple, Any
from pathlib import Path
from collections import Counter

from .models import (
    Document, Page, TextElement, TableElement, ImageElement,
    BoundingBox, FontStyle, TextAlignment, FontInfo, BorderStyle, Link
)


class PDFParseError(Exception):
    """Exception raised when PDF parsing fails."""
    pass


class PDFParser:
    """Main parser for extracting content from PDF files."""
    
    # Error messages
    _NO_DOC_LOADED = "No PDF document loaded"
    
    def __init__(self):
        """Initialize the PDF parser."""
        self.doc: Optional[fitz.Document] = None
        self.pdf_path: Optional[str] = None
        self.fonts_cache: Dict[str, FontInfo] = {}
    
    def parse(self, pdf_path: str) -> Document:
        """
        Parse a PDF file and return a Document model.
        
        Args:
            pdf_path: Path to the PDF file
            
        Returns:
            Document object containing all extracted content
            
        Raises:
            PDFParseError: If the PDF cannot be parsed
        """
        self.pdf_path = pdf_path
        
        # Validate PDF file exists
        if not Path(pdf_path).exists():
            raise PDFParseError(f"PDF file not found: {pdf_path}")
        
        try:
            # Open PDF with PyMuPDF
            self.doc = fitz.open(pdf_path)
            
            # Check if PDF is encrypted
            if self.doc.is_encrypted:
                raise PDFParseError("Cannot parse encrypted PDF without password")
            
            # Extract fonts first
            fonts = self.extract_fonts()
            
            # Extract all pages
            pages = []
            for page_num in range(len(self.doc)):
                page = self.extract_page(page_num)
                pages.append(page)
            
            # Extract metadata
            metadata = self._extract_metadata()
            
            # Create document
            document = Document(
                pages=pages,
                fonts=fonts,
                metadata=metadata
            )
            
            return document
            
        except fitz.FileDataError as e:
            raise PDFParseError(f"Corrupted or invalid PDF file: {e}")
        except Exception as e:
            raise PDFParseError(f"Failed to parse PDF: {e}")
        finally:
            # Clean up
            if self.doc:
                self.doc.close()
                self.doc = None

    def extract_page(self, page_num: int) -> Page:
        """
        Extract a single page with all elements.
        
        Args:
            page_num: Zero-based page number
            
        Returns:
            Page object with all extracted elements
            
        Raises:
            PDFParseError: If page extraction fails
        """
        if not self.doc:
            raise PDFParseError(self._NO_DOC_LOADED)
        
        if page_num < 0 or page_num >= len(self.doc):
            raise PDFParseError(f"Invalid page number: {page_num}")
        
        try:
            # Get PyMuPDF page
            fitz_page = self.doc[page_num]
            
            # Get page dimensions
            rect = fitz_page.rect
            page_width = rect.width
            page_height = rect.height
            
            # Extract text blocks with positions
            text_elements = self._extract_text_blocks(fitz_page)
            
            # Extract images
            image_elements = self.extract_images(page_num)
            
            # Extract links/annotations
            link_elements = self._extract_links(fitz_page)
            
            # Extract tables using pdfplumber (disabled due to performance issues)
            # table_elements = self._extract_tables_from_page(page_num)
            table_elements = []
            
            # Combine all elements
            all_elements = text_elements + image_elements + table_elements
            
            # Sort all elements by Y-position (top to bottom) to preserve visual order
            # This ensures text above images stays above images in the output
            all_elements.sort(key=lambda elem: elem.bbox.y)
            
            # Create page object
            page = Page(
                number=page_num,
                width=page_width,
                height=page_height,
                elements=all_elements,
                columns=[],  # Column detection will be done by StructureExtractor
                links=link_elements  # Preserve PDF links/annotations
            )
            
            return page
            
        except Exception as e:
            raise PDFParseError(f"Failed to extract page {page_num}: {e}")
    
    def _split_into_sentences(self, text: str) -> List[str]:
        """
        Aggressively split text into individual sentences while preserving context.
        
        Handles:
        - Standard sentence terminators (. ! ?)
        - Abbreviations (Dr., Mr., Mrs., etc.)
        - Decimals and numbers (3.14, $1.50)
        - Ellipsis (...)
        - Quoted sentences
        - Multiple languages
        - Context preservation (merges fragments)
        - Line breaks (for lists and separate items)
        
        Args:
            text: Text to split
            
        Returns:
            List of complete sentences with proper context
        """
        if not text or not text.strip():
            return []
        
        # First check if text has line breaks - if so, split on them first
        # This handles lists and separate items properly
        if '\n' in text:
            lines = text.split('\n')
            all_sentences = []
            for line in lines:
                line = line.strip()
                if not line:
                    continue
                # Split each line into sentences if it contains multiple
                line_sentences = self._split_single_paragraph(line)
                all_sentences.extend(line_sentences)
            return all_sentences
        else:
            # Single paragraph - split normally
            return self._split_single_paragraph(text)
    
    def _split_single_paragraph(self, text: str) -> List[str]:
        """
        Split a single paragraph (no line breaks) into sentences using intelligent pattern matching.
        
        This method uses contextual analysis to identify real sentence boundaries:
        - Detects abbreviations/initials (single letter or short word followed by period)
        - Handles multi-letter abbreviations like "PVT.", "LTD.", "INC."
        - Recognizes decimal numbers (3.14, $1.50)
        - Distinguishes between sentence-ending periods and other uses
        
        Args:
            text: Single paragraph text
            
        Returns:
            List of sentences
        """
        if not text or not text.strip():
            return []
        
        sentences = []
        current_sentence = ""
        
        # Split on major sentence boundaries while preserving structure
        # Pattern matches: period/exclamation/question mark followed by space and capital letter
        # or end of string, but not in abbreviations or decimals
        pattern = r'([.!?।॥؟]+["\')\]]*(?:\s+|$))'
        
        parts = re.split(pattern, text)
        
        i = 0
        while i < len(parts):
            chunk = parts[i]
            
            if not chunk.strip():
                i += 1
                continue
            
            current_sentence += chunk
            
            # Check if this is a sentence terminator
            if i + 1 < len(parts) and re.match(r'[.!?।॥؟]+', parts[i + 1]):
                terminator = parts[i + 1]
                current_sentence += terminator
                
                # Intelligent boundary detection
                is_real_boundary = self._is_sentence_boundary(
                    current_sentence, 
                    parts[i + 2].lstrip() if i + 2 < len(parts) else "",
                    i + 2 >= len(parts)
                )
                
                if is_real_boundary:
                    sentence = current_sentence.strip()
                    if sentence:
                        sentences.append(sentence)
                    current_sentence = ""
                
                i += 2  # Skip the terminator
            else:
                i += 1
        
        # Add remaining text as final sentence
        if current_sentence.strip():
            sentences.append(current_sentence.strip())
        
        # Additional aggressive splitting for very long sentences
        # Split on semicolons, colons, and dashes if sentence is long
        final_sentences = []
        for sentence in sentences:
            if len(sentence) > 100:  # Long sentence threshold reduced for more aggressive splitting
                # Try splitting on semicolon, colon, or em-dash
                sub_parts = re.split(r'([;:—–]\s+)', sentence)
                temp = ""
                for part in sub_parts:
                    temp += part
                    if re.match(r'[;:—–]\s+$', part) and len(temp) > 30:
                        final_sentences.append(temp.strip())
                        temp = ""
                if temp.strip():
                    final_sentences.append(temp.strip())
            else:
                final_sentences.append(sentence)
        
        # Merge very short fragments with previous sentences for better context
        # This ensures complete, meaningful sentences for translation
        merged_sentences = []
        for sentence in final_sentences:
            sentence = sentence.strip()
            if not sentence:
                continue
            
            # If sentence is very short (< 10 chars) and doesn't end with punctuation,
            # merge with previous sentence for context
            if (len(sentence) < 10 and 
                sentence[-1] not in '.!?।॥؟:;' and
                merged_sentences and
                len(merged_sentences[-1]) < 150):
                # Merge with previous sentence to preserve context
                merged_sentences[-1] = merged_sentences[-1] + ' ' + sentence
            else:
                merged_sentences.append(sentence)
        
        # Filter out empty sentences
        return [s for s in merged_sentences if s.strip()]
    
    def _is_sentence_boundary(self, current_text: str, next_text: str, is_end_of_text: bool) -> bool:
        """
        Intelligently determine if a period marks a true sentence boundary.
        
        Uses pattern matching to detect:
        - Abbreviations (single letter: C., multi-letter: PVT., LTD.)
        - Decimal numbers (3.14, $1.50)
        - Common patterns (U.S.A., Ph.D.)
        
        Args:
            current_text: Text ending with a period (or other terminator)
            next_text: Text following the period (if any)
            is_end_of_text: True if this is the end of all text
            
        Returns:
            True if this is a sentence boundary, False otherwise
        """
        # End of text is always a boundary
        if is_end_of_text:
            return True
        
        # No next text means boundary
        if not next_text:
            return True
        
        # Extract the word before the period
        words = current_text.strip().split()
        if not words:
            return True
        
        last_word = words[-1].rstrip('.!?।॥؟')
        
        # Pattern 1: Single letter followed by period (initials)
        # Examples: "C.", "N.", "A."
        if len(last_word) == 1 and last_word.isalpha():
            # Check if next word starts with capital (likely another initial or proper noun)
            if next_text and next_text[0].isupper():
                # This is likely an initial, not a sentence end
                return False
            # If next word is lowercase, it's continuing the sentence
            if next_text and next_text[0].islower():
                return False
        
        # Pattern 2: All caps abbreviation (2-4 letters)
        # Examples: "PVT.", "LTD.", "INC.", "LLC."
        if 2 <= len(last_word) <= 4 and last_word.isupper():
            # Common business/legal abbreviations
            if next_text and next_text[0].isupper():
                # Could be continuation or new sentence
                # Check if it's a common abbreviation pattern
                return len(current_text.strip()) > 50  # Split if sentence is long enough
            if next_text and next_text[0].islower():
                return False
        
        # Pattern 3: Mixed case short word (likely abbreviation)
        # Examples: "Dr.", "Mr.", "Mrs.", "Ms.", "Prof.", "Rev."
        if 2 <= len(last_word) <= 5:
            # Title abbreviations usually followed by name (capital letter)
            if next_text and next_text[0].isupper():
                # Could be a title before a name
                # Use sentence length as heuristic
                return len(current_text.strip()) > 40
        
        # Pattern 4: Decimal number
        # Check if period is within a number context
        # Look back to see if there's a digit before the period
        period_pos = current_text.rfind('.')
        if period_pos > 0:
            char_before = current_text[period_pos - 1]
            if char_before.isdigit():
                # Check if next character is also a digit
                if next_text and next_text[0].isdigit():
                    return False
        
        # Pattern 5: Next text starts with lowercase (continuation)
        if next_text and next_text[0].islower():
            return False
        
        # Pattern 6: Next text starts with number (likely list item)
        if next_text and next_text[0].isdigit():
            return True
        
        # Pattern 7: Upper case followed by upper case with short current sentence
        # Could be initials or acronyms
        if next_text and next_text[0].isupper():
            # If current sentence is very short (< 20 chars), likely part of abbreviation
            if len(current_text.strip()) < 20:
                # Check if it looks like an acronym pattern: "U.S. ARMY"
                if len(last_word) <= 2:
                    return False
            
            # Normal sentence ending with capital letter following
            return True
        
        # Default: treat as boundary
        return True
    
    def _detect_text_alignment(self, lines: List[dict], page_width: float) -> str:
        """
        Detect text alignment from line positions.
        
        Args:
            lines: List of line dictionaries with bbox information
            page_width: Width of the page
            
        Returns:
            Alignment string: 'left', 'right', 'center', or 'justify'
        """
        if not lines or len(lines) < 2:
            return 'left'
        
        # Get line bounding boxes
        line_bboxes = [line.get('bbox') for line in lines if line.get('bbox')]
        if len(line_bboxes) < 2:
            return 'left'
        
        # Calculate left edges, right edges, and widths
        left_edges = [bbox.x for bbox in line_bboxes]
        right_edges = [bbox.x + bbox.width for bbox in line_bboxes]
        widths = [bbox.width for bbox in line_bboxes]
        
        # Tolerance for alignment detection (in points)
        tolerance = 3.0
        
        # Check if left edges are aligned
        left_aligned = max(left_edges) - min(left_edges) < tolerance
        
        # Check if right edges are aligned
        right_aligned = max(right_edges) - min(right_edges) < tolerance
        
        # Check if centered (left and right edges vary but centers align)
        centers = [(bbox.x + bbox.width / 2) for bbox in line_bboxes]
        center_aligned = max(centers) - min(centers) < tolerance
        
        # Detect justified text:
        # - Left edges aligned
        # - Right edges mostly aligned (except possibly last line)
        # - Multiple lines with similar widths
        if left_aligned and len(line_bboxes) >= 2:
            # Check right alignment for all lines except the last
            right_edges_except_last = right_edges[:-1]
            if len(right_edges_except_last) >= 2:
                right_variance = max(right_edges_except_last) - min(right_edges_except_last)
                if right_variance < tolerance:
                    return 'justify'
        
        # Simple alignment detection
        if center_aligned:
            return 'center'
        elif right_aligned and not left_aligned:
            return 'right'
        else:
            return 'left'
    
    def _extract_text_blocks(self, fitz_page: fitz.Page) -> List[TextElement]:
        """
        Extract text blocks with positions and formatting from a page.
        Produces stable bounding boxes that preserve layout and paragraph
        structure while keeping enough context for high quality translations.
        
        Args:
            fitz_page: PyMuPDF page object
            
        Returns:
            List of TextElement objects preserving block-level layout
        """
        text_elements: List[TextElement] = []

        def _span_to_bbox(span: dict) -> Optional[BoundingBox]:
            bbox_data = span.get("bbox")
            if not bbox_data or len(bbox_data) < 4:
                return None
            x0, y0, x1, y1 = bbox_data[:4]
            return BoundingBox(x=x0, y=y0, width=x1 - x0, height=y1 - y0)

        def _combine_bboxes(bboxes: List[BoundingBox]) -> Optional[BoundingBox]:
            valid = [bbox for bbox in bboxes if bbox is not None]
            if not valid:
                return None
            min_x = min(b.x for b in valid)
            min_y = min(b.y for b in valid)
            max_x = max(b.x + b.width for b in valid)
            max_y = max(b.y + b.height for b in valid)
            return BoundingBox(x=min_x, y=min_y, width=max_x - min_x, height=max_y - min_y)

        def _line_height_avg(lines: List[dict]) -> Optional[float]:
            heights = [line.get("bbox").height for line in lines if line.get("bbox")]
            if not heights:
                return None
            return sum(heights) / len(heights)

        blocks = fitz_page.get_text("dict")
        underline_segments = self._extract_horizontal_lines(fitz_page)

        for block in blocks.get("blocks", []):
            if block.get("type") != 0:
                continue

            lines: List[dict] = []

            for line in block.get("lines", []):
                spans = [
                    span for span in line.get("spans", [])
                    if span.get("text") and span.get("text", "").strip()
                ]
                if not spans:
                    continue

                text = "".join(span.get("text", "") for span in spans)
                line_bbox = _combine_bboxes([
                    _span_to_bbox(span) for span in spans
                ])
                lines.append({
                    "text": text,
                    "spans": spans,
                    "bbox": line_bbox
                })

            if not lines:
                continue

            avg_line_height = _line_height_avg(lines)

            # Detect and extract decorative drop caps (single letter spans with large font sizes)
            drop_cap_element: Optional[TextElement] = None
            first_line = lines[0]
            first_span_index = None

            for idx, span in enumerate(first_line["spans"]):
                candidate_text = span.get("text", "")
                if candidate_text and candidate_text.strip():
                    first_span_index = idx
                    break

            if first_span_index is not None:
                drop_span = first_line["spans"][first_span_index]
                drop_text = drop_span.get("text", "").strip()

                other_sizes = [
                    sp.get("size", 0.0)
                    for line in lines
                    for sp in line.get("spans", [])
                    if sp is not drop_span and sp.get("text", "").strip()
                ]
                average_size = sum(other_sizes) / len(other_sizes) if other_sizes else drop_span.get("size", 0.0)

                drop_bbox = _span_to_bbox(drop_span)
                dropcap_height_ok = (
                    drop_bbox is not None and avg_line_height is not None and
                    drop_bbox.height >= avg_line_height * 1.35
                )

                if (
                    len(drop_text) == 1 and drop_text.isalpha() and
                    drop_span.get("size", 0.0) >= average_size * 1.4 and
                    dropcap_height_ok
                ):
                    drop_font = self._extract_font_from_span(drop_span)
                    if drop_bbox:
                        drop_font.underline = self._bbox_has_underline(drop_bbox, underline_segments)
                    drop_cap_element = TextElement(
                        text=drop_text,
                        bbox=drop_bbox if drop_bbox else BoundingBox(0, 0, 0, 0),
                        font=FontStyle(
                            family=drop_font.family,
                            size=drop_font.size,
                            bold=drop_font.bold,
                            italic=drop_font.italic,
                            underline=drop_font.underline,
                            color=drop_font.color
                        ),
                        alignment=TextAlignment(horizontal='left', vertical='top'),
                        element_type='drop_cap'
                    )

                    # Remove drop cap span from line text and spans
                    original_text = first_line["text"] or ""
                    removal = drop_span.get("text", "") or ""
                    if removal and original_text.startswith(removal):
                        first_line["text"] = original_text[len(removal):].lstrip()
                    else:
                        first_line["text"] = original_text

                    del first_line["spans"][first_span_index]
                    first_line["bbox"] = _combine_bboxes([
                        _span_to_bbox(span) for span in first_line["spans"]
                    ])

            # Remove lines that no longer contain spans (could happen after drop cap removal)
            lines = [line for line in lines if line.get("spans")]

            if not lines:
                continue

            remaining_spans = [
                span for line in lines for span in line.get("spans", [])
                if span.get("text", "").strip()
            ]

            span_bboxes = [_span_to_bbox(span) for span in remaining_spans]
            block_bbox = _combine_bboxes(span_bboxes)
            if not block_bbox:
                continue

            list_pattern = re.compile(r'^(?:[\u2022\u2023\u2043\-\*\u2013\u2014]|\(?[0-9]+[\).]|\(?[a-zA-Z][\).])\s+')
            line_infos: List[Dict[str, Any]] = []
            previous_line_bbox: Optional[BoundingBox] = None

            for line in lines:
                raw_text = line.get("text", "") or ""
                stripped = raw_text.strip()
                if not stripped:
                    previous_line_bbox = line.get("bbox")
                    continue

                line_bbox = line.get("bbox")
                width_ratio = 1.0
                if line_bbox and block_bbox.width > 0:
                    width_ratio = min(1.0, max(0.0, line_bbox.width / max(block_bbox.width, 1e-3)))

                gap = None
                if previous_line_bbox and line_bbox:
                    gap = line_bbox.y - (previous_line_bbox.y + previous_line_bbox.height)

                # Extract font style for this line from its spans
                line_spans = line.get("spans", [])
                line_font = self._aggregate_font_style(line_spans) if line_spans else None

                info = {
                    "text": stripped,
                    "raw": raw_text,
                    "width_ratio": width_ratio,
                    "is_list": bool(list_pattern.match(stripped)),
                    "bbox": line_bbox,
                    "gap": gap,
                    "spans": line_spans,
                    "font": line_font,
                }
                line_infos.append(info)
                if line_bbox:
                    previous_line_bbox = line_bbox

            if not line_infos:
                continue

            # Group consecutive lines by style (bold/italic)
            # This ensures "The Rupa Book of" (not bold) and "SHIKAR STORIES" (bold)
            # become separate elements with their correct styles
            style_groups: List[List[Dict[str, Any]]] = []
            current_group: List[Dict[str, Any]] = []
            current_style: Optional[Tuple[bool, bool]] = None  # (bold, italic)
            
            for info in line_infos:
                line_font = info.get("font")
                if line_font:
                    line_style = (line_font.bold, line_font.italic)
                else:
                    line_style = (False, False)
                
                if current_style is None:
                    current_style = line_style
                    current_group = [info]
                elif line_style == current_style:
                    current_group.append(info)
                else:
                    # Style changed - save current group and start new one
                    if current_group:
                        style_groups.append(current_group)
                    current_group = [info]
                    current_style = line_style
            
            # Don't forget the last group
            if current_group:
                style_groups.append(current_group)

            if drop_cap_element:
                text_elements.append(drop_cap_element)

            # Create separate TextElements for each style group
            for group in style_groups:
                # Assemble text for this group
                assembled_text = ""
                for idx, info in enumerate(group):
                    text = info["text"]
                    if not assembled_text:
                        assembled_text = text
                        continue

                    prev = group[idx - 1]
                    separator = "\n"

                    gap_value = info.get("gap")
                    avg_gap_threshold = avg_line_height * 0.6 if avg_line_height else 8.0
                    paragraph_gap_threshold = avg_line_height * 1.1 if avg_line_height else 14.0

                    full_width = (
                        info["width_ratio"] >= 0.78 and prev["width_ratio"] >= 0.78
                    )
                    long_lines = len(text) >= 40 and len(prev["text"]) >= 40

                    tight_gap = gap_value is not None and gap_value <= avg_gap_threshold
                    paragraph_break = gap_value is not None and gap_value >= paragraph_gap_threshold

                    if paragraph_break:
                        separator = "\n\n"
                    elif full_width and long_lines and tight_gap and not info["is_list"] and not prev["is_list"]:
                        separator = "" if assembled_text.endswith('-') else " "
                    elif info["is_list"] and prev["is_list"]:
                        separator = "\n"
                    else:
                        separator = "\n"

                    assembled_text += separator + text

                group_text = assembled_text.strip()
                if not group_text:
                    continue

                # Compute bbox for this group
                group_bboxes = [info["bbox"] for info in group if info.get("bbox")]
                group_bbox = _combine_bboxes(group_bboxes) if group_bboxes else block_bbox
                if not group_bbox:
                    group_bbox = block_bbox

                # Get font style from group's spans
                group_spans = []
                for info in group:
                    group_spans.extend(info.get("spans", []))
                
                underline = self._bbox_has_underline(group_bbox, underline_segments)
                font_info = self._aggregate_font_style(group_spans, underline=underline) if group_spans else self._get_default_font()

                # Detect text alignment from line positions
                group_lines = [{"bbox": info["bbox"], "spans": info.get("spans", [])} for info in group if info.get("bbox")]
                detected_alignment = self._detect_text_alignment(group_lines, fitz_page.rect.width) if group_lines else 'left'
                
                text_elements.append(TextElement(
                    text=group_text,
                    bbox=group_bbox,
                    font=FontStyle(
                        family=font_info.family,
                        size=font_info.size,
                        bold=font_info.bold,
                        italic=font_info.italic,
                        underline=font_info.underline,
                        color=font_info.color
                    ),
                    alignment=TextAlignment(horizontal=detected_alignment),
                    element_type='paragraph'
                ))

        return text_elements
    
    def _extract_font_from_span(self, span: dict) -> FontStyle:
        """
        Extract font styling from a text span.
        
        Args:
            span: PyMuPDF span dictionary
            
        Returns:
            FontStyle object
        """
        font_name = span.get("font", "Times-Roman")
        font_size = span.get("size", 12.0)
        font_flags = span.get("flags", 0)
        color = span.get("color", 0)

        # Parse font flags according to PDF spec (FontDescriptor flags)
        # Commonly observed bits:
        # 0x20 (32) -> Italic, 0x100 (256) -> ForceBold
        is_bold = bool(font_flags & 0x100)
        is_italic = bool(font_flags & 0x20)

        # PyMuPDF sometimes sets alternative bits (legacy behaviour)
        if not is_bold:
            is_bold = bool(font_flags & (1 << 4))
        if not is_italic:
            is_italic = bool(font_flags & (1 << 1))

        font_name_lower = font_name.lower()
        bold_keywords = ("bold", "black", "heavy", "demi", "ultra", "extrabold", "semibold", "extrablack")
        italic_keywords = ("italic", "oblique", "kursiv", "slanted")

        if not is_bold and any(keyword in font_name_lower for keyword in bold_keywords):
            is_bold = True
        if not is_italic and any(keyword in font_name_lower for keyword in italic_keywords):
            is_italic = True

        # Convert color to RGB tuple (0-255 per component)
        if isinstance(color, int):
            r = (color >> 16) & 0xFF
            g = (color >> 8) & 0xFF
            b = color & 0xFF
            rgb_color = (r, g, b)
        elif isinstance(color, (tuple, list)) and len(color) >= 3:
            rgb_components = []
            for component in color[:3]:
                if isinstance(component, float):
                    component = max(0.0, min(component, 1.0)) * 255.0
                rgb_components.append(int(round(max(0.0, min(component, 255.0)))))
            rgb_color = tuple(rgb_components)
        else:
            rgb_color = (0, 0, 0)
        
        # Extract font family (remove style suffixes)
        font_family = font_name.split('-')[0] if '-' in font_name else font_name
        
        return FontStyle(
            family=font_family,
            size=font_size,
            bold=is_bold,
            italic=is_italic,
            underline=False,
            color=rgb_color
        )

    def _aggregate_font_style(self, spans: List[dict], underline: bool = False) -> FontStyle:
        """Aggregate font information from a collection of spans."""
        if not spans:
            default_font = self._get_default_font()
            default_font.underline = underline
            return default_font

        total_weight = 0
        bold_weight = 0
        italic_weight = 0
        size_weighted_sum = 0.0
        family_counter: Counter[str] = Counter()
        color_counter: Counter[Tuple[int, int, int]] = Counter()
        fallback_font: Optional[FontStyle] = None

        for span in spans:
            text = span.get("text", "")
            weight = len(text.strip()) if text else 0
            if weight == 0 and text:
                weight = len(text)
            if weight == 0:
                weight = 1

            span_font = self._extract_font_from_span(span)
            fallback_font = fallback_font or span_font

            total_weight += weight
            size_weighted_sum += span_font.size * weight

            if span_font.bold:
                bold_weight += weight
            if span_font.italic:
                italic_weight += weight

            family_counter[span_font.family] += weight
            color_counter[span_font.color] += weight

        if not fallback_font:
            fallback_font = self._get_default_font()

        if total_weight == 0:
            return FontStyle(
                family=fallback_font.family,
                size=fallback_font.size,
                bold=fallback_font.bold,
                italic=fallback_font.italic,
                underline=underline,
                color=fallback_font.color
            )

        average_size = max(1.0, size_weighted_sum / total_weight)
        dominant_family = family_counter.most_common(1)[0][0] if family_counter else fallback_font.family
        dominant_color = color_counter.most_common(1)[0][0] if color_counter else fallback_font.color

        bold_ratio = bold_weight / total_weight
        italic_ratio = italic_weight / total_weight

        # Use 50% threshold - if majority of text has style, apply it
        return FontStyle(
            family=dominant_family,
            size=average_size,
            bold=bold_ratio >= 0.5,
            italic=italic_ratio >= 0.5,
            underline=underline,
            color=dominant_color
        )

    def _extract_horizontal_lines(self, page: fitz.Page) -> List[Tuple[float, float, float, float]]:
        """Extract horizontal line segments that may represent underlines."""
        segments: List[Tuple[float, float, float, float]] = []

        try:
            drawings = page.get_drawings()
        except Exception:
            return segments

        for drawing in drawings:
            items = drawing.get("items", [])
            line_width = drawing.get("width") or 0.0

            for item in items:
                if not item:
                    continue
                operator = item[0]

                if operator == 'l':
                    start, end = item[1], item[2]
                    if abs(start.y - end.y) <= 2.0:
                        x1, x2 = sorted([start.x, end.x])
                        y = (start.y + end.y) / 2.0
                        segments.append((x1, x2, y, max(line_width, 0.0)))
                elif operator == 're':
                    rect = item[1]
                    height = rect.height
                    width = rect.width
                    if height <= 2.5 and width > height:
                        x1 = min(rect.x0, rect.x1)
                        x2 = max(rect.x0, rect.x1)
                        y = max(rect.y0, rect.y1)
                        thickness = height if height > 0 else line_width
                        segments.append((x1, x2, y - (height / 2.0), max(thickness, 0.0)))

        return segments

    def _bbox_has_underline(
        self,
        bbox: BoundingBox,
        segments: List[Tuple[float, float, float, float]],
        min_overlap_ratio: float = 0.5
    ) -> bool:
        """
        Determine whether a bounding box has an underline segment beneath it.
        """
        if not segments or bbox.width <= 0 or bbox.height <= 0:
            return False

        text_left = bbox.x
        text_right = bbox.x + bbox.width
        text_bottom = bbox.y + bbox.height
        overlap_threshold = max(2.0, bbox.width * min_overlap_ratio)
        vertical_tolerance = max(1.5, bbox.height * 0.2)

        for x1, x2, y, line_width in segments:
            if abs(y - text_bottom) <= (vertical_tolerance + line_width):
                overlap = min(text_right, x2) - max(text_left, x1)
                if overlap >= overlap_threshold:
                    return True

        return False
    
    def _get_default_font(self) -> FontStyle:
        """Return a default font style."""
        return FontStyle(
            family="Times-Roman",
            size=12.0,
            bold=False,
            italic=False
        )

    def extract_fonts(self) -> Dict[str, FontInfo]:
        """
        Extract all fonts used in the document.
        
        Returns:
            Dictionary mapping font names to FontInfo objects
            
        Raises:
            PDFParseError: If font extraction fails
        """
        if not self.doc:
            raise PDFParseError(self._NO_DOC_LOADED)
        
        fonts = {}
        
        try:
            # Iterate through all pages to collect fonts
            for page_num in range(len(self.doc)):
                page = self.doc[page_num]
                
                # Get font list for this page
                font_list = page.get_fonts(full=True)
                
                for font_entry in font_list:
                    # font_entry format: (xref, ext, type, basefont, name, encoding, embedded)
                    if len(font_entry) < 7:
                        continue
                    
                    basefont = font_entry[3]
                    font_name = font_entry[4]
                    encoding = font_entry[5]
                    is_embedded = font_entry[6] == 1
                    
                    # Use basefont as key (more reliable than name)
                    font_key = basefont if basefont else font_name
                    
                    if font_key and font_key not in fonts:
                        # Extract font family
                        font_family = font_key.split('-')[0] if '-' in font_key else font_key
                        
                        # Check if it's a subset (usually has + prefix)
                        is_subset = '+' in font_key
                        
                        fonts[font_key] = FontInfo(
                            name=font_key,
                            family=font_family,
                            is_embedded=is_embedded,
                            is_subset=is_subset,
                            encoding=encoding if encoding else 'utf-8'
                        )
            
            self.fonts_cache = fonts
            return fonts
            
        except Exception as e:
            raise PDFParseError(f"Failed to extract fonts: {e}")
    
    def extract_images(self, page_num: Optional[int] = None) -> List[ImageElement]:
        """
        Extract images from the document or a specific page.
        
        Args:
            page_num: Optional page number (zero-based). If None, extracts from all pages.
            
        Returns:
            List of ImageElement objects
            
        Raises:
            PDFParseError: If image extraction fails
        """
        if not self.doc:
            raise PDFParseError(self._NO_DOC_LOADED)
        
        images = []
        
        try:
            # Determine which pages to process
            if page_num is not None:
                if page_num < 0 or page_num >= len(self.doc):
                    raise PDFParseError(f"Invalid page number: {page_num}")
                pages_to_process = [page_num]
            else:
                pages_to_process = range(len(self.doc))
            
            # Extract images from each page
            for pnum in pages_to_process:
                page = self.doc[pnum]
                image_list = page.get_images(full=True)
                
                for img_index, img_info in enumerate(image_list):
                    try:
                        # img_info format: (xref, smask, width, height, bpc, colorspace, alt, name, filter, bbox)
                        xref = img_info[0]
                        
                        # Extract image data
                        base_image = self.doc.extract_image(xref)
                        image_data = base_image["image"]
                        image_ext = base_image["ext"]
                        
                        # Get image position on page
                        # Try to get bbox from image info
                        img_rects = page.get_image_rects(xref)
                        
                        if img_rects:
                            # Use first rectangle if multiple instances
                            rect = img_rects[0]
                            bbox = BoundingBox(
                                x=rect.x0,
                                y=rect.y0,
                                width=rect.width,
                                height=rect.height
                            )
                        else:
                            # Fallback: use image dimensions
                            bbox = BoundingBox(
                                x=0,
                                y=0,
                                width=img_info[2],
                                height=img_info[3]
                            )
                        
                        # Create image element
                        image_element = ImageElement(
                            image_data=image_data,
                            bbox=bbox,
                            format=image_ext
                        )
                        
                        images.append(image_element)
                        
                    except Exception as e:
                        # Log warning but continue with other images
                        print(f"Warning: Failed to extract image {img_index} from page {pnum}: {e}")
                        continue
            
            return images
            
        except Exception as e:
            raise PDFParseError(f"Failed to extract images: {e}")
    
    def _extract_metadata(self) -> Dict[str, any]:
        """
        Extract PDF metadata.
        
        Returns:
            Dictionary containing metadata
        """
        if not self.doc:
            return {}
        
        metadata = {}
        
        try:
            # Get standard metadata
            meta = self.doc.metadata
            if meta:
                metadata.update(meta)
            
            # Add document info
            metadata['page_count'] = len(self.doc)
            metadata['is_encrypted'] = self.doc.is_encrypted
            metadata['is_pdf'] = self.doc.is_pdf
            
        except Exception as e:
            print(f"Warning: Failed to extract some metadata: {e}")
        
        return metadata

    def _extract_tables_from_page(self, page_num: int) -> List[TableElement]:
        """
        Extract tables from a page using pdfplumber.
        
        Args:
            page_num: Zero-based page number
            
        Returns:
            List of TableElement objects
        """
        if not self.pdf_path:
            return []
        
        tables = []
        
        try:
            # Open PDF with pdfplumber
            with pdfplumber.open(self.pdf_path) as pdf:
                if page_num >= len(pdf.pages):
                    return []
                
                page = pdf.pages[page_num]
                
                # Find tables on the page
                detected_tables = page.find_tables()
                
                for table in detected_tables:
                    try:
                        # Extract table data
                        table_data = table.extract()
                        
                        if not table_data:
                            continue
                        
                        # Get table bounding box
                        bbox = BoundingBox(
                            x=table.bbox[0],
                            y=table.bbox[1],
                            width=table.bbox[2] - table.bbox[0],
                            height=table.bbox[3] - table.bbox[1]
                        )
                        
                        # Convert table data to TextElement cells
                        rows = len(table_data)
                        cols = len(table_data[0]) if table_data else 0
                        
                        cells = []
                        for row_idx, row in enumerate(table_data):
                            cell_row = []
                            for col_idx, cell_text in enumerate(row):
                                if cell_text is None or cell_text.strip() == "":
                                    # Empty cell
                                    cell_row.append(None)
                                else:
                                    # Create TextElement for cell
                                    # Estimate cell position within table
                                    cell_width = bbox.width / cols
                                    cell_height = bbox.height / rows
                                    cell_x = bbox.x + (col_idx * cell_width)
                                    cell_y = bbox.y + (row_idx * cell_height)
                                    
                                    cell_bbox = BoundingBox(
                                        x=cell_x,
                                        y=cell_y,
                                        width=cell_width,
                                        height=cell_height
                                    )
                                    
                                    cell_element = TextElement(
                                        text=str(cell_text).strip(),
                                        bbox=cell_bbox,
                                        font=self._get_default_font(),
                                        alignment=TextAlignment(horizontal='left'),
                                        element_type='paragraph'
                                    )
                                    cell_row.append(cell_element)
                            
                            cells.append(cell_row)
                        
                        # Create border style (default to all borders visible)
                        borders = BorderStyle(
                            top=True,
                            bottom=True,
                            left=True,
                            right=True,
                            width=1.0,
                            color=(0, 0, 0)
                        )
                        
                        # Create table element
                        table_element = TableElement(
                            rows=rows,
                            cols=cols,
                            cells=cells,
                            bbox=bbox,
                            borders=borders
                        )
                        
                        tables.append(table_element)
                        
                    except Exception as e:
                        print(f"Warning: Failed to extract table from page {page_num}: {e}")
                        continue
        
        except Exception as e:
            print(f"Warning: Failed to open PDF with pdfplumber for page {page_num}: {e}")
        
        return tables
    
    def _extract_links(self, fitz_page: fitz.Page) -> List[Link]:
        """
        Extract all links/annotations from a PDF page.
        Preserves internal and external links with their exact destinations.
        
        Args:
            fitz_page: PyMuPDF page object
            
        Returns:
            List of Link objects
        """
        links = []
        
        try:
            # Get all links on the page
            link_list = fitz_page.get_links()
            
            for link_dict in link_list:
                try:
                    # Extract bounding box (rect field contains the link area)
                    rect = link_dict.get('from', None)
                    if not rect:
                        continue
                    
                    bbox = BoundingBox(
                        x=rect.x0 if hasattr(rect, 'x0') else rect[0],
                        y=rect.y0 if hasattr(rect, 'y0') else rect[1],
                        width=(rect.x1 if hasattr(rect, 'x1') else rect[2]) - (rect.x0 if hasattr(rect, 'x0') else rect[0]),
                        height=(rect.y1 if hasattr(rect, 'y1') else rect[3]) - (rect.y0 if hasattr(rect, 'y0') else rect[1])
                    )
                    
                    # Determine link type and extract destination
                    link_kind = link_dict.get('kind', 0)
                    
                    # kind values from PyMuPDF:
                    # LINK_NONE = 0
                    # LINK_GOTO = 1 (internal link to page)
                    # LINK_URI = 2 (external URI/URL)
                    # LINK_LAUNCH = 3 (launch file)
                    # LINK_NAMED = 4 (named destination)
                    # LINK_GOTOR = 5 (go to remote document)
                    
                    if link_kind == 1:  # Internal link (LINK_GOTO)
                        dest_page = link_dict.get('page', None)
                        dest_to = link_dict.get('to', None)
                        
                        # Extract destination coordinates if available
                        dest_x = None
                        dest_y = None
                        dest_zoom = None
                        
                        if dest_to:
                            if hasattr(dest_to, 'x'):
                                dest_x = dest_to.x
                            if hasattr(dest_to, 'y'):
                                dest_y = dest_to.y
                        
                        if dest_page is not None:
                            links.append(Link(
                                bbox=bbox,
                                dest_type='internal',
                                dest_page=dest_page,
                                dest_x=dest_x,
                                dest_y=dest_y,
                                dest_zoom=dest_zoom
                            ))
                    
                    elif link_kind == 2:  # External URI (LINK_URI)
                        dest_uri = link_dict.get('uri', None)
                        if dest_uri:
                            links.append(Link(
                                bbox=bbox,
                                dest_type='uri',
                                dest_uri=dest_uri
                            ))
                    
                    elif link_kind == 4:  # Named destination (LINK_NAMED)
                        # Named destinations are internal references
                        dest_name = link_dict.get('name', None)
                        if dest_name:
                            # Store as URI for now, could be resolved later
                            links.append(Link(
                                bbox=bbox,
                                dest_type='uri',
                                dest_uri=f'#{dest_name}'
                            ))
                    
                    # Note: LINK_LAUNCH and LINK_GOTOR are less common
                    # and can be handled as URIs if needed
                    
                except Exception as e:
                    print(f"Warning: Failed to extract link: {e}")
                    continue
        
        except Exception as e:
            print(f"Warning: Failed to extract links from page: {e}")
        
        return links
