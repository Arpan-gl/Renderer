"""
Intelligent Context Manager for optimal translation context selection.

This module analyzes document structure to determine the most efficient
context level for translation - from individual paragraphs to full sections
or stories between titles.
"""

from typing import List, Dict, Tuple, Optional, Set
from dataclasses import dataclass
from enum import Enum

from src.models import Page, TextElement, TableElement


class ContextLevel(Enum):
    """Enumeration of context levels for translation."""
    MINIMAL = "minimal"  # No extra context (e.g., tables, very short text)
    ADJACENT = "adjacent"  # Surrounding elements only
    PARAGRAPH = "paragraph"  # Current paragraph with adjacent
    SECTION = "section"  # Between headings
    STORY = "story"  # Full narrative arc between major titles
    PAGE = "page"  # Entire page context


@dataclass
class ContextSegment:
    """A segment of text with associated context for translation."""
    element_indices: List[int]  # Indices of elements in this segment
    context_text: str  # The context to provide
    context_level: ContextLevel  # Level of context used
    summary: Optional[str] = None  # Optional summary for very long contexts


@dataclass
class ContextStrategy:
    """Strategy for managing context during translation."""
    # Character thresholds
    MIN_CONTEXT_LENGTH = 50  # Minimum length to benefit from context
    MAX_CONTEXT_LENGTH = 3000  # Maximum context before summarization
    SUMMARY_TRIGGER_LENGTH = 2000  # When to create summaries
    
    # Element type thresholds
    SHORT_TEXT_THRESHOLD = 30  # Very short text (labels, etc.)
    MEDIUM_TEXT_THRESHOLD = 150  # Medium text (paragraphs)
    LONG_TEXT_THRESHOLD = 300  # Long text (stories, sections) - lowered from 500
    
    # Structural markers
    HEADING_LEVELS = {'heading', 'title', 'subtitle'}
    NARRATIVE_TYPES = {'paragraph', 'list_item'}
    STANDALONE_TYPES = {'table', 'caption', 'footer', 'header'}


