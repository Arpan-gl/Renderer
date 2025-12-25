"""
Translation engine for processing PDF documents.

This module provides the main translation orchestration, including document-level
translation, element-level translation, caching, and batch processing.
"""

from typing import List, Dict, Optional, Union, Any, Tuple
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
from copy import deepcopy
import time
import unicodedata
import re
import math
from tqdm import tqdm

from src.models import (
    Document, Page, TextElement, TableElement, ImageElement, BoundingBox, DropCapLayout
)
from src.font_manager import FontManager
from src.text_renderer import TextRenderer
from src.gemini_client import TranslationClient, TranslationClientError
from src.context_manager import ContextManager, ContextLevel


class TranslationCache:
    """
    Cache for storing translations to avoid redundant API calls.
    
    Uses text content hash as key to identify duplicate translations.
    """
    
    def __init__(self):
        """Initialize empty cache."""
        self._cache: Dict[str, str] = {}
    
    def _generate_key(self, text: str, source_lang: str, target_lang: str) -> str:
        """
        Generate cache key from text and language pair.
        
        Args:
            text: Text to translate.
            source_lang: Source language.
            target_lang: Target language.
            
        Returns:
            Cache key string.
        """
        # Create a unique key based on text content and language pair
        content = f"{source_lang}:{target_lang}:{text}"
        return hashlib.md5(content.encode('utf-8')).hexdigest()
    
    def get(self, text: str, source_lang: str, target_lang: str) -> Optional[str]:
        """
        Retrieve translation from cache.
        
        Args:
            text: Original text.
            source_lang: Source language.
            target_lang: Target language.
            
        Returns:
            Cached translation if found, None otherwise.
        """
        key = self._generate_key(text, source_lang, target_lang)
        return self._cache.get(key)
    
    def set(self, text: str, source_lang: str, target_lang: str, translation: str):
        """
        Store translation in cache.
        
        Args:
            text: Original text.
            source_lang: Source language.
            target_lang: Target language.
            translation: Translated text.
        """
        key = self._generate_key(text, source_lang, target_lang)
        self._cache[key] = translation
    
    def clear(self):
        """Clear all cached translations."""
        self._cache.clear()
    
    def size(self) -> int:
        """Return number of cached translations."""
        return len(self._cache)


