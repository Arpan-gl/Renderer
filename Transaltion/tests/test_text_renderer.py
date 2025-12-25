import io
import unittest

from reportlab.pdfgen.canvas import Canvas

from src.font_manager import FontManager
from src.models import BoundingBox, FontStyle, TextAlignment, TextElement
from src.text_renderer import TextRenderer


class TestTextRendererJustification(unittest.TestCase):
    """Regression tests for justification rendering in TextRenderer."""

    def setUp(self) -> None:
        self.font_manager = FontManager()
        self.renderer = TextRenderer(self.font_manager)

    @staticmethod
    def _make_canvas() -> Canvas:
        buffer = io.BytesIO()
        return Canvas(buffer)

    def _resolve_font(self, font: FontStyle, target_language: str):
        mapping = self.font_manager.map_font(font.family, target_language)
        resolved_font, style_supported = self.font_manager.resolve_font(
            mapping.reportlab_name,
            bold=font.bold,
            italic=font.italic,
            target_language=target_language,
        )
        simulate_bold = font.bold and not style_supported
        return resolved_font, simulate_bold

    def test_justified_lines_reach_right_edge(self):
        bbox = BoundingBox(x=36.0, y=36.0, width=320.0, height=180.0)
        alignment = TextAlignment(horizontal='justify', vertical='top', line_spacing=1.0)
        font = FontStyle(family='Helvetica', size=12.0)
        text = (
            "Balanced spacing keeps lines tidy\n"
            "Precise adjustments reach the margin\n"
            "Last line may remain shorter"
        )
        element = TextElement(
            text=text,
            bbox=bbox,
            font=font,
            alignment=alignment,
            element_type='paragraph',
        )

        canvas = self._make_canvas()
        resolved_font, simulate_bold = self._resolve_font(font, 'english')
        render_infos = self.renderer._render_multiline_text(
            canvas,
            element,
            resolved_font,
            font.size,
            simulate_bold=simulate_bold,
            target_language='english',
        )

        self.assertGreaterEqual(len(render_infos), 2)
        right_edge = element.bbox.x + element.bbox.width
        for info in render_infos[:-1]:
            line_end = info['x_start'] + info['text_width']
            self.assertAlmostEqual(line_end, right_edge, delta=0.5)

    def test_shaped_justified_lines_reach_right_edge(self):
        if not self.renderer.shaper.requires_shaping('hindi'):
            self.skipTest('HarfBuzz shaping is not available in this environment')

        bbox = BoundingBox(x=40.0, y=40.0, width=340.0, height=200.0)
        alignment = TextAlignment(horizontal='justify', vertical='top', line_spacing=1.05)
        font = FontStyle(family='TiroDevanagariHindi', size=14.0)
        text = (
            "यह पंक्ति समान रूप से विस्तृत होगी\n"
            "दूसरी पंक्ति भी किनारे तक पहुँचेगी\n"
            "अंतिम पंक्ति स्वाभाविक रहेगी"
        )
        element = TextElement(
            text=text,
            bbox=bbox,
            font=font,
            alignment=alignment,
            element_type='paragraph',
        )

        canvas = self._make_canvas()
        resolved_font, simulate_bold = self._resolve_font(font, 'hindi')
        render_infos = self.renderer._render_multiline_text(
            canvas,
            element,
            resolved_font,
            font.size,
            simulate_bold=simulate_bold,
            target_language='hindi',
        )

        self.assertGreaterEqual(len(render_infos), 2)
        right_edge = element.bbox.x + element.bbox.width
        for info in render_infos[:-1]:
            line_end = info['x_start'] + info['text_width']
            self.assertAlmostEqual(line_end, right_edge, delta=0.8)


if __name__ == '__main__':
    unittest.main(verbosity=2)
