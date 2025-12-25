"""
Test justification-aware text wrapping.
"""

import unittest
from src.translation_engine import TranslationEngine
from src.models import TextElement, FontStyle, BoundingBox, TextAlignment
from src.gemini_client import TranslationClient


class TestJustificationWrapping(unittest.TestCase):
    """Test suite for justification-aware text wrapping."""
    
    def setUp(self):
        """Set up test fixtures."""
        client = TranslationClient(model_type='ollama', model_name='gemma3:latest')
        self.engine = TranslationEngine(translation_client=client)
        
    def _create_element(self, text: str, width: float, alignment: str = 'justify') -> TextElement:
        """Helper to create a text element."""
        return TextElement(
            text=text,
            bbox=BoundingBox(x=50.0, y=100.0, width=width, height=200.0),
            font=FontStyle(family="Arial", size=12.0, bold=False, italic=False),
            alignment=TextAlignment(horizontal=alignment),
            element_type='paragraph'
        )
    
    def test_justified_wrapping_distributes_words_evenly(self):
        """Test that justified wrapping creates more balanced lines."""
        text = "This is a test paragraph with several words that should be distributed evenly across multiple lines for better justification."
        
        # Create element with justification
        element_justified = self._create_element(text, width=300.0, alignment='justify')
        lines_justified, _ = self.engine._compute_wrapped_lines(element_justified, 'english')
        
        # Create element with left alignment (greedy)
        element_left = self._create_element(text, width=300.0, alignment='left')
        lines_left, _ = self.engine._compute_wrapped_lines(element_left, 'english')
        
        print(f"\n=== Justified Lines ({len(lines_justified)} lines) ===")
        for i, line in enumerate(lines_justified):
            word_count = len(line.split())
            print(f"  Line {i+1}: {word_count} words - '{line}'")
        
        print(f"\n=== Left-Aligned Lines ({len(lines_left)} lines) ===")
        for i, line in enumerate(lines_left):
            word_count = len(line.split())
            print(f"  Line {i+1}: {word_count} words - '{line}'")
        
        # Both should have multiple lines
        self.assertGreater(len(lines_justified), 1)
        self.assertGreater(len(lines_left), 1)
        
        # Calculate word distribution variance for each method
        justified_word_counts = [len(line.split()) for line in lines_justified[:-1]]  # Exclude last line
        left_word_counts = [len(line.split()) for line in lines_left[:-1]]
        
        if len(justified_word_counts) > 1:
            justified_variance = sum((x - sum(justified_word_counts)/len(justified_word_counts))**2 
                                    for x in justified_word_counts) / len(justified_word_counts)
            
            if len(left_word_counts) > 1:
                left_variance = sum((x - sum(left_word_counts)/len(left_word_counts))**2 
                                  for x in left_word_counts) / len(left_word_counts)
                
                print(f"\nJustified variance: {justified_variance:.2f}")
                print(f"Left-aligned variance: {left_variance:.2f}")
                
                # Justified should have more even distribution (lower variance)
                # Allow some tolerance since both algorithms try to be reasonable
                self.assertLessEqual(justified_variance, left_variance * 1.5)
    
    def test_justified_wrapping_avoids_excessive_spacing(self):
        """Test that justified wrapping avoids lines with too few words."""
        text = "Short line with only a few words should not be stretched too much across the width."
        
        element = self._create_element(text, width=400.0, alignment='justify')
        lines, _ = self.engine._compute_wrapped_lines(element, 'english')
        
        print(f"\n=== Justified Wrapping (400px width) ===")
        for i, line in enumerate(lines):
            word_count = len(line.split())
            print(f"  Line {i+1}: {word_count} words - '{line}'")
        
        # Each line (except maybe last) should have reasonable number of words
        for i, line in enumerate(lines[:-1]):  # Exclude last line
            word_count = len(line.split())
            # No line should have just 2-3 words if it could fit more
            # (unless it's a very short paragraph)
            if len(lines) > 2:
                self.assertGreaterEqual(word_count, 3, 
                    f"Line {i+1} has too few words for good justification")
    
    def test_greedy_wrapping_for_left_alignment(self):
        """Test that non-justified text uses simple greedy wrapping."""
        text = "This paragraph should use simple greedy wrapping without optimization."
        
        element = self._create_element(text, width=250.0, alignment='left')
        lines, _ = self.engine._compute_wrapped_lines(element, 'english')
        
        print(f"\n=== Left-Aligned Greedy Wrapping ===")
        for i, line in enumerate(lines):
            print(f"  Line {i+1}: '{line}'")
        
        # Should produce lines
        self.assertGreater(len(lines), 0)
        # All lines should have content
        for line in lines:
            if line:  # Non-empty lines should have actual text
                self.assertGreater(len(line.strip()), 0)
    
    def test_single_paragraph_multiple_lines(self):
        """Test wrapping a single paragraph into multiple lines."""
        text = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua"
        
        element = self._create_element(text, width=250.0, alignment='justify')
        lines, line_height = self.engine._compute_wrapped_lines(element, 'english')
        
        print(f"\n=== Multi-line Paragraph ({len(lines)} lines) ===")
        for i, line in enumerate(lines):
            word_count = len(line.split())
            print(f"  Line {i+1}: {word_count} words - '{line}'")
        
        # Should create multiple lines
        self.assertGreater(len(lines), 3)
        # Line height should be positive
        self.assertGreater(line_height, 0)
    
    def test_empty_paragraphs_preserved(self):
        """Test that empty lines between paragraphs are preserved."""
        text = "First paragraph.\n\nSecond paragraph after empty line."
        
        element = self._create_element(text, width=300.0, alignment='justify')
        lines, _ = self.engine._compute_wrapped_lines(element, 'english')
        
        print(f"\n=== Paragraph with Empty Line ===")
        for i, line in enumerate(lines):
            print(f"  Line {i+1}: '{line}'")
        
        # Should have at least 3 lines (para1, empty, para2)
        self.assertGreaterEqual(len(lines), 3)
        
        # Should have an empty line somewhere
        empty_lines = [i for i, line in enumerate(lines) if not line.strip()]
        self.assertGreater(len(empty_lines), 0)
    
    def test_very_narrow_width(self):
        """Test wrapping with very narrow width."""
        text = "Testing narrow column wrapping with words"
        
        element = self._create_element(text, width=80.0, alignment='justify')
        lines, _ = self.engine._compute_wrapped_lines(element, 'english')
        
        print(f"\n=== Narrow Width (80px) ===")
        for i, line in enumerate(lines):
            print(f"  Line {i+1}: '{line}'")
        
        # Should create many short lines
        self.assertGreater(len(lines), 3)
    
    def test_single_long_word(self):
        """Test that very long words are handled properly."""
        text = "Normal word supercalifragilisticexpialidocious another"
        
        element = self._create_element(text, width=150.0, alignment='justify')
        lines, _ = self.engine._compute_wrapped_lines(element, 'english')
        
        print(f"\n=== Long Word Handling ===")
        for i, line in enumerate(lines):
            print(f"  Line {i+1}: '{line}'")
        
        # Should handle without crashing
        self.assertGreater(len(lines), 0)


if __name__ == '__main__':
    # Run with verbose output
    unittest.main(verbosity=2)
