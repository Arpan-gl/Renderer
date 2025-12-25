"""
Structure Extractor module for analyzing PDF layout and classifying elements.

This module analyzes document structure to identify headings, paragraphs, lists,
multi-column layouts, and other structural elements.
"""

from typing import List, Dict, Tuple, Optional
from collections import defaultdict
import statistics

from .models import (
    Document, Page, TextElement, TableElement, ImageElement,
    Column, TextAlignment, BoundingBox, Margins, CellBorder
)


class StructureExtractor:
    """
    Analyzes document layout and classifies elements into structural types.
    
    This class identifies headings, paragraphs, lists, headers, footers,
    and multi-column layouts using font size, weight, position, and spacing heuristics.
    """
    
    # Thresholds for classification
    HEADING_SIZE_MULTIPLIER = 1.2  # Headings are typically 20% larger than body text
    LIST_INDENT_THRESHOLD = 30  # Minimum indent in points to consider as list
    COLUMN_GAP_THRESHOLD = 30  # Minimum gap between columns in points
    ALIGNMENT_TOLERANCE = 5  # Tolerance for alignment detection in points
    
    # Header/Footer detection thresholds
    HEADER_ZONE_RATIO = 0.12  # Top 12% of page is header zone
    FOOTER_ZONE_RATIO = 0.12  # Bottom 12% of page is footer zone
    HEADER_FOOTER_MAX_LINES = 3  # Maximum lines for header/footer
    PAGE_NUMBER_PATTERNS = [
        r'^\d+$',  # Simple page number
        r'^-\s*\d+\s*-$',  # Dashed page number
        r'^page\s+\d+',  # "Page X"
        r'^\d+\s+of\s+\d+$',  # "X of Y"
        r'^[ivxlcdm]+$',  # Roman numerals (lowercase)
        r'^[IVXLCDM]+$',  # Roman numerals (uppercase)
    ]
    
    # TOC/Index detection patterns
    TOC_KEYWORDS = [
        'contents', 'table of contents', 'index', 'chapter',
        'introduction', 'preface', 'foreword', 'appendix'
    ]
    
    # Author attribution patterns (common prefixes)
    AUTHOR_PREFIXES = [
        'by ', 'author:', 'written by', '—', '– ',
        'translated by', 'edited by', 'illustrated by'
    ]
    
    def __init__(self):
        """Initialize the structure extractor."""
        self.average_font_size: float = 12.0
        self.most_common_font_family: str = ""
        self._page_margin_cache: Dict[int, Tuple[Optional[float], Optional[float]]] = {}
        # Compile page number patterns for efficiency
        import re
        self._page_number_patterns = [re.compile(p, re.IGNORECASE) for p in self.PAGE_NUMBER_PATTERNS]
    
    def extract_structure(self, document: Document) -> Document:
        """
        Extract complete document structure by analyzing all pages.
        
        This orchestrates the analysis process:
        1. Analyze font statistics across document
        2. Detect columns on each page
        3. Classify elements (headings, paragraphs, lists)
        4. Detect alignment properties
        5. Preserve whitespace and page breaks
        
        Args:
            document: Document object from PDF parser
            
        Returns:
            Document with enhanced structure information
        """
        # Analyze document-wide font statistics
        self._analyze_font_statistics(document)
        
        # Process each page
        for page in document.pages:
            # Cache estimated page margins to improve alignment detection
            self._page_margin_cache[page.number] = self._estimate_page_margins(page)

            # Detect multi-column layouts
            columns = self.detect_columns(page)
            page.columns = columns
            
            # Get text elements from page
            text_elements = [elem for elem in page.elements if isinstance(elem, TextElement)]
            
            # Classify elements
            classified_elements = self.classify_elements(text_elements)
            
            # Detect alignment for each element
            for elem_id, classified_elem in classified_elements.items():
                alignment = self.detect_alignment(classified_elem, text_elements, page)
                classified_elem.alignment = alignment
            
            # Replace text elements with classified versions
            page.elements = [
                classified_elements.get(id(elem), elem) if isinstance(elem, TextElement) else elem
                for elem in page.elements
            ]
            
            # Preserve page margins and whitespace
            self.preserve_whitespace(page)
        
        return document
    
    def _analyze_font_statistics(self, document: Document) -> None:
        """
        Analyze font usage across the document to establish baselines.
        
        Args:
            document: Document to analyze
        """
        font_sizes = []
        font_families = []
        
        for page in document.pages:
            for element in page.elements:
                if isinstance(element, TextElement):
                    font_sizes.append(element.font.size)
                    font_families.append(element.font.family)
        
        if font_sizes:
            # Calculate average font size (used for heading detection)
            self.average_font_size = sum(font_sizes) / len(font_sizes)
        
        if font_families:
            # Find most common font family
            family_counts = defaultdict(int)
            for family in font_families:
                family_counts[family] += 1
            self.most_common_font_family = max(family_counts.items(), key=lambda x: x[1])[0]
    
    def detect_columns(self, page: Page) -> List[Column]:
        """
        Identify multi-column layouts on a page.
        
        Analyzes horizontal distribution of text elements to detect columns.
        Uses clustering based on x-coordinates and gaps between text blocks.
        
        Args:
            page: Page to analyze
            
        Returns:
            List of Column objects
        """
        # Get text elements only
        text_elements = [elem for elem in page.elements if isinstance(elem, TextElement)]
        
        if not text_elements:
            return []
        
        # Sort elements by x-coordinate
        sorted_elements = sorted(text_elements, key=lambda e: e.bbox.x)

        def build_column(x_min: float, x_max: float, column_elements: List[TextElement]) -> Optional[Column]:
            if not column_elements:
                return None
            y_min = min(elem.bbox.y for elem in column_elements)
            y_max = max(elem.bbox.y + elem.bbox.height for elem in column_elements)
            width = max(x_max - x_min, 0.1)
            height = max(y_max - y_min, 0.1)
            bbox = BoundingBox(x=x_min, y=y_min, width=width, height=height)
            return Column(
                x=x_min,
                width=width,
                elements=column_elements.copy(),
                bbox=bbox
            )
        
        # Find column boundaries by detecting gaps
        columns = []
        current_column_elements = []
        current_column_x_min = sorted_elements[0].bbox.x
        current_column_x_max = sorted_elements[0].bbox.x + sorted_elements[0].bbox.width
        
        for i, element in enumerate(sorted_elements):
            elem_x_min = element.bbox.x
            elem_x_max = element.bbox.x + element.bbox.width
            
            # Check if this element belongs to current column
            # Element belongs to column if it overlaps or is within threshold
            if elem_x_min <= current_column_x_max + self.COLUMN_GAP_THRESHOLD:
                # Add to current column
                current_column_elements.append(element)
                # Expand column boundaries
                current_column_x_min = min(current_column_x_min, elem_x_min)
                current_column_x_max = max(current_column_x_max, elem_x_max)
            else:
                # Start new column
                if current_column_elements:
                    column = build_column(current_column_x_min, current_column_x_max, current_column_elements)
                    if column:
                        columns.append(column)
                
                # Reset for new column
                current_column_elements = [element]
                current_column_x_min = elem_x_min
                current_column_x_max = elem_x_max
        
        # Add last column
        if current_column_elements:
            column = build_column(current_column_x_min, current_column_x_max, current_column_elements)
            if column:
                columns.append(column)
        
        # If only one column detected, it might not be a multi-column layout
        # Return empty list to indicate single-column layout
        if len(columns) <= 1:
            return []
        
        return columns
    
    def classify_elements(self, text_elements: List[TextElement]) -> Dict[int, TextElement]:
        """
        Categorize text blocks as headings, paragraphs, or lists.
        
        Uses font size, weight, and position heuristics:
        - Headings: Larger font size, often bold, positioned at section starts
        - Lists: Indented, may start with bullets or numbers
        - Paragraphs: Regular body text
        
        Args:
            text_elements: List of text elements to classify
            
        Returns:
            Dictionary mapping element id to classified TextElement
        """
        classified = {}
        
        if not text_elements:
            return classified
        
        # Sort elements by vertical position (top to bottom)
        sorted_elements = sorted(text_elements, key=lambda e: e.bbox.y)
        
        for i, element in enumerate(sorted_elements):
            # Create a copy to modify
            new_element = TextElement(
                text=element.text,
                bbox=element.bbox,
                font=element.font,
                alignment=element.alignment,
                element_type=element.element_type
            )
            
            # Classify based on font properties
            element_type = self._classify_element_type(element, sorted_elements, i)
            new_element.element_type = element_type
            
            classified[id(element)] = new_element
        
        return classified
    
    def _classify_element_type(
        self, 
        element: TextElement, 
        all_elements: List[TextElement], 
        index: int
    ) -> str:
        """
        Classify a single element based on its properties.
        
        Args:
            element: Element to classify
            all_elements: All elements in order
            index: Index of element in all_elements
            
        Returns:
            Element type: 'heading', 'paragraph', 'list_item', 'drop_cap', 'toc_entry', or 'author_attribution'
        """
        # Detect decorative drop caps (single character with noticeably larger size)
        if self._is_drop_cap_candidate(element):
            return 'drop_cap'
        
        # Detect table of contents / index entries
        # These should NOT be justified or merged
        if self._is_toc_or_index_entry(element, all_elements, index):
            return 'toc_entry'
        
        # Detect author attributions ("By Author Name")
        # These should be left-aligned or centered, NOT justified
        if self._is_author_attribution(element):
            return 'author_attribution'

        # Check for heading based on font size
        if element.font.size >= self.average_font_size * self.HEADING_SIZE_MULTIPLIER:
            return 'heading'
        
        # Check for heading based on bold font
        if element.font.bold and element.font.size >= self.average_font_size:
            # Additional check: headings are often shorter
            if len(element.text) < 100:
                return 'heading'
        
        # Check for list item based on indentation
        if self._is_list_item(element, all_elements, index):
            return 'list_item'
        
        # Default to paragraph
        return 'paragraph'
    
    def _is_list_item(
        self, 
        element: TextElement, 
        all_elements: List[TextElement], 
        index: int
    ) -> bool:
        """
        Determine if an element is a list item.
        
        Checks for:
        - Indentation relative to surrounding elements
        - Bullet points or numbering at start of text
        
        Args:
            element: Element to check
            all_elements: All elements in order
            index: Index of element in all_elements
            
        Returns:
            True if element is likely a list item
        """
        text = element.text.strip()
        
        # Check for common list markers
        list_markers = ['•', '◦', '▪', '▫', '–', '-', '*', '→', '⇒']
        if any(text.startswith(marker) for marker in list_markers):
            return True
        
        # Check for numbered lists (e.g., "1.", "a)", "(i)")
        import re
        if re.match(r'^(\d+\.|\d+\)|\([a-z]\)|\([ivxlcdm]+\))\s', text, re.IGNORECASE):
            return True
        
        if index <= 0:
            return False

        # Find the nearest previous element that is meaningfully closer to the margin
        baseline_element: Optional[TextElement] = None
        for prev_idx in range(index - 1, -1, -1):
            candidate = all_elements[prev_idx]
            if self._is_drop_cap_candidate(candidate):
                continue
            indent_gap = element.bbox.x - candidate.bbox.x
            if indent_gap > self.ALIGNMENT_TOLERANCE:
                baseline_element = candidate
                break
        
        if baseline_element is None:
            return False
        
        indent_diff = element.bbox.x - baseline_element.bbox.x
        if indent_diff < self.LIST_INDENT_THRESHOLD:
            return False
        
        current_alignment = getattr(element.alignment, 'horizontal', 'left')
        baseline_alignment = getattr(baseline_element.alignment, 'horizontal', 'left')
        if current_alignment != 'left' or baseline_alignment not in {'left', 'justify'}:
            return False
        
        # Require at least one neighbor with matching indentation to avoid flagging single indented paragraphs
        has_similar_neighbor = False
        if index > 0:
            prev_neighbor = all_elements[index - 1]
            if abs(prev_neighbor.bbox.x - element.bbox.x) <= self.ALIGNMENT_TOLERANCE:
                has_similar_neighbor = True
        if not has_similar_neighbor and index + 1 < len(all_elements):
            next_neighbor = all_elements[index + 1]
            if abs(next_neighbor.bbox.x - element.bbox.x) <= self.ALIGNMENT_TOLERANCE:
                has_similar_neighbor = True
        
        if not has_similar_neighbor:
            return False
        
        return True

    def _is_drop_cap_candidate(self, element: TextElement) -> bool:
        """Heuristic check for drop-cap style glyphs."""
        if not element or not element.text:
            return False

        stripped_text = element.text.strip()
        if len(stripped_text) != 1 or not stripped_text[0].isalpha():
            return False

        return element.font.size >= self.average_font_size * 1.8
    
    def _is_toc_or_index_entry(
        self,
        element: TextElement,
        all_elements: List[TextElement],
        index: int
    ) -> bool:
        """
        Detect table of contents or index entries.
        
        TOC/Index characteristics:
        - Short lines (chapter titles, section names)
        - Multiple sequential short lines with similar formatting
        - Often followed by page numbers or author attributions
        - NOT full-width justified text
        - May contain title case or all caps
        - Typically centered or left-aligned, rarely justified
        
        Args:
            element: Element to check
            all_elements: All elements in order
            index: Index of element in all_elements
            
        Returns:
            True if element is likely a TOC/index entry
        """
        text = element.text.strip()
        text_lower = text.lower()
        words = text.split()
        is_short_line = len(text) < 80 and len(words) <= 10
        lines = [line.strip() for line in text.splitlines() if line.strip()]

        # Pattern 0: Multi-line catalog blocks (TOC pages, book lists, etc.)
        if len(lines) >= 2:
            short_lines = sum(1 for line in lines if len(line) <= 80)
            section_like = sum(1 for line in lines if self._looks_like_section_label(line))
            capitalized_lines = sum(1 for line in lines if line and line[0].isupper())

            multiline_ratio = short_lines / len(lines)
            capitalized_ratio = capitalized_lines / len(lines)

            if (
                multiline_ratio >= 0.6 and
                (section_like >= 2 or capitalized_ratio >= 0.5)
            ):
                return True
        
        # Pattern 1: Very short lines (< 60 chars) that are NOT list items
        # These are often chapter titles or section names in TOC
        if len(text) < 60 and not self._is_list_item(element, all_elements, index):
            # Check for title case or capitalization patterns
            if len(words) <= 8:  # TOC entries are typically short (1-8 words)
                # Count capitalized words (common in titles)
                capitalized_words = sum(1 for word in words if word and word[0].isupper())
                
                # If most words are capitalized, likely a title
                if len(words) > 0 and capitalized_words / len(words) >= 0.5:
                    # Additional check: look at surrounding context
                    # TOC entries often appear in groups
                    if self._has_similar_neighbors(element, all_elements, index, max_distance=3):
                        return True

        # Pattern 1b: Centered short lines in italic/title case clusters (catalog pages)
        if (
            is_short_line and
            element.alignment.horizontal == 'center' and
            element.font.size <= self.average_font_size * 1.1
        ):
            if self._has_similar_neighbors(element, all_elements, index, max_distance=4):
                return True
        
        # Pattern 2: Lines containing TOC keywords
        if any(keyword in text_lower for keyword in self.TOC_KEYWORDS):
            # Verify it's not embedded in a long paragraph
            if len(text) < 100:
                return True
        
        # Pattern 3: Page number patterns (common in TOC)
        # e.g., "Chapter 1 ................ 5" or "Introduction    10"
        import re
        # Look for dots/spaces followed by page numbers at end
        if re.search(r'[\.\s]{3,}\d+\s*$', text):
            return True
        
        # Pattern 4: Sequential short lines with consistent formatting
        # (common in TOC where each line is a chapter/section)
        if is_short_line:
            # Check if this is part of a sequence of similar short lines
            if self._is_part_of_toc_sequence(element, all_elements, index):
                return True
        
        return False

    def _looks_like_section_label(self, line: str) -> bool:
        """Check if a line looks like a chapter/section label."""
        if not line:
            return False
        stripped = line.strip()
        import re
        if re.match(r'^(chapter|section|part|book|appendix|act)\b', stripped, re.IGNORECASE):
            return True
        if re.match(r'^[IVXLCDM]+\b', stripped):  # Roman numerals only
            return True
        # Lines that start with uppercase words followed by numerals ("CHAPTER I.")
        if re.match(r'^[A-Z][A-Z\s\.\-–—]*\b\d+', stripped):
            return True
        return False
    
    def _has_similar_neighbors(
        self,
        element: TextElement,
        all_elements: List[TextElement],
        index: int,
        max_distance: int = 3
    ) -> bool:
        """
        Check if element has neighbors with similar formatting.
        Used to detect groups of TOC entries or similar structural elements.
        """
        similar_count = 0
        
        # Check previous elements
        for i in range(max(0, index - max_distance), index):
            neighbor = all_elements[i]
            if self._is_similar_formatting(element, neighbor):
                similar_count += 1
        
        # Check next elements
        for i in range(index + 1, min(len(all_elements), index + max_distance + 1)):
            neighbor = all_elements[i]
            if self._is_similar_formatting(element, neighbor):
                similar_count += 1
        
        # If 2 or more neighbors have similar formatting, likely part of a group
        return similar_count >= 2
    
    def _is_similar_formatting(
        self,
        elem1: TextElement,
        elem2: TextElement
    ) -> bool:
        """
        Check if two elements have similar formatting.
        Used to detect groups of consistently formatted elements (e.g., TOC entries).
        """
        # Check font size similarity (within 10%)
        size_ratio = elem1.font.size / max(elem2.font.size, 0.1)
        if not (0.9 <= size_ratio <= 1.1):
            return False
        
        # Check if both have same bold/italic style
        if elem1.font.bold != elem2.font.bold or elem1.font.italic != elem2.font.italic:
            return False
        
        # Check if both are similarly short (within 50% length difference)
        len1, len2 = len(elem1.text), len(elem2.text)
        if len1 > 0 and len2 > 0:
            length_ratio = max(len1, len2) / min(len1, len2)
            if length_ratio > 2.0:  # Too different in length
                return False
        
        return True
    
    def _is_part_of_toc_sequence(
        self,
        element: TextElement,
        all_elements: List[TextElement],
        index: int
    ) -> bool:
        """
        Detect if element is part of a TOC sequence (multiple short lines in a row).
        
        TOC sequences typically have:
        - 3+ consecutive short lines
        - Similar formatting
        - Similar lengths
        - Similar vertical spacing
        """
        sequence_count = 1  # Start with current element
        
        # Count consecutive short lines before this element
        i = index - 1
        while i >= 0 and sequence_count < 10:  # Limit search
            prev = all_elements[i]
            # Check if previous is also a short line with similar formatting
            if (len(prev.text.strip()) < 80 and 
                len(prev.text.split()) <= 10 and
                self._is_similar_formatting(element, prev)):
                sequence_count += 1
                i -= 1
            else:
                break
        
        # Count consecutive short lines after this element
        i = index + 1
        while i < len(all_elements) and sequence_count < 10:
            next_elem = all_elements[i]
            # Check if next is also a short line with similar formatting
            if (len(next_elem.text.strip()) < 80 and 
                len(next_elem.text.split()) <= 10 and
                self._is_similar_formatting(element, next_elem)):
                sequence_count += 1
                i += 1
            else:
                break
        
        # If we found 3+ consecutive short lines, likely a TOC sequence
        return sequence_count >= 3
    
    def _is_author_attribution(self, element: TextElement) -> bool:
        """
        Detect author attribution lines (e.g., "By John Doe").
        
        These should NOT be justified - typically centered or left-aligned.
        
        Characteristics:
        - Short lines (< 50 chars)
        - Starts with common attribution prefixes ("By", "—", etc.)
        - Often appears after chapter titles
        - Typically uses same or slightly smaller font than body text
        
        Args:
            element: Element to check
            
        Returns:
            True if element is likely an author attribution
        """
        text = element.text.strip()
        text_lower = text.lower()
        
        # Must be relatively short
        if len(text) > 60:
            return False
        
        # Check for common attribution prefixes
        for prefix in self.AUTHOR_PREFIXES:
            if text_lower.startswith(prefix):
                # Verify it's actually short enough to be an attribution
                # (not a sentence that happens to start with "By")
                if len(text.split()) <= 8:
                    return True
        
        # Pattern: single em-dash or en-dash followed by name
        # (common style for author attributions)
        import re
        if re.match(r'^[—–]\s*[A-Z]', text):
            if len(text.split()) <= 6:
                return True
        
        return False
    
    def detect_alignment(
        self, 
        element: TextElement, 
        all_elements: List[TextElement],
        page: Page
    ) -> TextAlignment:
        """
        Detect text alignment (left, right, center, justify) from text block properties.
        
        Analyzes element position relative to page margins and other elements
        to determine horizontal alignment. Also extracts line spacing and
        paragraph spacing.
        
        Args:
            element: Element to analyze
            all_elements: All text elements on the page
            page: Page containing the element
            
        Returns:
            TextAlignment object with detected properties
        """
        # Detect horizontal alignment
        horizontal_align = self._detect_horizontal_alignment(element, all_elements, page)
        
        # Detect line spacing
        line_spacing = self._detect_line_spacing(element)
        
        # Detect paragraph spacing
        paragraph_spacing = self._detect_paragraph_spacing(element, all_elements)
        
        return TextAlignment(
            horizontal=horizontal_align,
            vertical='top',  # Default vertical alignment
            line_spacing=line_spacing,
            paragraph_spacing=paragraph_spacing
        )
    
    def _detect_horizontal_alignment(
        self, 
        element: TextElement, 
        all_elements: List[TextElement],
        page: Page
    ) -> str:
        """
        Detect horizontal text alignment using direct geometric analysis.
        
        Uses simple, robust heuristics based on:
        1. Distance from page edges (raw margins)
        2. Content width ratio
        3. Margin balance
        
        Does NOT use page padding detection to avoid issues with:
        - Asymmetric layouts (TOC with page numbers)
        - Title pages
        - Mixed content types
        
        Args:
            element: Element to analyze
            page: Page containing the element
            
        Returns:
            Alignment type: 'left', 'right', 'center', or 'justify'
        """
        page_width = max(page.width, 1.0)
        tolerance = float(self.ALIGNMENT_TOLERANCE)
        word_count = len(element.text.split()) if element.text else 0
        body_text_candidate = self._is_body_text_block(element, all_elements, page, word_count)
        
        # Get margins from page edges
        left_margin = max(0.0, element.bbox.x)
        right_margin = max(0.0, page.width - (element.bbox.x + element.bbox.width))
        content_width = element.bbox.width
        content_ratio = content_width / page_width
        
        # Calculate margin difference and balance
        margin_diff = abs(left_margin - right_margin)
        smaller_margin = min(left_margin, right_margin)
        larger_margin = max(left_margin, right_margin)
        
        # --- Detection Logic (Order matters!) ---
        
        # 0. JUSTIFIED TEXT (check first for body paragraphs)
        # Full-width body paragraphs with balanced margins should be JUSTIFIED
        # This is the most common alignment for book/document body text
        if body_text_candidate and content_ratio >= 0.70 and word_count > 10:
            # Balanced margins (diff < 10pt) on wide content = justified body text
            if margin_diff <= 10:
                return 'justify'
        
        # 1. CENTER ALIGNMENT (for narrow/medium content with balanced margins)
        # Centered text has perfectly balanced margins (diff within 2pt or 1%)
        # Content must be narrower than 80.5% - wider content is likely body text
        # Exception: Wider content (80.5%+) with very large margins (> 70pt) can be centered (wide centered blocks)
        balance_tolerance_tight = max(2.0, page_width * 0.01)
        
        if margin_diff <= balance_tolerance_tight:
            # Check content width and margin size
            # Narrow/medium content (< 80.5%) with balanced margins is centered
            if content_ratio < 0.805 and smaller_margin > tolerance * 2:
                # But not if it's body text
                if not body_text_candidate:
                    return 'center'
            # Wider content (80.5%+) with large margins (> 70pt) is also centered
            # (distinguishes from standard body text with 40-60pt margins)
            elif content_ratio >= 0.805 and smaller_margin >= 70 and smaller_margin > tolerance * 2:
                if not body_text_candidate:
                    return 'center'
        
        # 2. JUSTIFIED TEXT
        # Must be wide (70%+ of page) with multiple words
        # Margins should be balanced (justified text has even margins)
        # HOWEVER: Standard body text (40-60pt margins, 70-82% width) with perfectly
        # balanced margins is usually LEFT-aligned with first-line indents, not justified.
        # Justified text typically has narrower margins (20-40pt) or is in columns.
        word_count = len(element.text.split())
        if content_ratio >= 0.70 and word_count > 5:
            # Only classify as JUSTIFY if margins are balanced AND not standard body text
            # Standard body text: 40-60pt margins, 70-85% width → LEFT aligned
            # Justified text: < 40pt margins OR wider content (85%+)
            if margin_diff <= 5:
                # If margins are in standard body range (40-60pt) and content is 70-85% wide,
                # this is likely LEFT-aligned body text with first-line indents
                if smaller_margin >= 40 and smaller_margin <= 60 and content_ratio < 0.85:
                    # Fall through to LEFT detection below
                    pass
                # Narrower margins (< 40pt) with wide content = justified
                elif smaller_margin < 40 and smaller_margin > 20:
                    return 'justify'
                # Very wide content (85%+) with any balanced margins = justified
                elif content_ratio >= 0.85:
                    return 'justify'
        
        # 3. CENTER ALIGNMENT (wider tolerance for narrower content)
        # Margins must be balanced (similar on both sides)
        # Content should not span full width
        # Use percentage-based tolerance for balance (more robust)
        balance_tolerance = max(tolerance * 2, page_width * 0.02)
        
        if margin_diff <= balance_tolerance and content_ratio < 0.70:
            # Both margins should be significant (not at edge)
            if smaller_margin > tolerance * 3:
                if not body_text_candidate:
                    return 'center'
        
        # Special case: Very narrow content with balanced margins
        # (short lines, single words) - likely centered even with small margins
        if margin_diff <= tolerance and content_ratio < 0.30:
            if not body_text_candidate:
                return 'center'
        
        # 3. RIGHT ALIGNMENT
        # Content near right edge with large left margin
        if right_margin <= tolerance * 3 and left_margin > right_margin + tolerance * 5:
            return 'right'
        
        # 4. LEFT ALIGNMENT (default)
        # Content near left edge, or asymmetric margins favoring left
        return 'left'

    def _is_body_text_block(
        self,
        element: TextElement,
        all_elements: List[TextElement],
        page: Page,
        word_count: int
    ) -> bool:
        """Heuristic to detect dense body paragraphs that should stay left-aligned."""
        if not element or not element.text:
            return False

        if element.element_type not in {'paragraph'}:
            return False

        if word_count < 20:
            return False

        lines = [line.strip() for line in element.text.split('\n')]
        meaningful_lines = [line for line in lines if line]
        if len(meaningful_lines) <= 2 and len(element.text.strip()) < 180:
            return False

        content_ratio = element.bbox.width / max(page.width, 1.0)
        if content_ratio < 0.6:
            return False

        return self._has_similar_geometry_neighbor(element, all_elements)

    def _has_similar_geometry_neighbor(
        self,
        element: TextElement,
        all_elements: List[TextElement],
        tolerance: float = 6.0
    ) -> bool:
        """Check if another text block shares the same column geometry."""
        if not all_elements:
            return False

        current_left = element.bbox.x
        current_right = element.bbox.x + element.bbox.width

        min_vertical_gap = max(1.0, element.font.size * 0.2)

        for other in all_elements:
            if other is element:
                continue
            if not isinstance(other, TextElement):
                continue
            if other.element_type != element.element_type:
                continue
            if not other.text:
                continue

            vertical_gap = abs(other.bbox.y - element.bbox.y)
            if vertical_gap < min_vertical_gap:
                continue

            other_left = other.bbox.x
            other_right = other.bbox.x + other.bbox.width

            if abs(other_left - current_left) <= tolerance and abs(other_right - current_right) <= tolerance:
                return True

        return False

    def _estimate_page_margins(self, page: Page) -> Tuple[Optional[float], Optional[float]]:
        """
        Estimate typical page margins for reference only.
        
        Note: This is kept for compatibility but NOT used in alignment detection
        to avoid issues with asymmetric layouts (TOC, title pages, etc.)
        
        Returns:
            Tuple of (left_margin, right_margin) estimates
        """
        text_elements = [elem for elem in page.elements if isinstance(elem, TextElement)]
        if not text_elements:
            return (None, None)

        left_margins: List[float] = []
        right_margins: List[float] = []
        
        for element in text_elements:
            if element.bbox.width <= 0 or page.width <= 0:
                continue
            
            if element.element_type == 'drop_cap' or element.bbox.width < 10:
                continue
            
            left = max(0.0, element.bbox.x)
            right = max(0.0, page.width - (element.bbox.x + element.bbox.width))
            
            if left < page.width:
                left_margins.append(left)
            if right < page.width:
                right_margins.append(right)

        if not left_margins or not right_margins:
            return (None, None)
        
        # Simple minimum approach for reference
        return (min(left_margins), min(right_margins))
    
    def _detect_line_spacing(self, element: TextElement) -> float:
        """
        Detect line spacing within a text element.
        
        Line spacing is typically 1.0 (single), 1.5, or 2.0 (double).
        We estimate based on font size and element height.
        
        Args:
            element: Element to analyze
            
        Returns:
            Line spacing multiplier
        """
        # Estimate number of lines based on text length and element dimensions
        # This is a rough heuristic
        font_size = element.font.size
        element_height = element.bbox.height
        
        # Estimate lines
        estimated_line_height = font_size * 1.2  # Typical line height
        estimated_lines = max(1, element_height / estimated_line_height)
        
        # Calculate spacing multiplier
        if estimated_lines > 1:
            actual_line_height = element_height / estimated_lines
            line_spacing = actual_line_height / font_size
            # Clamp to reasonable values
            return max(1.0, min(3.0, line_spacing))
        
        return 1.0  # Default single spacing
    
    def _detect_paragraph_spacing(
        self, 
        element: TextElement, 
        all_elements: List[TextElement]
    ) -> float:
        """
        Detect spacing between paragraphs.
        
        Measures vertical gap between this element and the next element.
        
        Args:
            element: Current element
            all_elements: All text elements on the page
            
        Returns:
            Paragraph spacing in points
        """
        # Sort elements by vertical position
        sorted_elements = sorted(all_elements, key=lambda e: e.bbox.y)
        
        try:
            current_index = sorted_elements.index(element)
            
            # Find next element
            if current_index < len(sorted_elements) - 1:
                next_element = sorted_elements[current_index + 1]
                
                # Calculate vertical gap
                current_bottom = element.bbox.y + element.bbox.height
                next_top = next_element.bbox.y
                gap = next_top - current_bottom
                
                # Return gap if positive
                return max(0.0, gap)
        except ValueError:
            pass
        
        return 0.0  # No spacing if element not found or is last element
    
    def preserve_whitespace(self, page: Page) -> None:
        """
        Capture page boundaries, margins, and padding around elements.
        
        This method analyzes the page layout to determine:
        - Page margins (top, bottom, left, right)
        - Whitespace around elements
        
        The information is stored in the page's margins attribute and
        is implicitly preserved through element bounding boxes.
        
        Args:
            page: Page to analyze
        """
        # Calculate page margins based on element positions
        margins = self._calculate_page_margins(page)
        page.margins = margins
    
    def _calculate_page_margins(self, page: Page) -> Margins:
        """
        Calculate page margins based on element positions.
        
        Margins are determined by finding the minimum distance from
        page edges to content elements.
        
        Args:
            page: Page to analyze
            
        Returns:
            Margins object with calculated margins
        """
        if not page.elements:
            # No elements, use default margins
            return Margins(top=0.0, bottom=0.0, left=0.0, right=0.0)
        
        # Find content boundaries
        min_x = float('inf')
        max_x = float('-inf')
        min_y = float('inf')
        max_y = float('-inf')
        
        for element in page.elements:
            if isinstance(element, (TextElement, TableElement, ImageElement)):
                bbox = element.bbox
                min_x = min(min_x, bbox.x)
                max_x = max(max_x, bbox.x + bbox.width)
                min_y = min(min_y, bbox.y)
                max_y = max(max_y, bbox.y + bbox.height)
        
        # Calculate margins
        left_margin = min_x if min_x != float('inf') else 0.0
        right_margin = page.width - max_x if max_x != float('-inf') else 0.0
        top_margin = min_y if min_y != float('inf') else 0.0
        bottom_margin = page.height - max_y if max_y != float('-inf') else 0.0
        
        # Ensure non-negative margins
        return Margins(
            top=max(0.0, top_margin),
            bottom=max(0.0, bottom_margin),
            left=max(0.0, left_margin),
            right=max(0.0, right_margin)
        )
