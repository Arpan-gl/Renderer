import unittest

from src.transliteration import contains_devanagari, devanagari_to_hinglish


class TransliterationTests(unittest.TestCase):
    """Validate basic Hinglish transliteration utilities."""

    def test_contains_devanagari_detection(self):
        self.assertTrue(contains_devanagari("बाघ"))
        self.assertFalse(contains_devanagari("bagh"))
        self.assertFalse(contains_devanagari(""))

    def test_transliteration_removes_devanagari(self):
        source = "द रूप बुक ऑफ़ शिकार की कहानियाँ (1929)"
        result = devanagari_to_hinglish(source)

        # Should not be identical to the source and should remove Devanagari letters
        self.assertNotEqual(result, source)
        self.assertFalse(contains_devanagari(result))

        # Preserve parentheses and numerals
        self.assertIn("(1929)", result)

        # Result should contain Latin characters and multiple words
        latin_chars = [ch for ch in result if ch.isalpha() and ch.isascii()]
        self.assertGreater(len(latin_chars), 0)
        self.assertGreater(len(result.split()), 1)


if __name__ == "__main__":
    unittest.main()
