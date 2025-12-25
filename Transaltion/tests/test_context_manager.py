"""
Tests for intelligent context management system.
"""

import unittest
from src.context_manager import (
    ContextManager, ContextLevel, ContextStrategy, ContextSegment
)
from src.models import Page, TextElement, FontStyle, BoundingBox, TextAlignment


class TestContextManager(unittest.TestCase):
    """Test suite for ContextManager functionality."""
    
    def setUp(self):
        """Set up test fixtures."""
        self.manager = ContextManager()
        
    def _create_text_element(
        self,
        text: str,
        element_type: str = "paragraph",
        font_size: float = 12.0,
        bold: bool = False,
        y_pos: float = 0.0
    ) -> TextElement:
        """Helper to create a text element for testing."""
        return TextElement(
            text=text,
            bbox=BoundingBox(x=50.0, y=y_pos, width=500.0, height=20.0),
            font=FontStyle(family="Arial", size=font_size, bold=bold, italic=False),
            alignment=TextAlignment(),
            element_type=element_type
        )
    
    def test_minimal_context_for_short_text(self):
        """Test that very short text gets minimal context."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Very short text (use paragraph type - caption isn't valid)
        short_elem = self._create_text_element("Fig 1.", "paragraph", y_pos=100.0)
        page.elements.append(short_elem)
        
        segments = self.manager.analyze_page(page)
        
        self.assertEqual(len(segments), 1)
        self.assertEqual(segments[0].context_level, ContextLevel.MINIMAL)
        self.assertEqual(segments[0].context_text, "")
    
    def test_adjacent_context_for_medium_text(self):
        """Test that medium text gets adjacent context."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Create sequence: title, paragraph, paragraph
        title = self._create_text_element(
            "Introduction", "heading", font_size=18.0, bold=True, y_pos=50.0
        )
        para1 = self._create_text_element(
            "This is a medium length paragraph with some content that needs context.",
            "paragraph", y_pos=100.0
        )
        para2 = self._create_text_element(
            "Another paragraph following the first one.",
            "paragraph", y_pos=150.0
        )
        
        page.elements.extend([title, para1, para2])
        
        segments = self.manager.analyze_page(page)
        
        # Medium paragraph should get some context
        para1_segment = next(s for s in segments if para1 in [page.elements[i] for i in s.element_indices])
        self.assertIn(para1_segment.context_level, [ContextLevel.PARAGRAPH, ContextLevel.ADJACENT])
        self.assertNotEqual(para1_segment.context_text, "")
    
    def test_section_context_for_headings(self):
        """Test that headings use section-level context."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Create a section
        heading = self._create_text_element(
            "Chapter 1: The Beginning",
            "heading", font_size=16.0, bold=True, y_pos=50.0
        )
        para1 = self._create_text_element(
            "First paragraph of the chapter with some introductory text.",
            "paragraph", y_pos=100.0
        )
        para2 = self._create_text_element(
            "Second paragraph continuing the narrative with more details.",
            "paragraph", y_pos=150.0
        )
        
        page.elements.extend([heading, para1, para2])
        
        segments = self.manager.analyze_page(page)
        
        # Heading should use section context
        heading_segment = next(s for s in segments if heading in [page.elements[i] for i in s.element_indices])
        self.assertEqual(heading_segment.context_level, ContextLevel.SECTION)
    
    def test_story_context_for_long_narrative(self):
        """Test that long narratives use story-level context."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Create a story: title + multiple paragraphs
        title = self._create_text_element(
            "The Adventure Begins",
            "heading", font_size=20.0, bold=True, y_pos=50.0
        )
        
        # Long narrative paragraphs
        para1 = self._create_text_element(
            "Once upon a time, in a land far away, there lived a brave knight who "
            "embarked on a quest to find the legendary sword of destiny. This sword "
            "was said to possess magical powers that could defeat any enemy and bring "
            "peace to the troubled kingdom. The knight prepared for his journey with "
            "great determination and courage, knowing that many challenges lay ahead.",
            "paragraph", y_pos=100.0
        )
        
        para2 = self._create_text_element(
            "He traveled through dark forests and crossed treacherous mountains, facing "
            "numerous obstacles along the way. Each trial tested his strength and resolve, "
            "but he never gave up. The knight met wise elders who shared ancient wisdom, "
            "and he encountered fellow travelers who joined him on his quest for justice.",
            "paragraph", y_pos=200.0
        )
        
        para3 = self._create_text_element(
            "Finally, after many months of searching, he discovered the hidden temple "
            "where the sword was kept. The final challenge awaited him there, and he "
            "knew that this would be the ultimate test of his worthiness to wield the "
            "legendary weapon that could save his kingdom from darkness forever.",
            "paragraph", y_pos=300.0
        )
        
        page.elements.extend([title, para1, para2, para3])
        
        segments = self.manager.analyze_page(page)
        
        # Long paragraphs in a story should get story context
        para3_segment = next(s for s in segments if para3 in [page.elements[i] for i in s.element_indices])
        self.assertEqual(para3_segment.context_level, ContextLevel.STORY)
        self.assertIn("[heading]", para3_segment.context_text.lower() or 
                     "adventure" in para3_segment.context_text.lower())
    
    def test_section_identification(self):
        """Test that sections are correctly identified between headings."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Create multiple sections
        h1 = self._create_text_element("Section 1", "heading", bold=True, y_pos=50.0)
        p1 = self._create_text_element("Content for section one.", "paragraph", y_pos=100.0)
        
        h2 = self._create_text_element("Section 2", "heading", bold=True, y_pos=200.0)
        p2 = self._create_text_element("Content for section two.", "paragraph", y_pos=250.0)
        
        page.elements.extend([h1, p1, h2, p2])
        
        text_elements = [(i, e) for i, e in enumerate(page.elements)]
        sections = self.manager._identify_sections(text_elements)
        
        # Should identify 2 sections
        self.assertEqual(len(sections), 2)
        
        # First section: h1 and p1
        self.assertEqual(sections[0][0], 0)  # starts at h1
        self.assertEqual(sections[0][1], 1)  # ends at p1
        
        # Second section: h2 and p2
        self.assertEqual(sections[1][0], 2)  # starts at h2
        self.assertEqual(sections[1][1], 3)  # ends at p2
    
    def test_story_identification(self):
        """Test that narrative stories are correctly identified."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Create a story with title and narrative
        title = self._create_text_element(
            "The Quest", "heading", font_size=20.0, bold=True, y_pos=50.0
        )
        para1 = self._create_text_element(
            "The hero began his journey.", "paragraph", y_pos=100.0
        )
        para2 = self._create_text_element(
            "He faced many challenges.", "paragraph", y_pos=150.0
        )
        para3 = self._create_text_element(
            "Finally, he succeeded.", "paragraph", y_pos=200.0
        )
        
        page.elements.extend([title, para1, para2, para3])
        
        text_elements = [(i, e) for i, e in enumerate(page.elements)]
        stories = self.manager._identify_stories(text_elements)
        
        # Should identify 1 story (the 3 paragraphs after title)
        self.assertGreater(len(stories), 0)
    
    def test_context_summarization(self):
        """Test that long contexts are summarized."""
        # Create a very long text
        long_text = " ".join([
            f"This is sentence number {i} with some content."
            for i in range(100)
        ])
        
        summary = self.manager._create_summary(long_text, max_length=500)
        
        # Summary should be shorter than original
        self.assertLess(len(summary), len(long_text))
        self.assertLessEqual(len(summary), 500)
        
        # Summary should contain key parts (first and last sentences)
        self.assertIn("sentence number 0", summary)
    
    def test_recent_context_extraction(self):
        """Test extraction of recent context in a story."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Create a long story
        elements = []
        for i in range(10):
            elem = self._create_text_element(
                f"Paragraph {i} with content that builds the narrative.",
                "paragraph", y_pos=i * 50.0
            )
            elements.append((i, elem))
        
        # Get recent context for element 5
        recent = self.manager._get_recent_context(5, elements, max_chars=200)
        
        # Should contain some previous paragraphs
        self.assertGreater(len(recent), 0)
        self.assertLessEqual(len(recent), 250)  # Allow some overhead
    
    def test_context_level_determination(self):
        """Test that context levels are correctly determined."""
        # Very short text
        short_elem = self._create_text_element("OK", "paragraph")
        level = self.manager._determine_context_level(
            short_elem, 0, [], [], []
        )
        self.assertEqual(level, ContextLevel.MINIMAL)
        
        # Medium text
        medium_elem = self._create_text_element(
            "This is a medium length paragraph.",
            "paragraph"
        )
        level = self.manager._determine_context_level(
            medium_elem, 0, [], [], []
        )
        self.assertEqual(level, ContextLevel.PARAGRAPH)
        
        # Heading
        heading_elem = self._create_text_element(
            "Chapter Title",
            "heading", bold=True
        )
        level = self.manager._determine_context_level(
            heading_elem, 0, [], [], []
        )
        self.assertEqual(level, ContextLevel.SECTION)
    
    def test_integration_with_mixed_content(self):
        """Test complete analysis with mixed content types."""
        page = Page(number=1, width=600.0, height=800.0, elements=[])
        
        # Create realistic mixed content
        elements = [
            self._create_text_element(
                "Chapter 1: Introduction",
                "heading", font_size=18.0, bold=True, y_pos=50.0
            ),
            self._create_text_element(
                "This chapter introduces the main concepts and provides background "
                "information necessary for understanding the following sections.",
                "paragraph", y_pos=100.0
            ),
            self._create_text_element(
                "Fig 1.",
                "paragraph", y_pos=150.0
            ),
            self._create_text_element(
                "The methodology section describes the approach taken in this research. "
                "We employed both qualitative and quantitative methods to ensure "
                "comprehensive coverage of the topic.",
                "paragraph", y_pos=200.0
            ),
        ]
        
        page.elements.extend(elements)
        
        segments = self.manager.analyze_page(page)
        
        # Should have segments for all elements
        self.assertEqual(len(segments), len(elements))
        
        # Verify context levels are appropriate
        # Heading should have section context
        # Caption should have minimal
        # Paragraphs should have paragraph or section context
        
        context_levels = [s.context_level for s in segments]
        self.assertIn(ContextLevel.SECTION, context_levels)  # For heading
        self.assertIn(ContextLevel.MINIMAL, context_levels)  # For caption


if __name__ == '__main__':
    unittest.main()