class TranslationEngine:
    """
    Main translation engine for PDF documents.
    
    Orchestrates translation of entire documents, pages, and individual elements
    with caching and parallel processing support.
    """

    DROP_CAP_PREFIX_CHARS = {
        '"', "'", "“", "”", "‘", "’", "«", "»", "„", "‹", "›",
        "(", "[", "{", ")", "]", "}", "-", "—", "–", "•"
    }
    PARAGRAPH_BREAK_PATTERN = re.compile(r'(?:\r?\n\s*){2,}')
    
    def __init__(
        self,
        translation_client: Optional[TranslationClient] = None,
        use_cache: bool = True,
        max_workers: int = 10,
        use_intelligent_context: bool = True
    ):
        """
        Initialize translation engine.
        
        Args:
            translation_client: TranslationClient instance. If None, creates a new one.
            use_cache: Whether to use translation caching.
            max_workers: Maximum number of parallel workers for batch translation.
            use_intelligent_context: Whether to use intelligent context management.
        """
        self.client = translation_client or TranslationClient()
        self.cache = TranslationCache() if use_cache else None
        self.max_workers = max_workers
        self.font_manager = FontManager()
        self.text_renderer = TextRenderer(self.font_manager)
        self.context_manager = ContextManager() if use_intelligent_context else None
    
    def translate_document(
        self,
        document: Document,
        source_lang: str,
        target_lang: str,
        parallel: bool = True,
        progress_callback=None
    ) -> Document:
        """
        Translate entire document.
        
        Args:
            document: Document to translate.
            source_lang: Source language (e.g., 'English', 'Hindi').
            target_lang: Target language (e.g., 'English', 'Hindi').
            parallel: Whether to use parallel processing for pages.
            progress_callback: Optional callback function(current, total) for progress updates.
            
        Returns:
            New Document with translated content.
        """
        # Create a deep copy to avoid modifying original
        translated_doc = deepcopy(document)
        
        if parallel and len(translated_doc.pages) > 1:
            # Translate pages in parallel
            translated_doc.pages = self._translate_pages_parallel(
                translated_doc.pages, source_lang, target_lang, progress_callback
            )
        else:
            # Translate pages sequentially
            # Count total text elements for progress tracking
            total_elements = sum(
                sum(1 for elem in page.elements if isinstance(elem, (TextElement, TableElement)))
                for page in translated_doc.pages
            )
            elements_processed = 0
            
            page_iterator = tqdm(
                translated_doc.pages, 
                desc="Translating", 
                unit="page",
                postfix={'elements': f"0/{total_elements}"},
                disable=progress_callback is not None
            )
            for i, page in enumerate(page_iterator):
                page_elements = sum(1 for elem in page.elements if isinstance(elem, (TextElement, TableElement)))
                translated_doc.pages[i] = self._translate_page(
                    page, source_lang, target_lang
                )
                elements_processed += page_elements
                page_iterator.set_postfix({'elements': f"{elements_processed}/{total_elements}"})
                if progress_callback:
                    detail = {
                        'mode': 'sequential',
                        'page_index': i,
                        'page_number': getattr(page, 'number', i) + 1,
                        'elements_in_page': page_elements,
                        'elements_processed': elements_processed,
                        'total_elements': total_elements,
                    }
                    self._dispatch_progress(progress_callback, i + 1, len(translated_doc.pages), detail)
        
        return translated_doc
    
    def _translate_pages_parallel(
        self,
        pages: List[Page],
        source_lang: str,
        target_lang: str,
        progress_callback=None
    ) -> List[Page]:
        """
        Translate multiple pages in parallel.
        
        Args:
            pages: List of pages to translate.
            source_lang: Source language.
            target_lang: Target language.
            progress_callback: Optional callback function(current, total) for progress updates.
            
        Returns:
            List of translated pages in original order.
        """
        translated_pages = [None] * len(pages)
        
        # Count total text elements for progress tracking
        total_elements = sum(
            sum(1 for elem in page.elements if isinstance(elem, (TextElement, TableElement)))
            for page in pages
        )
        page_element_counts = [
            sum(1 for elem in page.elements if isinstance(elem, (TextElement, TableElement)))
            for page in pages
        ]
        elements_processed = 0
        
        with ThreadPoolExecutor(max_workers=self.max_workers) as executor:
            # Submit all page translation tasks
            future_to_index = {
                executor.submit(
                    self._translate_page, page, source_lang, target_lang
                ): i
                for i, page in enumerate(pages)
            }
            
            # Collect results as they complete
            iterator = as_completed(future_to_index)
            if progress_callback is None:
                iterator = tqdm(
                    iterator, 
                    total=len(pages), 
                    desc="Translating", 
                    unit="page",
                    postfix={'elements': f"0/{total_elements}"}
                )

            for i, future in enumerate(iterator):
                index = future_to_index[future]
                try:
                    translated_pages[index] = future.result()
                    elements_processed += page_element_counts[index]
                except Exception as e:
                    # If translation fails, keep original page
                    print(f"Warning: Failed to translate page {index}: {e}")
                    translated_pages[index] = pages[index]
                    elements_processed += page_element_counts[index]
                
                if progress_callback is None and hasattr(iterator, 'set_postfix'):
                    iterator.set_postfix({'elements': f"{elements_processed}/{total_elements}"})
                
                if progress_callback:
                    page = pages[index]
                    detail = {
                        'mode': 'parallel',
                        'page_index': index,
                        'page_number': getattr(page, 'number', index) + 1,
                        'elements_in_page': page_element_counts[index],
                        'elements_processed': elements_processed,
                        'total_elements': total_elements,
                    }
                    self._dispatch_progress(progress_callback, i + 1, len(pages), detail)

        return translated_pages

    @staticmethod
    def _dispatch_progress(callback, current: int, total: int, detail: Optional[Dict[str, Any]] = None) -> None:
        """Invoke progress callback while maintaining backward compatibility."""
        if not callback:
            return
        try:
            callback(current, total, detail)
        except TypeError:
            callback(current, total)
    def _translate_page(
        self,
        page: Page,
        source_lang: str,
        target_lang: str
    ) -> Page:
        """
        Translate a single page using intelligent context management.
        
        Args:
            page: Page to translate.
            source_lang: Source language.
            target_lang: Target language.
            
        Returns:
            Translated page.
        """
        translated_page = deepcopy(page)
        can_batch = hasattr(self.client, "translate_many")
        pending_text_entries: Optional[List[Dict[str, Any]]] = [] if can_batch else None
        segment_requests: Optional[List[Dict[str, Any]]] = [] if can_batch else None
        
        # CRITICAL: Split multi-line centered/right-aligned elements BEFORE translation
        # The PDF parser often combines multiple book titles, list items, etc. into
        # single elements with newlines. We must split these to prevent incorrect merging.
        self._split_multiline_centered_elements(translated_page)
        
        # Use intelligent context management if available
        if self.context_manager:
            # IMPORTANT: Analyze AFTER splitting so context manager knows about all elements
            context_segments = self.context_manager.analyze_page(translated_page)

            # Translate using optimized context segments
            processed_indices = set()
            pending_drop_cap_text: Optional[str] = None

            for segment in context_segments:
                for elem_idx in segment.element_indices:
                    if elem_idx in processed_indices:
                        continue

                    element = translated_page.elements[elem_idx]

                    if isinstance(element, TextElement):
                        if element.element_type == 'drop_cap':
                            pending_drop_cap_text = element.text or ""
                            processed_indices.add(elem_idx)
                            continue

                        if pending_drop_cap_text:
                            base_text = element.text or ""
                            if not base_text.startswith(pending_drop_cap_text):
                                element.text = f"{pending_drop_cap_text}{base_text}"
                            pending_drop_cap_text = None
                    else:
                        pending_drop_cap_text = None

                    # Use segment's optimized context
                    context_to_use = segment.context_text

                    # Add context level hint for better translation
                    if segment.context_level != ContextLevel.MINIMAL:
                        context_hint = f"[Context: {segment.context_level.value}]"
                        if context_to_use:
                            context_to_use = f"{context_hint} {context_to_use}"
                        else:
                            context_to_use = context_hint

                    translated_elem = self._translate_element_dispatch(
                        element,
                        source_lang,
                        target_lang,
                        context_to_use,
                        pending_text_entries,
                        segment_requests,
                    )
                    translated_page.elements[elem_idx] = translated_elem
                    processed_indices.add(elem_idx)
            # Drop cap without following text should not leak to other sections
            pending_drop_cap_text = None
        else:
            # Fallback to legacy context extraction
            page_context = self._extract_page_context(page)
            pending_drop_cap_text: Optional[str] = None

            for i, element in enumerate(translated_page.elements):
                # Handle decorative drop cap prefixes for subsequent text elements
                if isinstance(element, TextElement):
                    if element.element_type == 'drop_cap':
                        pending_drop_cap_text = element.text or ""
                        continue

                    if pending_drop_cap_text and element.element_type in {'paragraph', 'list_item', 'heading', 'toc_entry', 'author_attribution'}:
                        base_text = element.text or ""
                        if not base_text.startswith(pending_drop_cap_text):
                            element.text = f"{pending_drop_cap_text}{base_text}"
                        pending_drop_cap_text = None
                    elif pending_drop_cap_text:
                        # Next element is text but not a paragraph-type; avoid carrying prefix further
                        pending_drop_cap_text = None

                else:
                    pending_drop_cap_text = None

                # Determine context based on element length and position
                context_to_use = ""
                if isinstance(element, TextElement):
                    text_length = len(element.text.strip()) if element.text else 0
                    if text_length > 100:
                        # Long text: use full page context
                        context_to_use = page_context
                    elif text_length > 0:
                        # Short text: use adjacent elements (1 above + 1 below) for context
                        context_to_use = self._extract_adjacent_context(translated_page.elements, i)
                elif isinstance(element, TableElement):
                    # Always use context for tables
                    context_to_use = page_context

                translated_elem = self._translate_element_dispatch(
                    element,
                    source_lang,
                    target_lang,
                    context_to_use,
                    pending_text_entries,
                    segment_requests,
                )
                translated_page.elements[i] = translated_elem

            pending_drop_cap_text = None

        if can_batch and pending_text_entries is not None and segment_requests is not None:
            self._process_pending_texts(
                pending_text_entries, segment_requests, source_lang, target_lang
            )

        # Align decorative drop caps with their translated paragraphs before reflow
        self._synchronize_drop_caps(translated_page, target_lang)

        text_indices = [
            index for index, element in enumerate(translated_page.elements)
            if isinstance(element, TextElement)
        ]

        for index in text_indices:
            element = translated_page.elements[index]
            if element.element_type == 'drop_cap':
                continue
            self._wrap_text_element(translated_page, index, target_lang)
        
        # Fix any overlapping elements caused by text expansion
        self._fix_overlapping_elements(translated_page)
        
        # Synchronize column references (elements already translated)
        for column in translated_page.columns:
            for i, element in enumerate(column.elements):
                if isinstance(element, TextElement):
                    column.elements[i] = element
        
        return translated_page
    
    def _translate_element_dispatch(
        self,
        element: Union[TextElement, TableElement, ImageElement],
        source_lang: str,
        target_lang: str,
        page_context: str = "",
        pending_text_entries: Optional[List[Dict[str, Any]]] = None,
        segment_requests: Optional[List[Dict[str, Any]]] = None,
    ) -> Union[TextElement, TableElement, ImageElement]:
        """
        Dispatch element to appropriate translation method.
        
        Args:
            element: Element to translate.
            source_lang: Source language.
            target_lang: Target language.
            page_context: Context from the entire page.
            
        Returns:
            Translated element.
        """
        if pending_text_entries is not None and segment_requests is not None:
            if isinstance(element, TextElement):
                return self._queue_text_element_for_batch(
                    element,
                    source_lang,
                    target_lang,
                    page_context,
                    pending_text_entries,
                    segment_requests,
                )
            elif isinstance(element, TableElement):
                return self._queue_table_for_batch(
                    element,
                    source_lang,
                    target_lang,
                    page_context,
                    pending_text_entries,
                    segment_requests,
                )
            else:
                return element

        if isinstance(element, TextElement):
            return self.translate_element(element, source_lang, target_lang, page_context)
        elif isinstance(element, TableElement):
            return self._translate_table(element, source_lang, target_lang, page_context)
        else:
            # ImageElement - no translation needed
            return element
    
    def translate_element(
        self,
        element: TextElement,
        source_lang: str,
        target_lang: str,
        context: str = ""
    ) -> TextElement:
        """
        Translate a single text element.
        
        Args:
            element: TextElement to translate.
            source_lang: Source language.
            target_lang: Target language.
            context: Page context for better translation.
            
        Returns:
            New TextElement with translated text.
        """
        original_text = element.text

        translated_element = deepcopy(element)

        # IMPORTANT: Cache lookup must happen BEFORE any text manipulation
        # to ensure consistent cache keys
        if self.cache:
            cached_translation = self.cache.get(original_text, source_lang, target_lang)
            if cached_translation is not None:
                translated_element.text = cached_translation
                return translated_element

        translated_text = self._translate_text_with_paragraphs(
            original_text,
            source_lang,
            target_lang,
            context,
            element.element_type
        )

        if self.cache:
            self.cache.set(original_text, source_lang, target_lang, translated_text)

        translated_element.text = translated_text
        return translated_element
    

    def _wrap_text_element(self, page: Page, element_index: int, target_lang: str) -> None:
        """Reflow text within its bounding box and shift subsequent elements if required."""
        if element_index < 0 or element_index >= len(page.elements):
            return

        element = page.elements[element_index]
        if not isinstance(element, TextElement):
            return
        if getattr(element, '_wrapped_block_processed', False):
            return
        if element.element_type == 'drop_cap':
            element._wrapped_block_processed = True  # type: ignore[attr-defined]
            return

        # Save the original alignment to respect it
        original_alignment = element.alignment.horizontal
        
        # Only try to collect blocks for paragraphs with left or justify alignment
        # Don't merge centered, right-aligned, or special formatted text
        # CRITICAL: Always keep centered/right-aligned as single elements to prevent combining
        # CRITICAL: Never merge TOC entries, author attributions, or headings - they are structural elements
        should_collect_block = (
            element.element_type == 'paragraph' and
            original_alignment in {'left', 'justify'}
        )
        
        # Override: TOC entries and author attributions should NEVER be collected into blocks
        # These are structural elements that must remain separate
        if element.element_type in {'toc_entry', 'author_attribution', 'heading'}:
            should_collect_block = False
        
        if should_collect_block:
            block_indices = self._collect_wrapping_block(page, element_index)
        else:
            # Keep centered, right-aligned, and other special elements separate
            # Never merge these elements - each should be processed independently
            block_indices = [element_index]
            
        block_elements: List[TextElement] = [page.elements[idx] for idx in block_indices]  # type: ignore[assignment]
        combined_text = self._combine_block_text(block_elements)

        for idx in block_indices:
            block_elem = page.elements[idx]
            if isinstance(block_elem, TextElement):
                block_elem._wrapped_block_processed = True  # type: ignore[attr-defined]

        main_element = block_elements[0]
        
        # Apply justification if:
        # 1. Original was already justified (preserve original intent)
        # 2. OR it's a substantial left-aligned paragraph (whether single or merged)
        # NEVER justify:
        # - Centered or right-aligned text
        # - Short text (< 80 chars)
        # - TOC entries or author attributions (structural elements)
        # - Headings (may be centered or have special formatting)
        should_justify = (
            main_element.element_type not in {'toc_entry', 'author_attribution', 'heading'} and
            (
                original_alignment == 'justify' or
                (original_alignment == 'left' and 
                 main_element.element_type == 'paragraph' and
                 len(combined_text.strip()) > 80)
            )
        )
        
        if should_justify:
            main_element.alignment.horizontal = 'justify'
        else:
            # Preserve original alignment (left, center, right) for short text and non-left content
            main_element.alignment.horizontal = original_alignment
        if not combined_text:
            for idx in block_indices[1:]:
                placeholder = page.elements[idx]
                if isinstance(placeholder, TextElement):
                    placeholder.text = ""
                    placeholder.bbox = BoundingBox(
                        x=placeholder.bbox.x,
                        y=placeholder.bbox.y,
                        width=0.0,
                        height=0.0,
                    )
            return

        if main_element.element_type not in {'paragraph', 'list_item'}:
            text_without_newlines = combined_text.replace('\n', ' ')
            if len(text_without_newlines.strip()) < 50:
                return

        # Skip wrapping for TOC entries, author attributions, and centered/right-aligned text
        # These should preserve their original layout without reflow
        if main_element.element_type in {'toc_entry', 'author_attribution'} or original_alignment in {'center', 'right'}:
            main_element.text = combined_text
            main_element.alignment.horizontal = original_alignment
            
            # Calculate required height based on wrapped lines
            lines, line_height = self._compute_wrapped_lines(main_element, target_lang)
            required_height = line_height * len(lines)
            
            # Expand bbox if needed, but DON'T shift following elements
            # This preserves the original layout gaps
            if required_height > main_element.bbox.height + 2.0:
                 main_element.bbox = BoundingBox(
                     x=main_element.bbox.x,
                     y=main_element.bbox.y,
                     width=main_element.bbox.width,
                     height=required_height + (line_height * 0.2)
                 )
                 # NOTE: We do NOT shift following elements - preserves original layout
            
            # Preserve original bbox completely if no expansion needed
            elif len(block_elements) > 1:
                # Multiple elements merged - compute combined bbox
                block_bbox = self._compute_block_bbox(block_elements)
                main_element.bbox = BoundingBox(
                    x=block_bbox.x,
                    y=block_bbox.y,
                    width=block_bbox.width,
                    height=block_bbox.height,
                )
            return

        block_bbox = self._compute_block_bbox(block_elements)
        original_block_height = block_bbox.height

        main_element.text = combined_text
        main_element.bbox = BoundingBox(
            x=block_bbox.x,
            y=block_bbox.y,
            width=block_bbox.width,
            height=max(original_block_height, 0.0),
        )

        # Prevent wrapping of short single words/numbers to allow TextRenderer to shrink font instead
        # This fixes issues like "(1929)" being split into "(1929" and ")" when it slightly exceeds width
        if len(combined_text.strip()) < 15 and ' ' not in combined_text.strip():
            return

        lines, line_height = self._compute_wrapped_lines(main_element, target_lang)
        if not lines:
            return

        if len(lines) > 1 and len(lines[0].strip()) <= 2:
            merged = f"{lines[0].strip()} {lines[1].lstrip()}".strip()
            lines[1] = merged
            lines = lines[1:]

        # Calculate the height required for the translated lines
        translated_height = line_height * len(lines)
        if translated_height <= 0:
            translated_height = line_height
        
        # CRITICAL: Preserve original layout - don't shift following elements
        # The original PDF has carefully designed spacing between paragraphs.
        # When translation is shorter, keep original height (text will be spaced).
        # When translation is longer, expand the bbox but do NOT shift following elements.
        # The text renderer will handle overflow by adjusting font/spacing if needed.
        # This prevents the cumulative shifting that creates huge gaps between paragraphs.
        render_height = max(translated_height, original_block_height)

        main_element.text = "\n".join(lines)
        main_element.bbox = BoundingBox(
            x=block_bbox.x,
            y=block_bbox.y,
            width=block_bbox.width,
            height=render_height,
        )

        # NOTE: We intentionally do NOT shift following elements here.
        # Shifting causes cumulative gaps that destroy the original layout.
        # If text overflows, the renderer will handle it appropriately.

        for idx in block_indices[1:]:
            placeholder = page.elements[idx]
            if isinstance(placeholder, TextElement):
                placeholder.text = ""
                placeholder.bbox = BoundingBox(
                    x=placeholder.bbox.x,
                    y=placeholder.bbox.y,
                    width=0.0,
                    height=0.0,
                )


    def _synchronize_drop_caps(self, page: Page, target_lang: str) -> None:
        """Ensure decorative drop caps mirror the translated paragraph text."""
        pending_drop_cap: Optional[TextElement] = None

        for element in page.elements:
            if not isinstance(element, TextElement):
                continue

            if element.element_type == 'drop_cap':
                pending_drop_cap = element
                continue

            if pending_drop_cap is None:
                continue

            # Drop caps can appear before paragraphs, lists, headings, TOC entries, or author attributions
            if element.element_type not in {'paragraph', 'list_item', 'heading', 'toc_entry', 'author_attribution'}:
                pending_drop_cap = None
                continue

            grapheme, remaining_text = self._extract_drop_cap_grapheme(element.text)
            if not grapheme:
                pending_drop_cap = None
                continue

            pending_drop_cap.text = grapheme
            if remaining_text != element.text:
                element.text = remaining_text.lstrip()

            drop_bbox = pending_drop_cap.bbox
            body_bbox = element.bbox
            if drop_bbox and body_bbox:
                gap = max(element.font.size * 0.25, 3.0)

                drop_font_mapping = self.font_manager.map_font(
                    pending_drop_cap.font.family,
                    target_lang
                )
                drop_font_name = self.font_manager.get_font_with_style(
                    drop_font_mapping.reportlab_name,
                    bold=pending_drop_cap.font.bold,
                    italic=pending_drop_cap.font.italic
                )
                drop_font_size = max(1.0, pending_drop_cap.font.size)
                drop_text_width = self.text_renderer._measure_text_width(
                    pending_drop_cap.text,
                    drop_font_name,
                    drop_font_size
                )

                effective_drop_width = max(drop_bbox.width, drop_text_width)
                desired_indent = effective_drop_width + gap

                body_font_mapping = self.font_manager.map_font(
                    element.font.family,
                    target_lang
                )
                body_font_name = self.font_manager.get_font_with_style(
                    body_font_mapping.reportlab_name,
                    bold=element.font.bold,
                    italic=element.font.italic
                )
                body_font_size = max(1.0, element.font.size)
                body_metrics = self.font_manager.get_font_metrics(body_font_name, body_font_size)
                line_spacing = max(1.0, element.alignment.line_spacing)
                line_height = body_metrics['height'] * line_spacing
                if line_height <= 0:
                    line_height = body_font_size * line_spacing

                max_lines = max(1, math.ceil(drop_bbox.height / max(line_height, 1e-3)))
                max_lines = min(max_lines, 3)

                max_indent = max(0.0, body_bbox.width - 24.0)
                indent = min(desired_indent, max_indent)

                if indent > 0:
                    element.drop_cap_layout = DropCapLayout(line_count=max_lines, indent=indent)
                else:
                    element.drop_cap_layout = None

                if body_bbox.y is not None:
                    target_top = body_bbox.y
                    current_top = drop_bbox.y
                    if target_top is not None and current_top is not None:
                        delta_y = target_top - current_top
                        if abs(delta_y) > 0.5:
                            pending_drop_cap.bbox = BoundingBox(
                                x=drop_bbox.x,
                                y=drop_bbox.y + delta_y,
                                width=drop_bbox.width,
                                height=drop_bbox.height
                            )
            else:
                element.drop_cap_layout = None

            pending_drop_cap = None

    def _extract_drop_cap_grapheme(self, text: str) -> Tuple[str, str]:
        """Return the leading grapheme cluster and the remaining text for drop-cap usage."""
        if not text:
            return "", text

        length = len(text)
        index = 0

        while index < length and text[index].isspace():
            index += 1

        prefix_end = index
        while prefix_end < length and text[prefix_end] in self.DROP_CAP_PREFIX_CHARS:
            prefix_end += 1

        if prefix_end >= length:
            return "", text

        primary_char = text[prefix_end]
        category = unicodedata.category(primary_char)
        if not (primary_char.isalpha() or category.startswith('L')):
            return "", text

        grapheme_end = prefix_end + 1
        def _combines(ch: str) -> bool:
            cat = unicodedata.category(ch)
            return (
                bool(unicodedata.combining(ch))
                or cat.startswith("M")
                or ch in ("\u200c", "\u200d")
            )

        while grapheme_end < length:
            char = text[grapheme_end]
            if _combines(char):
                grapheme_end += 1
                continue

            # Handle Pre-base vowel signs in Devanagari (e.g., 'ि') which encode before the consonant
            if (
                grapheme_end + 1 < length
                and _combines(text[grapheme_end + 1])
                and text[grapheme_end] not in self.DROP_CAP_PREFIX_CHARS
            ):
                grapheme_end += 1
                continue

            break

        grapheme = text[prefix_end:grapheme_end]
        remaining = text[:prefix_end] + text[grapheme_end:]
        return grapheme, remaining

    def _compute_wrapped_lines(self, element: TextElement, target_lang: str) -> Tuple[List[str], float]:
        """
        Wrap text to available width with justification-aware optimization.
        
        For justified text, this uses a better line-breaking algorithm that:
        - Distributes words evenly across lines
        - Minimizes excessive word spacing
        - Optimizes for balanced line lengths
        """
        text = element.text or ""
        if not text.strip():
            return ([text], max(element.bbox.height, element.font.size))

        mapping = self.font_manager.map_font(element.font.family, target_lang)
        base_font = self.font_manager.get_font_with_style(
            mapping.reportlab_name,
            bold=element.font.bold,
            italic=element.font.italic
        )

        font_size = max(1.0, element.font.size)
        metrics = self.font_manager.get_font_metrics(base_font, font_size)
        line_spacing = max(1.0, element.alignment.line_spacing)
        line_height = metrics['height'] * line_spacing

        lines: List[str] = []
        indent_info = element.drop_cap_layout
        line_index = 0
        
        # Check if this text should be justified
        is_justified = element.alignment.horizontal == 'justify'
        
        paragraphs = text.split('\n')
        for paragraph in paragraphs:
            stripped = paragraph.strip()
            if not stripped:
                lines.append("")
                line_index += 1
                continue

            # Use optimized wrapping for justified text
            if is_justified:
                para_lines = self._wrap_paragraph_justified(
                    stripped,
                    base_font,
                    font_size,
                    element.bbox.width,
                    indent_info,
                    line_index,
                    target_lang,
                )
                lines.extend(para_lines)
                line_index += len(para_lines)
            else:
                # Use simple greedy wrapping for non-justified text
                para_lines = self._wrap_paragraph_greedy(
                    stripped,
                    base_font,
                    font_size,
                    element.bbox.width,
                    indent_info,
                    line_index,
                    target_lang,
                )
                lines.extend(para_lines)
                line_index += len(para_lines)

        if not lines:
            lines = [text.strip()]

        return lines, line_height
    
    def _collect_wrapping_block(self, page: Page, start_index: int) -> List[int]:
        """
        Collect contiguous text elements that should be reflowed together.
        
        Only collects paragraph and list_item elements. Never merges:
        - TOC entries (each is a separate line)
        - Author attributions (standalone lines)
        - Headings (standalone titles)
        - Centered or right-aligned elements (handled separately)
        """
        element = page.elements[start_index]
        if not isinstance(element, TextElement):
            return [start_index]

        # Only collect blocks for paragraphs and list items
        # Never merge TOC entries, author attributions, headings, or special formatted text
        if element.element_type not in {'paragraph', 'list_item'}:
            return [start_index]

        block_indices = [start_index]
        base_alignment = element.alignment.horizontal
        base_font = element.font
        base_x = element.bbox.x
        base_right = element.bbox.x + element.bbox.width

        idx = start_index + 1
        while idx < len(page.elements):
            candidate = page.elements[idx]
            if not isinstance(candidate, TextElement):
                break
            if getattr(candidate, '_wrapped_block_processed', False):
                break
            if candidate.element_type != element.element_type:
                break
            if candidate.alignment.horizontal != base_alignment:
                break
            if candidate.font != base_font:
                break
            if candidate.text and not candidate.text.strip():
                break

            candidate_left = candidate.bbox.x
            candidate_right = candidate.bbox.x + candidate.bbox.width
            if abs(candidate_left - base_x) > 1.5:
                break
            if abs(candidate_right - base_right) > 1.5:
                break

            prev_elem = page.elements[block_indices[-1]]
            if isinstance(prev_elem, TextElement):
                expected_line = max(prev_elem.font.size, candidate.font.size) * max(
                    prev_elem.alignment.line_spacing,
                    candidate.alignment.line_spacing,
                )
                if expected_line <= 0:
                    expected_line = max(prev_elem.font.size, candidate.font.size)

                vertical_distance = abs(prev_elem.bbox.y - candidate.bbox.y)
                if vertical_distance > expected_line * 2.2:
                    break

            block_indices.append(idx)
            idx += 1

        return block_indices

    def _split_multiline_centered_elements(self, page: Page) -> None:
        """
        Split multi-line centered/right-aligned text elements into separate elements.
        Also splits signature blocks (author name + location) and other short multi-line elements.
        
        The PDF parser often combines multiple book titles, list items, signatures, etc. into
        single TextElements with newline characters. This causes incorrect translation
        where distinct items are merged together.
        
        This function splits such elements back into separate lines BEFORE translation.
        
        Args:
            page: Page to process (modified in-place)
        """
        new_elements = []
        
        for element in page.elements:
            # Only process TextElements
            if not isinstance(element, TextElement):
                new_elements.append(element)
                continue
            
            # Check if element contains newlines
            text = element.text or ""
            if '\n' not in text:
                new_elements.append(element)
                continue
            
            # Determine if this element should be split
            should_split = False
            
            # Split centered/right-aligned text (book titles, headings, etc.)
            if element.alignment.horizontal in {'center', 'right'}:
                should_split = True
            
            # Split short multi-line elements (signature blocks, author attributions, etc.)
            # These are semantically separate items that should be translated independently
            lines = text.split('\n')
            lines = [line.strip() for line in lines if line.strip()]
            
            # Merge orphaned punctuation lines to prevent splitting "(1929\n)" into "(1929" and ")"
            lines = self._merge_punctuation(lines)
            
            # Update element text with merged lines to fix orphaned punctuation
            # This ensures that even if we don't split the element, the text is corrected
            # (e.g. "(1929\n)" becomes "(1929)")
            if lines:
                element.text = "\n".join(lines)

            toc_like_block = element.element_type == 'toc_entry' and len(lines) >= 2

            # Track if first line is a parenthetical note that should be centered
            is_parenthetical_split = False
            
            if len(lines) >= 2:
                # Check if all lines are short (< 60 chars) - likely signature, author block, or TOC-like content
                all_short = all(len(line) < 60 for line in lines)
                # Check if at least one line is very short (< 25 chars) - name or location
                has_very_short = any(len(line) < 25 for line in lines)
                
                if all_short and has_very_short:
                    # This looks like a signature block or multi-line attribution
                    # Examples: "Ruskin Bond\nLandour, Mussoorie" or "By Author\nLocation"
                    should_split = True
                
                # NEW: Split if first line is a short parenthetical note
                # Examples: "(Kept in shorthand.)" followed by main paragraph
                # These are editorial notes that should be visually separate
                first_line = lines[0]
                if (first_line.startswith('(') and first_line.endswith(')') and 
                    len(first_line) < 50 and len(lines[1]) > 50):
                    should_split = True
                    is_parenthetical_split = True

            if toc_like_block:
                should_split = True
            
            if not should_split:
                new_elements.append(element)
                continue
            
            if len(lines) <= 1:
                # No actual splitting needed
                new_elements.append(element)
                continue
            
            # Calculate line height for spacing
            line_height = element.font.size * element.alignment.line_spacing
            if line_height <= 0:
                line_height = element.font.size * 1.2
            
            # For parenthetical splits, handle specially:
            # - First line (parenthetical) gets minimal height
            # - Remaining lines are combined into a single paragraph element
            if is_parenthetical_split:
                # Give parenthetical note just enough height for one line with small margin
                parenthetical_height = line_height * 1.5
                remaining_height = max(element.bbox.height - parenthetical_height, line_height * 2)
                
                # Create element for parenthetical note (centered)
                parenthetical_alignment = deepcopy(element.alignment)
                parenthetical_alignment.horizontal = 'center'
                
                parenthetical_elem = TextElement(
                    text=lines[0],
                    bbox=BoundingBox(
                        x=element.bbox.x,
                        y=element.bbox.y,
                        width=element.bbox.width,
                        height=parenthetical_height
                    ),
                    font=deepcopy(element.font),
                    alignment=parenthetical_alignment,
                    element_type=element.element_type
                )
                new_elements.append(parenthetical_elem)
                
                # Create element for remaining paragraph (justified)
                remaining_text = '\n'.join(lines[1:])
                paragraph_alignment = deepcopy(element.alignment)
                # Keep original alignment (justify) for paragraph
                
                paragraph_elem = TextElement(
                    text=remaining_text,
                    bbox=BoundingBox(
                        x=element.bbox.x,
                        y=element.bbox.y + parenthetical_height,
                        width=element.bbox.width,
                        height=remaining_height
                    ),
                    font=deepcopy(element.font),
                    alignment=paragraph_alignment,
                    element_type=element.element_type
                )
                new_elements.append(paragraph_elem)
                continue
            
            # For non-parenthetical splits, distribute height evenly across lines
            total_height = element.bbox.height
            height_per_line = total_height / len(lines) if len(lines) > 0 else element.font.size
            
            # Create separate elements for each line
            for i, line in enumerate(lines):
                # Calculate y position for this line (top to bottom)
                y_offset = i * height_per_line
                
                # Determine alignment for this line
                line_alignment = deepcopy(element.alignment)
                
                new_elem = TextElement(
                    text=line,
                    bbox=BoundingBox(
                        x=element.bbox.x,
                        y=element.bbox.y + y_offset,
                        width=element.bbox.width,
                        height=height_per_line
                    ),
                    font=deepcopy(element.font),
                    alignment=line_alignment,
                    element_type=element.element_type
                )
                new_elements.append(new_elem)
        
        # Replace page elements with split version
        page.elements = new_elements

    def _compute_block_bbox(self, elements: List[TextElement]) -> BoundingBox:
        left = min(elem.bbox.x for elem in elements)
        right = max(elem.bbox.x + elem.bbox.width for elem in elements)
        bottom = min(elem.bbox.y for elem in elements)
        top = max(elem.bbox.y + elem.bbox.height for elem in elements)
        return BoundingBox(
            x=left,
            y=bottom,
            width=max(right - left, 0.0),
            height=max(top - bottom, 0.0),
        )

    def _combine_block_text(self, elements: List[TextElement]) -> str:
        """Combine text from multiple elements, preserving newlines for centered/right-aligned text."""
        # Check if any element is centered or right-aligned - if so, preserve newlines
        has_special_alignment = any(
            elem.alignment.horizontal in {'center', 'right'} for elem in elements
        )
        
        parts: List[str] = []
        for idx, elem in enumerate(elements):
            # For centered/right-aligned text, preserve newlines
            # For left/justified text, replace newlines with spaces for paragraph flow
            if has_special_alignment:
                raw = (elem.text or "").strip()
            else:
                raw = (elem.text or "").replace('\n', ' ').strip()
            
            if not raw:
                continue
            
            # Only handle hyphenation for left/justified text
            if not has_special_alignment and parts:
                previous = parts[-1]
                if previous.endswith('-') and not previous.endswith('--'):
                    parts[-1] = previous[:-1] + raw.lstrip()
                    continue
            
            parts.append(raw)

        if not parts:
            return ""

        # For centered/right-aligned, preserve newlines; for others, use spaces
        if has_special_alignment:
            combined = "\n".join(parts)
        else:
            combined = " ".join(parts)
            combined = re.sub(r"\s+", " ", combined).strip()
        
        return combined

    def _merge_punctuation(self, words: List[str]) -> List[str]:
        """
        Merge orphaned punctuation marks with the previous word to prevent them
        from starting a new line.
        """
        if not words:
            return []
        
        merged = []
        # Punctuation that should stick to the previous word
        sticky_punctuation = {')', ']', '}', ',', '.', ';', ':', '?', '!', '”', '’', '"'}
        
        for word in words:
            if not merged:
                merged.append(word)
                continue
            
            # Check if the word is exactly one of our sticky punctuation marks
            # or if it's a short string of punctuation that starts with a sticky one (e.g. ")." or ")")
            is_sticky = word in sticky_punctuation
            
            if not is_sticky and word:
                # Check if it starts with sticky punctuation and is short (e.g. < 5 chars)
                # and doesn't contain alphanumeric characters (to avoid merging "-Hello")
                if word[0] in sticky_punctuation and len(word) < 5:
                    # Ensure it's mostly punctuation
                    if not any(c.isalnum() for c in word):
                        is_sticky = True

            if is_sticky:
                merged[-1] += word
            else:
                merged.append(word)
        
        return merged

    def _wrap_paragraph_justified(
        self,
        paragraph: str,
        font_name: str,
        font_size: float,
        bbox_width: float,
        indent_info: Optional[DropCapLayout],
        start_line_index: int,
        target_language: str,
    ) -> List[str]:
        """
        Wrap paragraph for FULL PROFESSIONAL JUSTIFICATION.
        
        Algorithm optimized for maximum line fill:
        1. Pack as many words as possible on each line
        2. Break ONLY when next word won't fit
        3. Target 90-100% line usage for perfect justification
        4. Character spacing will handle any remaining gaps
        """
        words = paragraph.split()
        words = self._merge_punctuation(words)
        if not words:
            return []

        tolerance = 0.5
        min_width = bbox_width
        if indent_info and indent_info.indent > 0:
            min_width = min(min_width, max(1.0, bbox_width - indent_info.indent))

        # Ensure no individual word exceeds the narrowest width drastically
        idx = 0
        while idx < len(words):
            word = words[idx]
            word_width = self.text_renderer._measure_text_width(
                word,
                font_name,
                font_size,
                target_language=target_language,
            )
            if word_width > min_width + tolerance:
                segments = self._break_long_word(
                    word,
                    font_name,
                    font_size,
                    min_width,
                    target_language,
                )
                if segments and len(segments) > 1:
                    words = words[:idx] + segments + words[idx + 1 :]
                    continue
            idx += 1

        word_widths = [
            self.text_renderer._measure_text_width(
                word,
                font_name,
                font_size,
                target_language=target_language,
            )
            for word in words
        ]
        space_width = self.text_renderer._measure_text_width(
            " ",
            font_name,
            font_size,
            target_language=target_language,
        )

        def get_line_width(line_idx: int) -> float:
            actual_line = start_line_index + line_idx
            width = bbox_width
            if indent_info and actual_line < indent_info.line_count:
                width = max(1.0, width - indent_info.indent)
            return width

        optimal_breaks = self._compute_optimal_breaks(
            words,
            word_widths,
            space_width,
            get_line_width,
            tolerance,
        )

        if optimal_breaks is not None:
            lines: List[str] = []
            prev = 0
            for end in optimal_breaks:
                if end <= prev:
                    continue
                lines.append(" ".join(words[prev:end]))
                prev = end
            if lines:
                return lines

        # Fallback to refined greedy approach if optimal solver could not find a plan
        line_starts: List[int] = [0]
        current_width = 0.0
        current_count = 0
        line_idx = 0
        i = 0

        while i < len(words):
            available = get_line_width(line_idx)
            word_width = word_widths[i]
            tentative_width = word_width if current_count == 0 else current_width + space_width + word_width

            if tentative_width <= available + tolerance:
                current_width = tentative_width
                current_count += 1
                i += 1
                continue

            if current_count == 0:
                segments = self._break_long_word(
                    words[i],
                    font_name,
                    font_size,
                    available,
                    target_language,
                )
                if segments and len(segments) > 1:
                    words = words[:i] + segments + words[i + 1 :]
                    new_widths = [
                        self.text_renderer._measure_text_width(
                            seg,
                            font_name,
                            font_size,
                            target_language=target_language,
                        )
                        for seg in segments
                    ]
                    word_widths = word_widths[:i] + new_widths + word_widths[i + 1 :]
                    continue
                current_width = word_width
                current_count = 1
                i += 1

            line_starts.append(i)
            line_idx += 1
            current_width = 0.0
            current_count = 0

        if not line_starts or line_starts[-1] != len(words):
            line_starts.append(len(words))

        if len(line_starts) <= 2:
            return [" ".join(words)]

        balanced_starts = self._rebalance_justified_breaks(
            words,
            word_widths,
            space_width,
            line_starts,
            get_line_width,
            tolerance,
        )

        lines = []
        for idx in range(len(balanced_starts) - 1):
            start = balanced_starts[idx]
            end = balanced_starts[idx + 1]
            if end <= start:
                continue
            lines.append(" ".join(words[start:end]))

        return lines if lines else [paragraph]

    def _wrap_paragraph_greedy(
        self,
        paragraph: str,
        font_name: str,
        font_size: float,
        bbox_width: float,
        indent_info: Optional[DropCapLayout],
        start_line_index: int,
        target_language: str,
    ) -> List[str]:
        """Simple greedy wrapping for non-justified text."""
        words = paragraph.split()
        words = self._merge_punctuation(words)
        lines = []
        current = ""
        line_index = 0

        for word in words:
            candidate = word if not current else f"{current} {word}"
            actual_line = start_line_index + line_index
            available_width = bbox_width
            if indent_info and actual_line < indent_info.line_count:
                available_width = max(1.0, available_width - indent_info.indent)

            width = self.text_renderer._measure_text_width(
                candidate,
                font_name,
                font_size,
                target_language=target_language,
            )

            if width <= available_width + 0.5:
                current = candidate
            else:
                if current:
                    lines.append(current)
                    line_index += 1
                    current = ""

                # Check if single word is too long
                long_word_width = self.text_renderer._measure_text_width(
                    word,
                    font_name,
                    font_size,
                    target_language=target_language,
                )
                if long_word_width > available_width + 0.5:
                    segments = self._break_long_word(
                        word,
                        font_name,
                        font_size,
                        available_width,
                        target_language,
                    )
                    if segments:
                        for segment in segments[:-1]:
                            lines.append(segment)
                            line_index += 1
                        current = segments[-1]
                    else:
                        current = word
                else:
                    current = word

        if current:
            lines.append(current)

        return lines if lines else [paragraph]

    def _rebalance_justified_breaks(
        self,
        words: List[str],
        word_widths: List[float],
        space_width: float,
        line_starts: List[int],
        get_line_width,
        tolerance: float,
    ) -> List[int]:
        """Rebalance justified line breaks to avoid extremely short final lines."""

        if len(line_starts) <= 2:
            return line_starts

        min_fill_ratio = 0.78
        max_iterations = 32

        def line_metrics(line_idx: int, start: int, end: int) -> Tuple[float, float, float]:
            width = get_line_width(line_idx)
            if end <= start:
                return width, 0.0, 0.0
            total_width = sum(word_widths[i] for i in range(start, end))
            if end - start > 1:
                total_width += (end - start - 1) * space_width
            ratio = total_width / width if width > 0 else 1.0
            return width, total_width, ratio

        iterations = 0
        while iterations < max_iterations:
            iterations += 1
            updated = False

            for boundary in range(len(line_starts) - 2, 0, -1):
                prev_start = line_starts[boundary - 1]
                curr_start = line_starts[boundary]
                next_start = line_starts[boundary + 1]

                prev_line_idx = boundary - 1
                curr_line_idx = boundary

                prev_width, prev_total, prev_ratio = line_metrics(prev_line_idx, prev_start, curr_start)
                curr_width, curr_total, curr_ratio = line_metrics(curr_line_idx, curr_start, next_start)

                if prev_width <= 0 or curr_width <= 0:
                    continue

                # Try borrowing one word from previous line to fill current line
                if curr_ratio < min_fill_ratio and (curr_start - prev_start) > 1:
                    candidate = curr_start - 1
                    new_prev_width, new_prev_total, new_prev_ratio = line_metrics(prev_line_idx, prev_start, candidate)
                    new_curr_width, new_curr_total, new_curr_ratio = line_metrics(curr_line_idx, candidate, next_start)

                    if (
                        new_prev_total <= prev_width + tolerance
                        and new_curr_ratio > curr_ratio
                        and new_prev_ratio >= min_fill_ratio * 0.85
                    ):
                        line_starts[boundary] = candidate
                        updated = True
                        continue

                # Try moving one word from current line to next if previous line is too sparse
                if prev_ratio < min_fill_ratio and (next_start - curr_start) > 1:
                    candidate = curr_start + 1
                    new_prev_width, new_prev_total, new_prev_ratio = line_metrics(prev_line_idx, prev_start, candidate)
                    new_curr_width, new_curr_total, new_curr_ratio = line_metrics(curr_line_idx, candidate, next_start)

                    if (
                        new_curr_total <= curr_width + tolerance
                        and new_prev_ratio > prev_ratio
                    ):
                        line_starts[boundary] = candidate
                        updated = True
                        continue

            if not updated:
                break

        return line_starts

    def _compute_optimal_breaks(
        self,
        words: List[str],
        word_widths: List[float],
        space_width: float,
        get_line_width,
        tolerance: float,
    ) -> Optional[List[int]]:
        """Compute line break positions that minimize spacing variance."""

        n = len(words)
        if n == 0:
            return []

        from functools import lru_cache

        cumulative_widths = [0.0] * (n + 1)
        for i in range(n):
            cumulative_widths[i + 1] = cumulative_widths[i] + word_widths[i]

        min_fill_ratio = 0.82

        @lru_cache(maxsize=None)
        def solve(start_index: int, line_idx: int) -> Tuple[float, Tuple[int, ...]]:
            if start_index >= n:
                return 0.0, ()

            available = get_line_width(line_idx)
            if available <= 0:
                return float('inf'), ()

            best_cost = float('inf')
            best_breaks: Tuple[int, ...] = ()

            for end_index in range(start_index + 1, n + 1):
                words_width = cumulative_widths[end_index] - cumulative_widths[start_index]
                gaps = end_index - start_index - 1
                total_width = words_width + (gaps * space_width if gaps > 0 else 0.0)

                if total_width > available + tolerance:
                    if end_index == start_index + 1:
                        # Allow slightly overflowing single words with heavy penalty
                        total_width = words_width
                    else:
                        break

                fill_ratio = total_width / available if available > 0 else 1.0
                slack = max(available - total_width, 0.0)
                is_last_line = end_index == n

                penalty = 0.0
                if is_last_line:
                    if n - start_index > 1 and fill_ratio < 0.65:
                        penalty += ((0.65 - fill_ratio) ** 2) * 400.0
                else:
                    penalty += slack ** 2
                    if fill_ratio < min_fill_ratio:
                        penalty += ((min_fill_ratio - fill_ratio) ** 2) * 900.0

                next_cost, next_breaks = solve(end_index, line_idx + 1)
                if next_cost == float('inf'):
                    continue

                total_cost = penalty + next_cost
                if total_cost < best_cost:
                    best_cost = total_cost
                    best_breaks = (end_index,) + next_breaks

            return best_cost, best_breaks

        total_cost, break_tuple = solve(0, 0)
        if total_cost == float('inf'):
            return None

        breaks = list(break_tuple)
        if not breaks or breaks[-1] != n:
            breaks.append(n)
        return breaks

    def _break_long_word(
        self,
        word: str,
        font_name: str,
        font_size: float,
        max_width: float,
        target_language: str,
    ) -> List[str]:
        """Break a single long word into smaller segments that fit within max_width."""
        segments: List[str] = []
        buffer = ""
        for char in word:
            tentative = buffer + char
            width = self.text_renderer._measure_text_width(
                tentative,
                font_name,
                font_size,
                target_language=target_language,
            )
            if width <= max_width + 0.5 or not buffer:
                buffer = tentative
            else:
                segments.append(buffer)
                buffer = char

        if buffer:
            segments.append(buffer)

        return segments

    def _fix_overlapping_elements(self, page: Page) -> None:
        """
        Detect and fix overlapping text elements after translation/wrapping.
        
        When translated text expands beyond its original bounding box, it may
        overlap with following elements. This method detects such overlaps and
        shifts only the affected elements down by the minimum amount needed.
        
        If content would overflow the page after fixing overlaps, scales down
        all elements proportionally to fit within the page.
        
        NOTE: Drop caps intentionally overlap with their paragraphs, so we skip
        checking overlap between a drop cap and its immediate following paragraph.
        However, we still check if elements AFTER the drop cap paragraph overlap with it.
        """
        # Get all elements with valid bboxes
        elements_with_bbox = []
        
        # First, identify drop cap indices and their associated paragraph indices
        drop_cap_paragraph_pairs = {}  # drop_cap_idx -> paragraph_idx
        pending_drop_cap_idx = None
        
        for idx, elem in enumerate(page.elements):
            if isinstance(elem, TextElement):
                if elem.element_type == 'drop_cap':
                    pending_drop_cap_idx = idx
                elif pending_drop_cap_idx is not None:
                    # This element follows a drop cap
                    if elem.element_type in {'paragraph', 'list_item', 'heading'}:
                        # This is the paragraph associated with the drop cap
                        drop_cap_paragraph_pairs[pending_drop_cap_idx] = idx
                    pending_drop_cap_idx = None
        
        # Create set of drop cap indices (but NOT their paragraphs - we need to check those for overlap with following elements)
        drop_cap_indices = set(drop_cap_paragraph_pairs.keys())
        
        for idx, elem in enumerate(page.elements):
            if hasattr(elem, 'bbox') and elem.bbox:
                # Skip elements with zero/empty dimensions (placeholders)
                if elem.bbox.width > 0 and elem.bbox.height > 0:
                    # Also skip empty text elements
                    if isinstance(elem, TextElement) and not elem.text:
                        continue
                    # Skip drop caps themselves - they don't need repositioning
                    if idx in drop_cap_indices:
                        continue
                    elements_with_bbox.append((idx, elem))
        
        if len(elements_with_bbox) < 2:
            return
        
        # Sort by original y position (top to bottom)
        elements_with_bbox.sort(key=lambda x: x[1].bbox.y)
        
        # Create a set of paragraph indices that are associated with drop caps
        drop_cap_paragraphs = set(drop_cap_paragraph_pairs.values())
        
        # Track cumulative shift for each element
        # Only shifts elements when there's actual overlap
        n = len(elements_with_bbox)
        shifts = [0.0] * n
        
        for i in range(n - 1):
            curr_idx, curr_elem = elements_with_bbox[i]
            next_idx, next_elem = elements_with_bbox[i + 1]
            
            # Skip overlap check between drop cap paragraph and its drop cap
            # (They intentionally overlap - drop cap is not in our list anyway)
            # But DO check between drop cap paragraph and FOLLOWING elements
            
            # Check if next element is a drop cap paragraph - if so, don't shift it based on previous
            # (it should stay aligned with its drop cap)
            if next_idx in drop_cap_paragraphs:
                continue
            
            # Calculate positions accounting for accumulated shifts
            curr_bottom = curr_elem.bbox.y + shifts[i] + curr_elem.bbox.height
            next_top = next_elem.bbox.y + shifts[i + 1]
            
            # Calculate overlap (negative gap = overlap)
            overlap = curr_bottom - next_top
            
            # Only fix if there's actual overlap (> 0.5pt)
            if overlap > 0.5:
                # Shift next element just enough to clear the overlap
                # No extra gap added - just eliminate the overlap
                additional_shift = overlap + 0.5  # 0.5pt clearance
                
                # Propagate this shift to all following elements
                for j in range(i + 1, n):
                    shifts[j] += additional_shift
        
        # Check if content would overflow page after applying shifts
        last_idx, last_elem = elements_with_bbox[-1]
        final_bottom = last_elem.bbox.y + shifts[-1] + last_elem.bbox.height
        page_bottom = page.height - 20  # Leave 20pt margin at bottom
        
        if final_bottom > page_bottom:
            # Content overflows - need to compress
            first_idx, first_elem = elements_with_bbox[0]
            first_top = first_elem.bbox.y
            
            # First, apply minimum shifts to ensure no overlap (especially with drop cap paragraphs)
            # Then scale the remaining content proportionally
            
            # Find the anchor points - elements that shouldn't move (drop cap paragraphs)
            # Elements after them need to start after their bottom
            anchored_bottoms = {}  # idx -> bottom position (elements that shouldn't move)
            for i, (idx, elem) in enumerate(elements_with_bbox):
                if idx in drop_cap_paragraphs:
                    anchored_bottoms[i] = elem.bbox.y + elem.bbox.height
            
            # Apply shifts to respect anchored elements first
            for i in range(n):
                idx, elem = elements_with_bbox[i]
                if idx in drop_cap_paragraphs:
                    continue  # Don't shift anchored elements
                
                # Check if there's an anchored element before us that we need to clear
                for anchor_i, anchor_bottom in anchored_bottoms.items():
                    if anchor_i < i:
                        # This anchored element is before us
                        elem_top = elem.bbox.y + shifts[i]
                        if elem_top < anchor_bottom + 0.5:
                            # We need to shift to clear this anchor
                            min_shift = anchor_bottom + 0.5 - elem.bbox.y
                            if min_shift > shifts[i]:
                                # Propagate additional shift to all following elements
                                additional = min_shift - shifts[i]
                                for j in range(i, n):
                                    shifts[j] += additional
            
            # Recalculate final bottom after anchor adjustments
            final_bottom = elements_with_bbox[-1][1].bbox.y + shifts[-1] + elements_with_bbox[-1][1].bbox.height
            
            if final_bottom > page_bottom:
                # Still overflows - need to scale
                # Find the first non-anchored element to start scaling from
                scale_start_idx = 0
                scale_start_y = first_top
                
                for i, (idx, elem) in enumerate(elements_with_bbox):
                    if idx not in drop_cap_paragraphs:
                        scale_start_idx = i
                        scale_start_y = elem.bbox.y + shifts[i]
                        break
                
                # Find the last anchored element's bottom - scaling happens after this point
                max_anchor_bottom = scale_start_y
                for anchor_i, anchor_bottom in anchored_bottoms.items():
                    if anchor_bottom > max_anchor_bottom:
                        max_anchor_bottom = anchor_bottom
                
                # Calculate scale for content AFTER anchored elements
                remaining_content_start = max_anchor_bottom + 0.5
                remaining_content_original_span = final_bottom - remaining_content_start
                remaining_available_span = page_bottom - remaining_content_start
                
                if remaining_content_original_span > 0 and remaining_available_span > 0:
                    scale = remaining_available_span / remaining_content_original_span
                    
                    for i, (idx, elem) in enumerate(elements_with_bbox):
                        if idx in drop_cap_paragraphs:
                            continue  # Don't scale anchored elements
                        
                        elem_y_with_shift = elem.bbox.y + shifts[i]
                        
                        if elem_y_with_shift >= remaining_content_start - 1:
                            # This element is after the anchor zone - scale it
                            original_offset = elem_y_with_shift - remaining_content_start
                            new_y = remaining_content_start + (original_offset * scale)
                            new_height = elem.bbox.height * scale
                            
                            elem.bbox = BoundingBox(
                                x=elem.bbox.x,
                                y=new_y,
                                width=elem.bbox.width,
                                height=new_height,
                            )
                        else:
                            # This element is before anchor zone - just apply shift
                            if shifts[i] > 0:
                                elem.bbox = BoundingBox(
                                    x=elem.bbox.x,
                                    y=elem.bbox.y + shifts[i],
                                    width=elem.bbox.width,
                                    height=elem.bbox.height,
                                )
                else:
                    # Can't scale - just apply shifts
                    for i, (idx, elem) in enumerate(elements_with_bbox):
                        if idx in drop_cap_paragraphs:
                            continue
                        if shifts[i] > 0:
                            elem.bbox = BoundingBox(
                                x=elem.bbox.x,
                                y=elem.bbox.y + shifts[i],
                                width=elem.bbox.width,
                                height=elem.bbox.height,
                            )
            else:
                # No more overflow after anchor adjustments - apply shifts
                for i, (idx, elem) in enumerate(elements_with_bbox):
                    if idx in drop_cap_paragraphs:
                        continue
                    if shifts[i] > 0:
                        elem.bbox = BoundingBox(
                            x=elem.bbox.x,
                            y=elem.bbox.y + shifts[i],
                            width=elem.bbox.width,
                            height=elem.bbox.height,
                        )
            return
        
        # No overflow - apply shifts normally
        for i, (idx, elem) in enumerate(elements_with_bbox):
            # Don't shift drop cap paragraphs - they need to stay aligned with their drop caps
            if idx in drop_cap_paragraphs:
                continue
            if shifts[i] > 0:
                elem.bbox = BoundingBox(
                    x=elem.bbox.x,
                    y=elem.bbox.y + shifts[i],
                    width=elem.bbox.width,
                    height=elem.bbox.height,
                )

    def _shift_following_elements(self, page: Page, current_index: int, delta: float) -> None:
        """Shift elements positioned below the current element by a delta."""
        if delta <= 0:
            return

        for idx in range(current_index + 1, len(page.elements)):
            element = page.elements[idx]

            if isinstance(element, TextElement):
                element.bbox = BoundingBox(
                    x=element.bbox.x,
                    y=element.bbox.y + delta,
                    width=element.bbox.width,
                    height=element.bbox.height
                )
            elif isinstance(element, TableElement):
                shifted_bbox = BoundingBox(
                    x=element.bbox.x,
                    y=element.bbox.y + delta,
                    width=element.bbox.width,
                    height=element.bbox.height
                )
                for row in element.cells:
                    for cell in row:
                        if isinstance(cell, TextElement):
                            cell.bbox = BoundingBox(
                                x=cell.bbox.x,
                                y=cell.bbox.y + delta,
                                width=cell.bbox.width,
                                height=cell.bbox.height
                            )
                element.bbox = shifted_bbox
            elif isinstance(element, ImageElement):
                element.bbox = BoundingBox(
                    x=element.bbox.x,
                    y=element.bbox.y + delta,
                    width=element.bbox.width,
                    height=element.bbox.height
                )

    def _translate_table(
        self,
        table: TableElement,
        source_lang: str,
        target_lang: str,
        page_context: str = ""
    ) -> TableElement:
        """
        Translate all text in a table element.
        
        Args:
            table: TableElement to translate.
            source_lang: Source language.
            target_lang: Target language.
            page_context: Page context for better translation.
            
        Returns:
            New TableElement with translated cells.
        """
        translated_table = deepcopy(table)
        
        # Build table context from all cells
        if page_context:
            table_context = page_context + "\n\nTable data: " + self._extract_table_context(table)
        else:
            table_context = "Table data: " + self._extract_table_context(table)
        
        # Translate each cell
        for row_idx, row in enumerate(translated_table.cells):
            for col_idx, cell in enumerate(row):
                if cell is not None:
                    translated_table.cells[row_idx][col_idx] = self.translate_element(
                        cell, source_lang, target_lang, context=table_context
                    )
        
        return translated_table

    def _queue_table_for_batch(
        self,
        table: TableElement,
        source_lang: str,
        target_lang: str,
        page_context: str,
        pending_entries: List[Dict[str, Any]],
        segment_requests: List[Dict[str, Any]],
    ) -> TableElement:
        translated_table = deepcopy(table)
        if page_context:
            table_context = page_context + "\n\nTable data: " + self._extract_table_context(table)
        else:
            table_context = "Table data: " + self._extract_table_context(table)

        for row_idx, row in enumerate(translated_table.cells):
            for col_idx, cell in enumerate(row):
                if isinstance(cell, TextElement):
                    translated_cell = self._queue_text_element_for_batch(
                        cell,
                        source_lang,
                        target_lang,
                        table_context,
                        pending_entries,
                        segment_requests,
                    )
                    translated_table.cells[row_idx][col_idx] = translated_cell
                elif cell is not None:
                    translated_table.cells[row_idx][col_idx] = deepcopy(cell)

        return translated_table

    def _queue_text_element_for_batch(
        self,
        element: TextElement,
        source_lang: str,
        target_lang: str,
        context: str,
        pending_entries: List[Dict[str, Any]],
        segment_requests: List[Dict[str, Any]],
    ) -> TextElement:
        translated_element = deepcopy(element)
        text = translated_element.text or ""
        segments = self._split_paragraph_segments(text)
        entry = {
            "element": translated_element,
            "segments": segments,
            "resolved": [None] * len(segments),
        }
        pending_entries.append(entry)

        for idx, (content, _separator) in enumerate(segments):
            if not content.strip():
                entry["resolved"][idx] = content
                continue

            cached_value = self.cache.get(content, source_lang, target_lang) if self.cache else None
            if cached_value is not None:
                entry["resolved"][idx] = cached_value
                continue

            normalized_text, transform_info = self._prepare_text_for_translation(content)
            if normalized_text == "" and transform_info is None:
                entry["resolved"][idx] = content
                continue

            segment_requests.append({
                "entry": entry,
                "index": idx,
                "normalized_text": normalized_text,
                "transform_info": transform_info,
                "context": context or "",
                "element_type": translated_element.element_type or "text",
                "original_text": content,
            })

        return translated_element

    def _process_pending_texts(
        self,
        pending_entries: List[Dict[str, Any]],
        segment_requests: List[Dict[str, Any]],
        source_lang: str,
        target_lang: str,
    ) -> None:
        if not pending_entries:
            return

        self._execute_segment_requests(segment_requests, source_lang, target_lang)
        self._finalize_pending_entries(pending_entries)

    def _execute_segment_requests(
        self,
        segment_requests: List[Dict[str, Any]],
        source_lang: str,
        target_lang: str,
    ) -> None:
        if not segment_requests:
            return

        payload = [
            {
                "text": request["normalized_text"],
                "source_lang": source_lang,
                "target_lang": target_lang,
                "context": request["context"],
                "element_type": request["element_type"],
            }
            for request in segment_requests
        ]

        translations: Optional[List[str]] = None
        client_supports_batch = getattr(self.client, "supports_batch_translation", False)
        if hasattr(self.client, "translate_many") and client_supports_batch:
            try:
                translations = self.client.translate_many(payload)
                if len(translations) != len(segment_requests):
                    raise TranslationClientError("Batch translation result size mismatch")
            except Exception as exc:
                print(f"Warning: Batch translation failed ({exc}), retrying concurrently")
                translations = None

        if translations is None:
            translations = self._translate_segments_parallel(
                segment_requests,
                source_lang,
                target_lang,
            )

        for request, translated_text in zip(segment_requests, translations):
            restored_text = self._restore_text_style(
                translated_text, request["transform_info"]
            )
            request["entry"]["resolved"][request["index"]] = restored_text
            if self.cache:
                self.cache.set(
                    request["original_text"], source_lang, target_lang, restored_text
                )

    def _finalize_pending_entries(self, pending_entries: List[Dict[str, Any]]) -> None:
        for entry in pending_entries:
            parts: List[str] = []
            for idx, (content, separator) in enumerate(entry["segments"]):
                resolved = entry["resolved"][idx]
                parts.append(resolved if resolved is not None else content)
                parts.append(separator)
            entry["element"].text = "".join(parts)

    def _translate_segments_parallel(
        self,
        segment_requests: List[Dict[str, Any]],
        source_lang: str,
        target_lang: str,
    ) -> List[str]:
        results: List[Optional[str]] = [None] * len(segment_requests)
        max_workers = max(1, min(self.max_workers, len(segment_requests)))
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            future_to_index = {
                executor.submit(
                    self.client.translate,
                    request["normalized_text"],
                    source_lang,
                    target_lang,
                    request["context"],
                    request["element_type"],
                ): idx
                for idx, request in enumerate(segment_requests)
            }
            for future in as_completed(future_to_index):
                idx = future_to_index[future]
                try:
                    results[idx] = future.result()
                except Exception as exc:
                    print(f"Warning: Parallel translation request failed ({exc})")
                    results[idx] = segment_requests[idx]["normalized_text"]
        return [
            text if text is not None else segment_requests[i]["normalized_text"]
            for i, text in enumerate(results)
        ]
    
    def translate_batch(
        self,
        elements: List[TextElement],
        source_lang: str,
        target_lang: str
    ) -> List[TextElement]:
        """
        Translate multiple text elements in parallel.
        
        Args:
            elements: List of TextElements to translate.
            source_lang: Source language.
            target_lang: Target language.
            
        Returns:
            List of translated TextElements in original order.
        """
        if not elements:
            return []
        
        translated_elements = [None] * len(elements)
        
        with ThreadPoolExecutor(max_workers=self.max_workers) as executor:
            # Submit all translation tasks
            future_to_index = {
                executor.submit(
                    self.translate_element, element, source_lang, target_lang
                ): i
                for i, element in enumerate(elements)
            }
            
            # Collect results as they complete
            iterator = tqdm(as_completed(future_to_index), total=len(elements), desc="Translating elements", unit="element")
            for future in iterator:
                index = future_to_index[future]
                try:
                    translated_elements[index] = future.result()
                except Exception as e:
                    # If translation fails, keep original element
                    print(f"Warning: Failed to translate element {index}: {e}")
                    translated_elements[index] = elements[index]
        
        return translated_elements
    
    def get_cache_stats(self) -> Dict[str, int]:
        """
        Get cache statistics.
        
        Returns:
            Dictionary with cache size.
        """
        if self.cache:
            return {'cache_size': self.cache.size()}
        return {'cache_size': 0}
    
    def clear_cache(self):
        """Clear translation cache."""
        if self.cache:
            self.cache.clear()

    def _prepare_text_for_translation(self, text: str) -> Tuple[str, Optional[Dict[str, Any]]]:
        """Normalize text before translation to improve model behaviour."""
        if not text:
            return text, None

        # Preserve leading and trailing whitespace for later restoration
        leading_ws_length = len(text) - len(text.lstrip())
        trailing_ws_length = len(text) - len(text.rstrip())
        leading_ws = text[:leading_ws_length]
        trailing_ws = text[len(text) - trailing_ws_length:] if trailing_ws_length else ""

        core_text = text.strip()
        if not core_text:
            return text, None

        letters = [ch for ch in core_text if ch.isalpha()]
        if not letters:
            return core_text, { 'leading_ws': leading_ws, 'trailing_ws': trailing_ws }

        if all(ch.isupper() for ch in letters):
            normalized_core = core_text.lower()
            return normalized_core, {
                'leading_ws': leading_ws,
                'trailing_ws': trailing_ws,
                'restore_upper': True
            }

        # No normalization needed
        return core_text, {
            'leading_ws': leading_ws,
            'trailing_ws': trailing_ws
        }

    def _restore_text_style(self, translated_text: str, transform_info: Optional[Dict[str, Any]]) -> str:
        """Restore styling adjustments (whitespace/casing) after translation."""
        if transform_info is None:
            return translated_text

        result = translated_text

        if transform_info.get('restore_upper'):
            result = result.upper()

        leading_ws = transform_info.get('leading_ws', "")
        trailing_ws = transform_info.get('trailing_ws', "")

        return f"{leading_ws}{result}{trailing_ws}"

    def _extract_page_context(self, page: Page) -> str:
        """
        Extract text context from entire page for better translation understanding.
        
        Args:
            page: Page to extract context from
            
        Returns:
            Combined text from all elements on the page (limited to 2000 chars)
        """
        context_parts = []
        
        for element in page.elements:
            if isinstance(element, TextElement) and element.text:
                # Add element type prefix for context
                prefix = f"[{element.element_type}]" if element.element_type else ""
                context_parts.append(f"{prefix} {element.text.strip()}")
            elif isinstance(element, TableElement):
                # Add table context
                context_parts.append("[table] " + self._extract_table_context(element))
        
        # Join with newlines and limit length
        full_context = "\n".join(context_parts)
        
        # Limit context to 2000 characters to avoid token limits
        if len(full_context) > 2000:
            full_context = full_context[:2000] + "..."
        
        return full_context

    def _extract_table_context(self, table: TableElement) -> str:
        """
        Extract text context from a table.
        
        Args:
            table: TableElement to extract context from
            
        Returns:
            Combined text from all table cells
        """
        cell_texts = []
        for row in table.cells:
            for cell in row:
                if cell and hasattr(cell, 'text') and cell.text:
                    cell_texts.append(cell.text.strip())
        
        # Join cells with spaces and limit to 500 chars
        table_text = " | ".join(cell_texts)
        if len(table_text) > 500:
            table_text = table_text[:500] + "..."
        
        return table_text

    def _extract_adjacent_context(self, elements: List[Union[TextElement, TableElement, ImageElement]], current_index: int) -> str:
        """
        Extract context from adjacent elements (1 above and 1 below).
        
        Args:
            elements: List of all elements on the page
            current_index: Index of current element
            
        Returns:
            Context string with adjacent element text
        """
        context_parts = []
        
        # Get previous text element
        if current_index > 0:
            prev_element = elements[current_index - 1]
            if isinstance(prev_element, TextElement) and prev_element.text:
                prev_text = prev_element.text.strip()[:200]  # Limit to 200 chars
                context_parts.append(f"[Previous] {prev_text}")
        
        # Get next text element
        if current_index < len(elements) - 1:
            next_element = elements[current_index + 1]
            if isinstance(next_element, TextElement) and next_element.text:
                next_text = next_element.text.strip()[:200]  # Limit to 200 chars
                context_parts.append(f"[Next] {next_text}")
        
        return " | ".join(context_parts) if context_parts else ""

    def _split_paragraph_segments(self, text: str) -> List[Tuple[str, str]]:
        """Split text into paragraph-sized segments while preserving separators."""
        segments: List[Tuple[str, str]] = []
        last_index = 0

        for match in self.PARAGRAPH_BREAK_PATTERN.finditer(text):
            segment = text[last_index:match.start()]
            separator = match.group()
            segments.append((segment, separator))
            last_index = match.end()

        segments.append((text[last_index:], ""))
        return segments

    def _translate_text_with_paragraphs(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        context: str,
        element_type: str
    ) -> str:
        """Translate text, processing each paragraph-sized segment independently."""
        if not text:
            return text

        segments = self._split_paragraph_segments(text)
        if len(segments) == 1:
            content, separator = segments[0]
            translated = self._translate_with_line_breaks(content, source_lang, target_lang, context, element_type)
            return f"{translated}{separator}"

        if len(segments) > 1 and getattr(self.client, "supports_batch_translation", False):
            batch_result = self._translate_segments_batch(
                segments,
                source_lang=source_lang,
                target_lang=target_lang,
                context=context,
                element_type=element_type
            )
            if batch_result is not None:
                return batch_result

        # Parallelize paragraph translation
        if len(segments) > 1 and self.max_workers > 1:
            parts: List[str] = [None] * (len(segments) * 2)
            
            with ThreadPoolExecutor(max_workers=self.max_workers) as executor:
                future_to_index = {}
                for i, (content, separator) in enumerate(segments):
                    if content.strip():
                        future_to_index[executor.submit(
                            self._translate_with_line_breaks, content, source_lang, target_lang, context, element_type
                        )] = i
                    else:
                        parts[i * 2] = content
                    parts[i * 2 + 1] = separator
                
                for future in as_completed(future_to_index):
                    index = future_to_index[future]
                    try:
                        translated = future.result()
                        parts[index * 2] = translated
                    except Exception as e:
                        print(f"Warning: Failed to translate segment {index}: {e}")
                        parts[index * 2] = segments[index][0]
            
            return "".join(parts)
        else:
            # Sequential translation
            parts: List[str] = []
            for content, separator in segments:
                if content.strip():
                    translated = self._translate_with_line_breaks(content, source_lang, target_lang, context, element_type)
                else:
                    translated = content
                parts.append(translated)
                parts.append(separator)
            return "".join(parts)

    def _translate_segments_batch(
        self,
        segments: List[Tuple[str, str]],
        source_lang: str,
        target_lang: str,
        context: str,
        element_type: str,
    ) -> Optional[str]:
        try:
            translations: Dict[int, str] = {}
            batch_payload: List[Dict[str, str]] = []
            batch_indices: List[int] = []

            for idx, (content, _separator) in enumerate(segments):
                if not content.strip():
                    translations[idx] = content
                    continue

                cached_value = self.cache.get(content, source_lang, target_lang) if self.cache else None
                if cached_value is not None:
                    translations[idx] = cached_value
                    continue

                batch_payload.append({
                    "text": content,
                    "source_lang": source_lang,
                    "target_lang": target_lang,
                    "context": context,
                    "element_type": element_type,
                })
                batch_indices.append(idx)

            if batch_payload:
                batch_translations = self.client.translate_many(batch_payload)
                if len(batch_translations) != len(batch_payload):
                    raise TranslationClientError("Batch translation result size mismatch")

                for idx_position, translated_text in zip(batch_indices, batch_translations):
                    resolved_text = translated_text if translated_text is not None else segments[idx_position][0]
                    translations[idx_position] = resolved_text
                    if self.cache:
                        self.cache.set(segments[idx_position][0], source_lang, target_lang, resolved_text)

            parts: List[str] = []
            for idx, (_content, separator) in enumerate(segments):
                parts.append(translations.get(idx, segments[idx][0]))
                parts.append(separator)

            return "".join(parts)
        except Exception as exc:
            print(f"Warning: Batch translation failed, falling back to sequential mode ({exc})")
            return None

    def _translate_text_unit(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        context: str,
        element_type: str
    ) -> str:
        """Translate an individual text segment with caching and style restoration."""
        if not text:
            return text

        # Check cache FIRST before any normalization
        # This ensures we can reuse translations even if normalization changes
        if self.cache:
            cached = self.cache.get(text, source_lang, target_lang)
            if cached is not None:
                return cached

        # Normalize text for better translation (after cache check)
        normalized_text, transform_info = self._prepare_text_for_translation(text)
        if normalized_text == "" and transform_info is None:
            return text

        try:
            translated_text = self.client.translate(
                text=normalized_text,
                source_lang=source_lang,
                target_lang=target_lang,
                context=context,
                element_type=element_type
            )

            translated_text = self._restore_text_style(translated_text, transform_info)

            if self.cache:
                self.cache.set(text, source_lang, target_lang, translated_text)

            return translated_text

        except TranslationClientError as exc:
            print(f"Warning: Translation failed for text segment: {exc}")
            return text

    def _translate_with_line_breaks(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        context: str,
        element_type: str
    ) -> str:
        """Translate text while preserving existing single line breaks."""
        # Translate the entire text as one unit to preserve line structure
        # Splitting by lines and translating separately causes the model to
        # "leak" context between lines and create duplicates
        return self._translate_text_unit(text, source_lang, target_lang, context, element_type)