class ContextManager:
    """
    Manages translation context by analyzing document structure.
    
    Dynamically determines optimal context level based on:
    - Element type and length
    - Structural boundaries (headings, sections)
    - Narrative flow (story continuity)
    - Efficiency (minimizing redundant context)
    """
    
    def __init__(self, strategy: Optional[ContextStrategy] = None):
        """Initialize context manager with optional custom strategy."""
        self.strategy = strategy or ContextStrategy()
        self._section_cache: Dict[int, List[Tuple[int, int]]] = {}
        self._story_cache: Dict[int, List[Tuple[int, int]]] = {}
    
    def analyze_page(self, page: Page) -> List[ContextSegment]:
        """
        Analyze a page and create optimal context segments.
        
        Args:
            page: Page to analyze
            
        Returns:
            List of ContextSegments with optimal context for translation
        """
        elements = page.elements
        text_elements = [
            (i, elem) for i, elem in enumerate(elements)
            if isinstance(elem, TextElement)
        ]
        
        if not text_elements:
            return []
        
        # Identify structural boundaries
        sections = self._identify_sections(text_elements)
        stories = self._identify_stories(text_elements)
        
        # Create context segments
        segments = []
        processed_indices: Set[int] = set()
        
        for idx, element in text_elements:
            if idx in processed_indices:
                continue
            
            # Determine optimal context level for this element
            context_level = self._determine_context_level(
                element, idx, text_elements, sections, stories
            )
            
            # Create context segment based on level
            segment = self._create_context_segment(
                idx, element, context_level, text_elements, sections, stories
            )
            
            segments.append(segment)
            processed_indices.update(segment.element_indices)
        
        return segments
    
    def _identify_sections(
        self, 
        text_elements: List[Tuple[int, TextElement]]
    ) -> List[Tuple[int, int]]:
        """
        Identify sections bounded by headings.
        
        Args:
            text_elements: List of (index, element) tuples
            
        Returns:
            List of (start_index, end_index) tuples for each section
        """
        sections = []
        current_section_start = 0
        
        for i, (idx, elem) in enumerate(text_elements):
            # Check if this is a heading
            if elem.element_type in self.strategy.HEADING_LEVELS:
                # End previous section
                if i > 0:
                    sections.append((
                        text_elements[current_section_start][0],
                        text_elements[i - 1][0]
                    ))
                # Start new section
                current_section_start = i
        
        # Add final section
        if text_elements:
            sections.append((
                text_elements[current_section_start][0],
                text_elements[-1][0]
            ))
        
        return sections
    
    def _identify_stories(
        self,
        text_elements: List[Tuple[int, TextElement]]
    ) -> List[Tuple[int, int]]:
        """
        Identify narrative stories (continuous text between major titles).
        
        Args:
            text_elements: List of (index, element) tuples
            
        Returns:
            List of (start_index, end_index) tuples for each story
        """
        stories = []
        current_story_start = 0
        narrative_count = 0
        
        for i, (idx, elem) in enumerate(text_elements):
            # Major titles break stories (larger font, bold, short)
            is_major_title = (
                elem.element_type == 'heading' and
                elem.font.bold and
                len(elem.text.strip()) < 100
            )
            
            if is_major_title and narrative_count > 0:
                # End previous story
                stories.append((
                    text_elements[current_story_start][0],
                    text_elements[i - 1][0]
                ))
                current_story_start = i
                narrative_count = 0
            
            # Count narrative elements
            if elem.element_type in self.strategy.NARRATIVE_TYPES:
                narrative_count += 1
        
        # Add final story if it has narrative content
        if narrative_count > 0 and text_elements:
            stories.append((
                text_elements[current_story_start][0],
                text_elements[-1][0]
            ))
        
        return stories
    
    def _determine_context_level(
        self,
        element: TextElement,
        index: int,
        text_elements: List[Tuple[int, TextElement]],
        sections: List[Tuple[int, int]],
        stories: List[Tuple[int, int]]
    ) -> ContextLevel:
        """
        Determine optimal context level for an element.
        
        Args:
            element: Element to analyze
            index: Element index
            text_elements: All text elements
            sections: Section boundaries
            stories: Story boundaries
            
        Returns:
            Optimal ContextLevel
        """
        text_length = len(element.text.strip())
        
        # Headings ALWAYS use section context (check this FIRST before length checks)
        if element.element_type in self.strategy.HEADING_LEVELS:
            return ContextLevel.SECTION
        
        # Very short text: minimal or adjacent context
        if text_length < self.strategy.SHORT_TEXT_THRESHOLD:
            return ContextLevel.MINIMAL
        
        # Standalone elements (tables, captions): adjacent only
        if element.element_type in self.strategy.STANDALONE_TYPES:
            return ContextLevel.ADJACENT
        
        # Medium text (30-150 chars): paragraph context
        if text_length < self.strategy.MEDIUM_TEXT_THRESHOLD:
            return ContextLevel.PARAGRAPH
        
        # Long text (150-300 chars): section context by default, but consider narrative stories
        if text_length < self.strategy.LONG_TEXT_THRESHOLD:
            if element.element_type in self.strategy.NARRATIVE_TYPES:
                for story_start, story_end in stories:
                    if story_start <= index <= story_end:
                        story_size = story_end - story_start + 1
                        if story_size >= 3:
                            story_lengths = [
                                len(elem_story.text.strip())
                                for idx_story, elem_story in text_elements
                                if story_start <= idx_story <= story_end
                                and elem_story.element_type in self.strategy.NARRATIVE_TYPES
                            ]

                            if story_lengths:
                                total_length = sum(story_lengths)
                                has_very_long = any(
                                    length >= self.strategy.LONG_TEXT_THRESHOLD
                                    for length in story_lengths
                                )

                                if has_very_long or total_length >= self.strategy.LONG_TEXT_THRESHOLD * story_size:
                                    return ContextLevel.STORY

            return ContextLevel.SECTION
        
        # Very long text (300+ chars): check if part of a story
        if text_length >= self.strategy.LONG_TEXT_THRESHOLD:
            # Check if element is in a multi-paragraph story
            for story_start, story_end in stories:
                if story_start <= index <= story_end:
                    # Count elements in this story
                    story_size = story_end - story_start + 1
                    if story_size >= 3:  # Multi-element story
                        return ContextLevel.STORY
            
            # Long but isolated: use section
            return ContextLevel.SECTION
        
        # Default: paragraph context
        return ContextLevel.PARAGRAPH
    
    def _create_context_segment(
        self,
        index: int,
        element: TextElement,
        context_level: ContextLevel,
        text_elements: List[Tuple[int, TextElement]],
        sections: List[Tuple[int, int]],
        stories: List[Tuple[int, int]]
    ) -> ContextSegment:
        """
        Create a context segment with appropriate context.
        
        Args:
            index: Element index
            element: Element to create context for
            context_level: Desired context level
            text_elements: All text elements
            sections: Section boundaries
            stories: Story boundaries
            
        Returns:
            ContextSegment with context and metadata
        """
        if context_level == ContextLevel.MINIMAL:
            return ContextSegment(
                element_indices=[index],
                context_text="",
                context_level=context_level
            )
        
        if context_level == ContextLevel.ADJACENT:
            context = self._get_adjacent_context(index, text_elements)
            return ContextSegment(
                element_indices=[index],
                context_text=context,
                context_level=context_level
            )
        
        if context_level == ContextLevel.PARAGRAPH:
            context = self._get_paragraph_context(index, element, text_elements)
            return ContextSegment(
                element_indices=[index],
                context_text=context,
                context_level=context_level
            )
        
        if context_level == ContextLevel.SECTION:
            return self._get_section_segment(index, sections, text_elements)
        
        if context_level == ContextLevel.STORY:
            return self._get_story_segment(index, stories, text_elements)
        
        # Fallback: page context
        context = self._get_page_context(text_elements)
        return ContextSegment(
            element_indices=[index],
            context_text=context,
            context_level=context_level
        )
    
    def _get_adjacent_context(
        self,
        index: int,
        text_elements: List[Tuple[int, TextElement]]
    ) -> str:
        """Get context from adjacent elements (1 before, 1 after)."""
        context_parts = []
        
        # Find position in text_elements list
        element_positions = {idx: pos for pos, (idx, _) in enumerate(text_elements)}
        pos = element_positions.get(index)
        
        if pos is None:
            return ""
        
        # Previous element
        if pos > 0:
            prev_text = text_elements[pos - 1][1].text.strip()[:200]
            if prev_text:
                context_parts.append(f"[Before] {prev_text}")
        
        # Next element
        if pos < len(text_elements) - 1:
            next_text = text_elements[pos + 1][1].text.strip()[:200]
            if next_text:
                context_parts.append(f"[After] {next_text}")
        
        return " | ".join(context_parts)
    
    def _get_paragraph_context(
        self,
        index: int,
        element: TextElement,
        text_elements: List[Tuple[int, TextElement]]
    ) -> str:
        """Get context from current paragraph and adjacent elements."""
        context_parts = []
        
        # Add adjacent context
        adjacent = self._get_adjacent_context(index, text_elements)
        if adjacent:
            context_parts.append(adjacent)
        
        # Add element type hint
        if element.element_type:
            context_parts.append(f"[Type: {element.element_type}]")
        
        return " | ".join(context_parts)
    
    def _get_section_segment(
        self,
        index: int,
        sections: List[Tuple[int, int]],
        text_elements: List[Tuple[int, TextElement]]
    ) -> ContextSegment:
        """Get full section as context with potential summarization."""
        # Find section containing this index
        for section_start, section_end in sections:
            if section_start <= index <= section_end:
                # Get all elements in section
                section_elements = [
                    (idx, elem) for idx, elem in text_elements
                    if section_start <= idx <= section_end
                ]
                
                # Build section context
                section_text = " ".join([
                    f"[{elem.element_type or 'text'}] {elem.text.strip()}"
                    for _, elem in section_elements
                ])
                
                # Check if summarization is needed
                summary = None
                if len(section_text) > self.strategy.SUMMARY_TRIGGER_LENGTH:
                    summary = self._create_summary(section_text)
                    context_text = summary
                else:
                    context_text = section_text[:self.strategy.MAX_CONTEXT_LENGTH]
                
                return ContextSegment(
                    element_indices=[index],
                    context_text=context_text,
                    context_level=ContextLevel.SECTION,
                    summary=summary
                )
        
        # Fallback: no section found
        return ContextSegment(
            element_indices=[index],
            context_text="",
            context_level=ContextLevel.SECTION
        )
    
    def _get_story_segment(
        self,
        index: int,
        stories: List[Tuple[int, int]],
        text_elements: List[Tuple[int, TextElement]]
    ) -> ContextSegment:
        """Get full story narrative as context with smart summarization."""
        # Find story containing this index
        for story_start, story_end in stories:
            if story_start <= index <= story_end:
                # Get all elements in story
                story_elements = [
                    (idx, elem) for idx, elem in text_elements
                    if story_start <= idx <= story_end
                ]
                
                # Build story context (full narrative)
                story_parts = []
                for idx, elem in story_elements:
                    prefix = f"[{elem.element_type or 'text'}]"
                    story_parts.append(f"{prefix} {elem.text.strip()}")
                
                full_story = "\n".join(story_parts)
                
                # Create summary for long stories
                summary = None
                if len(full_story) > self.strategy.SUMMARY_TRIGGER_LENGTH:
                    summary = self._create_summary(full_story)
                    # Use both summary and recent context for best results
                    recent_context = self._get_recent_context(
                        index, story_elements, max_chars=1000
                    )
                    context_text = f"{summary}\n\nRecent context:\n{recent_context}"
                else:
                    context_text = full_story[:self.strategy.MAX_CONTEXT_LENGTH]
                
                return ContextSegment(
                    element_indices=[index],
                    context_text=context_text,
                    context_level=ContextLevel.STORY,
                    summary=summary
                )
        
        # Fallback: no story found
        return ContextSegment(
            element_indices=[index],
            context_text="",
            context_level=ContextLevel.STORY
        )
    
    def _get_recent_context(
        self,
        index: int,
        story_elements: List[Tuple[int, TextElement]],
        max_chars: int = 1000
    ) -> str:
        """Get recent context leading up to current element in a story."""
        # Find position in story
        element_positions = {idx: pos for pos, (idx, _) in enumerate(story_elements)}
        pos = element_positions.get(index)
        
        if pos is None or pos == 0:
            return ""
        
        # Gather recent elements backward until we hit max_chars
        recent_parts = []
        char_count = 0
        
        for i in range(pos - 1, -1, -1):
            idx, elem = story_elements[i]
            text = elem.text.strip()
            
            if char_count + len(text) > max_chars:
                # Truncate this element and stop
                remaining = max_chars - char_count
                if remaining > 100:  # Only add if significant
                    recent_parts.insert(0, f"...{text[-remaining:]}")
                break
            
            recent_parts.insert(0, f"[{elem.element_type or 'text'}] {text}")
            char_count += len(text)
        
        return "\n".join(recent_parts)
    
    def _get_page_context(
        self,
        text_elements: List[Tuple[int, TextElement]]
    ) -> str:
        """Get entire page context with summarization for long pages."""
        page_parts = []
        
        for idx, elem in text_elements:
            prefix = f"[{elem.element_type or 'text'}]"
            text = elem.text.strip()[:200]  # Limit each element
            page_parts.append(f"{prefix} {text}")
        
        full_page = " | ".join(page_parts)
        
        # Limit total length
        if len(full_page) > self.strategy.MAX_CONTEXT_LENGTH:
            return full_page[:self.strategy.MAX_CONTEXT_LENGTH] + "..."
        
        return full_page
    
    def _create_summary(self, text: str, max_length: int = 500) -> str:
        """
        Create a summary of long text.
        
        Simple extractive summarization: takes key sentences.
        For better results, could integrate with LLM-based summarization.
        
        Args:
            text: Text to summarize
            max_length: Maximum summary length
            
        Returns:
            Summary text
        """
        # Split into sentences (simple heuristic)
        sentences = []
        current = []
        
        for char in text:
            current.append(char)
            if char in '.!?' and len(current) > 20:
                sentences.append(''.join(current).strip())
                current = []
        
        if current:
            sentences.append(''.join(current).strip())
        
        if not sentences:
            return text[:max_length]
        
        # Select key sentences (first, last, and some from middle)
        summary_parts = []
        
        # First sentence (often introduces topic)
        if sentences:
            summary_parts.append(sentences[0])
        
        # Middle sentences (sample)
        if len(sentences) > 4:
            middle_indices = [len(sentences) // 3, 2 * len(sentences) // 3]
            for idx in middle_indices:
                if idx < len(sentences):
                    summary_parts.append(sentences[idx])
        
        # Last sentence (often conclusion)
        if len(sentences) > 1:
            summary_parts.append(sentences[-1])
        
        summary = " [...] ".join(summary_parts)
        
        # Limit total length
        if len(summary) > max_length:
            return summary[:max_length] + "..."
        
        return summary
    
    def should_batch_translate(
        self,
        segment: ContextSegment,
        text_elements: List[Tuple[int, TextElement]]
    ) -> bool:
        """
        Determine if a context segment should be batch-translated.
        
        Batch translation is efficient when multiple elements share context.
        
        Args:
            segment: Context segment to check
            text_elements: All text elements
            
        Returns:
            True if segment should be batch-translated
        """
        # Story and section contexts benefit from batch translation
        if segment.context_level in {ContextLevel.STORY, ContextLevel.SECTION}:
            return len(segment.element_indices) > 2
        
        return False
