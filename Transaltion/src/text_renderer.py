"""
Text Renderer for PDF Reconstruction

Handles text rendering with proper formatting, justification, and styling.
Measures text width and adjusts spacing to fit bounding boxes.
"""

from typing import Optional, Tuple, List, Dict, Any
import math
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.lib.colors import Color, black
from src.models import TextElement, BoundingBox, FontStyle
from src.font_manager import FontManager
from src.text_shaper import TextShaper, ShapedText


class TextRenderer:
    """
    Renders text elements with precise formatting and justification.
    
    Handles:
    - Basic text rendering with positioning
    - Text justification with word spacing calculation
    - Font style application (bold, italic, underline, color)
    - Text width measurement and spacing adjustment
    """
    
    def __init__(self, font_manager: FontManager, enable_text_layer: bool = True):
        """
        Initialize TextRenderer.
        
        Args:
            font_manager: FontManager instance for font handling
            enable_text_layer: Whether to add invisible text layer for shaped text (default: True)
        """
        self.font_manager = font_manager
        self.shaper = TextShaper(font_manager, enable_text_layer=enable_text_layer)
    
    def render_text(self, canvas: Canvas, element: TextElement, target_language: str = 'english'):
        """
        Render text element with basic formatting.
        Font size is adjusted per line to fit within bounding box.
        Draws white background first to clear any existing content.
        
        Args:
            canvas: ReportLab canvas to draw on
            element: TextElement to render
            target_language: Target language for font selection
        """
        if not element.text or not element.text.strip():
            return

        # Map font to ReportLab-compatible font
        try:
            font_mapping = self.font_manager.map_font(element.font.family, target_language)
            base_font = font_mapping.reportlab_name

            resolved_font, style_supported = self.font_manager.resolve_font(
                base_font,
                bold=element.font.bold,
                italic=element.font.italic,
                target_language=target_language
            )
            simulate_bold = element.font.bold and not style_supported

            font_size = max(1.0, element.font.size)

            # Draw white background to clear existing content while preserving drop-cap region
            # TEMPORARILY DISABLED FOR DEBUGGING
            # self._draw_background(canvas, element, resolved_font, font_size)

            # Set text color
            color = self._convert_color(element.font.color)
            canvas.setFillColor(color)
            canvas.setStrokeColor(color)
            canvas.setLineWidth(font_size * 0.009) 
            render_infos = self._render_multiline_text(
                canvas,
                element,
                resolved_font,
                font_size,
                simulate_bold=simulate_bold,
                target_language=target_language
            )
        except Exception as e:
            import traceback
            traceback.print_exc()
            return

        # Apply underline if needed
        if element.font.underline and render_infos:
            self._draw_underline(canvas, element, resolved_font, render_infos)
    
    def _render_multiline_text(
        self,
        canvas: Canvas,
        element: TextElement,
        font_name: str,
        initial_font_size: float,
        simulate_bold: bool = False,
        target_language: str = 'english'
    ) -> List[Dict[str, Any]]:
        """Render single or multi-line text respecting alignment settings."""
        text = element.text or ""
        lines = text.split('\n') if '\n' in text else [text]

        font_size = max(1.0, initial_font_size)
        if len(lines) == 1:
            font_size = self._fit_font_size(
                lines[0],
                font_name,
                font_size,
                element.bbox,
                target_language=target_language,
            )

        canvas.setFont(font_name, font_size)

        metrics = self.font_manager.get_font_metrics(font_name, font_size)
        line_spacing = max(1.0, element.alignment.line_spacing)
        line_height = metrics['height'] * line_spacing
        total_height = line_height * len(lines)

        # If text doesn't fit vertically in bbox, reduce line spacing to fit
        # This prevents overlapping with adjacent elements
        if len(lines) > 1 and total_height > element.bbox.height:
            # Calculate required line spacing to fit all lines in bbox
            required_line_height = element.bbox.height / len(lines)
            line_spacing = required_line_height / metrics['height']
            line_spacing = max(0.8, line_spacing)  # Don't go below 0.8x spacing
            line_height = metrics['height'] * line_spacing
            total_height = line_height * len(lines)

        extra_space = max(0.0, element.bbox.height - total_height)
        if element.alignment.vertical == 'middle':
            top_offset = extra_space / 2.0
        elif element.alignment.vertical == 'bottom':
            top_offset = extra_space
        else:
            top_offset = 0.0

        baseline_start = element.bbox.y + element.bbox.height - top_offset - metrics['ascent']

        render_infos: List[Dict[str, Any]] = []

        indent_info = getattr(element, 'drop_cap_layout', None)
        needs_shaping = self.shaper.requires_shaping(target_language)
        bold_offset = self._bold_offset(font_size) if simulate_bold else 0.0
        
        # Check if this is a drop cap element - remove top padding for decorative letters
        is_drop_cap = getattr(element, 'element_type', None) == 'drop_cap'

        for idx, raw_line in enumerate(lines):
            line = raw_line.strip()
            baseline = baseline_start - idx * line_height

            shaped_line: Optional[ShapedText] = None
            if needs_shaping and line:
                shaped_line = self.shaper.shape_text(line, font_name, font_size)

            line_width = self._measure_text_width(
                line,
                font_name,
                font_size,
                target_language=target_language,
                shaped_line=shaped_line,
            )

            line_indent = 0.0
            if indent_info and element.alignment.horizontal in {'left', 'justify'}:
                if idx < indent_info.line_count:
                    line_indent = min(indent_info.indent, max(element.bbox.width - 1.0, 0.0))

            effective_width = max(0.0, element.bbox.width - line_indent)

            if element.alignment.horizontal == 'right':
                x_position = element.bbox.x + max(0.0, element.bbox.width - line_width)
            elif element.alignment.horizontal == 'center':
                x_position = element.bbox.x + max(0.0, (element.bbox.width - line_width) / 2.0)
            else:
                x_position = element.bbox.x + line_indent

            # Apply justification to all lines except the last line in multi-line blocks
            # For single-line blocks, apply justification if width usage is reasonable
            is_last_line = (idx == len(lines) - 1)
            is_single_line = (len(lines) == 1)
            
            # Check if line utilization is high enough to justify
            # Only skip justification for SINGLE-LINE elements that are very short (< 50% width)
            # This prevents spreading short centered text like "(Kept in shorthand.)" across full width
            # For multi-line blocks, justify all lines except the last
            line_utilization = line_width / effective_width if effective_width > 0 else 0
            is_sufficient_width = (not is_single_line) or (line_utilization >= 0.50)
            
            should_justify = (
                element.alignment.horizontal == 'justify'
                and bool(line)
                and effective_width > 0
                and not (is_last_line and not is_single_line)  # Skip last line of multi-line blocks
                and is_sufficient_width  # Skip very short single-line elements
            )

            extra_space_width = max(0.0, effective_width - line_width)

            if should_justify:
                x_start = element.bbox.x + line_indent
                if shaped_line:
                    rendered_width = self._render_justified_shaped_line(
                        canvas,
                        shaped_line,
                        x_start,
                        baseline,
                        effective_width,
                        font_name,
                        font_size,
                        simulate_bold=simulate_bold,
                        bold_offset=bold_offset,
                        extra_space=extra_space_width,
                        is_drop_cap=is_drop_cap,
                    )
                else:
                    rendered_width = self._render_justified_line(
                        canvas,
                        line,
                        x_start,
                        baseline,
                        effective_width,
                        font_name,
                        font_size,
                        simulate_bold,
                    )
                text_width = min(rendered_width, effective_width)
            else:
                if shaped_line and line:
                    rendered_width = self.shaper.draw_glyphs(
                        canvas,
                        shaped_line,
                        x_position,
                        baseline,
                        font_size,
                        simulate_bold=simulate_bold,
                        bold_offset=bold_offset,
                        tight_bounds=is_drop_cap,
                    )
                    text_width = rendered_width
                    x_start = x_position
                else:
                    self._draw_string(
                        canvas,
                        line,
                        x_position,
                        baseline,
                        font_name,
                        font_size,
                        simulate_bold,
                    )
                    x_start = x_position
                    text_width = line_width

            if indent_info and idx < getattr(indent_info, 'line_count', 0):
                text_width = min(text_width, effective_width)

            render_infos.append({
                'baseline': baseline,
                'x_start': x_start,
                'text_width': text_width,
                'font_size': font_size,
                'metrics': metrics,
            })

        return render_infos
    
    def _render_justified_line(
        self,
        canvas: Canvas,
        text: str,
        x: float,
        baseline: float,
        available_width: float,
        font_name: str,
        font_size: float,
        simulate_bold: bool,
    ) -> float:
        if available_width <= 0 or not text:
            self._draw_string(canvas, text, x, baseline, font_name, font_size, simulate_bold)
            return self._measure_text_width(text, font_name, font_size)

        base_width = self._measure_text_width(text, font_name, font_size)
        extra_space = available_width - base_width

        words = text.split()

        if len(words) <= 1:
            # Single word: stretch using character spacing
            if extra_space > 1e-6 and len(text) > 1:
                char_space = extra_space / (len(text) - 1)
                text_obj = canvas.beginText()
                text_obj.setTextOrigin(x, baseline)
                text_obj.setFont(font_name, font_size)
                text_obj.setCharSpace(char_space)
                text_obj.textOut(text)
                canvas.drawText(text_obj)

                if simulate_bold:
                    offset = self._bold_offset(font_size)
                    bold_obj = canvas.beginText()
                    bold_obj.setTextOrigin(x + offset, baseline)
                    bold_obj.setFont(font_name, font_size)
                    bold_obj.setCharSpace(char_space)
                    bold_obj.textOut(text)
                    canvas.drawText(bold_obj)
            else:
                self._draw_string(canvas, text, x, baseline, font_name, font_size, simulate_bold)
            return max(available_width, base_width)

        space_width = self._measure_text_width(" ", font_name, font_size)
        gap_count = len(words) - 1
        word_widths = [self._measure_text_width(word, font_name, font_size) for word in words]

        if gap_count <= 0 or (base_width >= available_width and extra_space <= 1e-6):
            self._draw_string(canvas, text, x, baseline, font_name, font_size, simulate_bold)
            return base_width

        # Manual word positioning for pixel-perfect justification
        extra_space = max(extra_space, 0.0)
        
        # Calculate exact positions for each word to fill the available width
        total_word_width = sum(word_widths)
        total_gap_width = available_width - total_word_width
        gap_width = total_gap_width / gap_count if gap_count > 0 else 0.0
        
        # Position each word manually
        cursor_x = x
        for idx, word in enumerate(words):
            canvas.drawString(cursor_x, baseline, word)
            if simulate_bold:
                offset = self._bold_offset(font_size)
                canvas.drawString(cursor_x + offset, baseline, word)
            
            cursor_x += word_widths[idx]
            if idx < gap_count:
                cursor_x += gap_width

        return available_width

    def _render_justified_shaped_line(
        self,
        canvas: Canvas,
        shaped_line: ShapedText,
        x: float,
        baseline: float,
        available_width: float,
        font_name: str,
        font_size: float,
        simulate_bold: bool,
        bold_offset: float,
        extra_space: float,
        is_drop_cap: bool,
    ) -> float:
        """Render justified line for shaped text with precise per-glyph adjustments."""
        glyph_count = len(shaped_line.glyphs)
        if glyph_count == 0:
            return 0.0

        if available_width <= 0:
            return self.shaper.draw_glyphs(
                canvas,
                shaped_line,
                x,
                baseline,
                font_size,
                simulate_bold=simulate_bold,
                bold_offset=bold_offset,
                tight_bounds=is_drop_cap,
            )

        extra_space = max(extra_space, 0.0)
        if extra_space <= 1e-6:
            return self.shaper.draw_glyphs(
                canvas,
                shaped_line,
                x,
                baseline,
                font_size,
                simulate_bold=simulate_bold,
                bold_offset=bold_offset,
                tight_bounds=is_drop_cap,
            )

        adjustments = [0.0] * glyph_count

        # First pass: distribute all space across whitespace positions
        space_slots = sum(1 for char in shaped_line.text if char.isspace())
        if space_slots > 0 and extra_space > 1e-6:
            per_slot = extra_space / space_slots
            slot_adjustments, applied_count = self.shaper.build_space_adjustments(
                shaped_line,
                per_slot,
                space_slots,
            )
            for idx in range(glyph_count):
                adjustments[idx] += slot_adjustments[idx]
            
            # Calculate actual applied space
            applied_space = sum(slot_adjustments)
            remaining = extra_space - applied_space
            
            # If there's still remaining space due to rounding, add to last space
            if abs(remaining) > 1e-6 and applied_count > 0:
                for idx in range(glyph_count - 1, -1, -1):
                    if slot_adjustments[idx] > 0:
                        adjustments[idx] += remaining
                        break
        elif extra_space > 1e-6:
            # No spaces, distribute across all glyph gaps
            char_gaps = max(1, glyph_count - 1)
            per_gap = extra_space / char_gaps
            for idx in range(min(char_gaps, glyph_count)):
                adjustments[idx] += per_gap
            
            # Add any remainder to last position
            allocated = per_gap * min(char_gaps, glyph_count)
            remainder = extra_space - allocated
            if abs(remainder) > 1e-9 and glyph_count > 0:
                adjustments[min(char_gaps, glyph_count - 1)] += remainder

        return self.shaper.draw_glyphs(
            canvas,
            shaped_line,
            x,
            baseline,
            font_size,
            simulate_bold=simulate_bold,
            bold_offset=bold_offset,
            extra_advances=adjustments,
            tight_bounds=is_drop_cap,
        )

    def _draw_string(
        self,
        canvas: Canvas,
        text: str,
        x: float,
        baseline: float,
        font_name: str,
        font_size: float,
        simulate_bold: bool
    ) -> None:
        """Draw a single line of text, optionally simulating bold weight."""
        canvas.drawString(x, baseline, text)

        if simulate_bold and text:
            offset = self._bold_offset(font_size)
            canvas.drawString(x + offset, baseline, text)

    @staticmethod
    def _bold_offset(font_size: float) -> float:
        """Return a horizontal offset for synthetic bold rendering."""
        return max(0.3, font_size * 0.02)
    
    def _fit_font_size(
        self,
        text: str,
        font_name: str,
        original_size: float,
        bbox: BoundingBox,
        target_language: str = 'english'
    ) -> float:
        """Fit font size within bounding box while preserving original size when possible."""
        if not text:
            return original_size

        size = max(original_size, 1.0)
        tolerance = 0.5

        for _ in range(10):
            text_width = self._measure_text_width(
                text,
                font_name,
                size,
                target_language=target_language,
            )
            metrics = self.font_manager.get_font_metrics(font_name, size)
            text_height = metrics['height']

            fits_width = (bbox.width <= 0) or (text_width <= bbox.width + tolerance)
            fits_height = (bbox.height <= 0) or (text_height <= bbox.height + tolerance)

            if fits_width and fits_height:
                break

            scale_candidates = []
            if bbox.width > 0 and text_width > 0:
                scale_candidates.append(bbox.width / text_width)
            if bbox.height > 0 and text_height > 0:
                scale_candidates.append(bbox.height / text_height)

            if not scale_candidates:
                break

            scale = min(scale_candidates)
            scale = min(scale, 1.0)
            # Don't shrink font too much - minimum 85% of original size to preserve readability
            scale = max(scale, 0.9)

            new_size = size * scale
            if abs(new_size - size) < 0.1:
                size = new_size
                break
            size = max(new_size, 1.0)

        return size
    
    def _measure_text_width(
        self,
        text: str,
        font_name: str,
        font_size: float,
        target_language: str = 'english',
        shaped_line: Optional[ShapedText] = None,
    ) -> float:
        """
        Measure the width of text in points.
        
        Args:
            text: Text to measure
            font_name: Font name
            font_size: Font size in points
            target_language: Target language to enable shaping heuristics
            shaped_line: Optional pre-shaped glyph information
            
        Returns:
            Width of text in points
        """
        if shaped_line is not None:
            return shaped_line.width

        if text and self.shaper.requires_shaping(target_language):
            shaped = self.shaper.shape_text(text, font_name, font_size)
            if shaped:
                return shaped.width

        try:
            # Get font from ReportLab
            font = pdfmetrics.getFont(font_name)
            
            # Calculate width
            width = 0
            for char in text:
                width += font.face.getCharWidth(ord(char))
            
            # Scale from font units (1000 per em) to points
            return (width / 1000.0) * font_size
        except Exception:
            # Fallback: estimate width
            return len(text) * font_size * 0.6
    
    def _draw_underline(
        self,
        canvas: Canvas,
        element: TextElement,
        font_name: str,
        render_infos: List[Dict[str, Any]]
    ) -> None:
        """Draw underline(s) for a possibly multi-line text element."""
        bbox = element.bbox

        for info in render_infos:
            metrics = info['metrics']
            descent = metrics['descent']
            underline_y = info['baseline'] + (descent * 0.5)
            underline_y = max(bbox.y, underline_y)

            text_width = info['text_width']
            if bbox.width > 0:
                text_width = min(text_width, bbox.width)

            x_start = info['x_start']
            x_end = x_start + text_width

            canvas.saveState()
            canvas.setLineWidth(0.5)
            canvas.line(x_start, underline_y, x_end, underline_y)
            canvas.restoreState()

    def _calculate_horizontal_position(self, bbox: BoundingBox, text_width: float, alignment: str) -> float:
        """Calculate horizontal start position for text within bounding box."""
        if bbox.width <= 0:
            return bbox.x

        alignment = alignment or 'left'
        max_offset = bbox.width - text_width

        if max_offset < 0:
            return bbox.x

        if alignment == 'right':
            position = bbox.x + max_offset
        elif alignment == 'center':
            position = bbox.x + max_offset / 2.0
        else:
            position = bbox.x

        return max(bbox.x, min(position, bbox.x + max_offset))

    def _calculate_baseline(self, bbox: BoundingBox, metrics: dict, vertical_alignment: str) -> float:
        """Calculate baseline position respecting vertical alignment."""
        top = bbox.y + bbox.height
        bottom = bbox.y
        ascent = metrics.get('ascent', 0.0)
        descent = metrics.get('descent', 0.0)
        text_height = metrics.get('height', ascent - descent)

        if vertical_alignment == 'bottom':
            baseline = bottom - descent
        elif vertical_alignment == 'middle':
            center = bottom + (bbox.height / 2.0)
            baseline = center - (text_height / 2.0) + ascent
        else:
            baseline = top - ascent

        baseline = max(bottom, min(baseline, top))
        return baseline
    
    def _draw_background(self, canvas: Canvas, element: TextElement, font_name: str, font_size: float):
        """Draw white background rectangle while respecting drop-cap indentation."""
        bbox = element.bbox
        canvas.saveState()
        canvas.setFillColorRGB(1, 1, 1)

        layout = getattr(element, 'drop_cap_layout', None)
        if layout and layout.indent > 0 and bbox.width > 0 and bbox.height > 0:
            metrics = self.font_manager.get_font_metrics(font_name, font_size)
            line_spacing = max(1.0, element.alignment.line_spacing)
            line_height = metrics['height'] * line_spacing
            drop_height = min(bbox.height, line_height * layout.line_count)
            drop_height = max(0.0, drop_height)

            top_y = bbox.y + bbox.height
            drop_bottom_y = top_y - drop_height

            usable_width = max(0.0, bbox.width - layout.indent)
            if drop_height > 0 and usable_width > 0:
                canvas.rect(
                    bbox.x + layout.indent,
                    drop_bottom_y,
                    usable_width,
                    drop_height,
                    fill=1,
                    stroke=0
                )

            remaining_height = bbox.height - drop_height
            if remaining_height > 0:
                canvas.rect(
                    bbox.x,
                    bbox.y,
                    bbox.width,
                    remaining_height,
                    fill=1,
                    stroke=0
                )
            elif drop_height <= 0:
                canvas.rect(bbox.x, bbox.y, bbox.width, bbox.height, fill=1, stroke=0)
        else:
            canvas.rect(bbox.x, bbox.y, bbox.width, bbox.height, fill=1, stroke=0)

        canvas.restoreState()
    
    def _convert_color(self, color_tuple: Tuple[int, int, int]) -> Color:
        """
        Convert RGB tuple (0-255) to ReportLab Color object.
        
        Args:
            color_tuple: RGB color as (r, g, b) with values 0-255
            
        Returns:
            ReportLab Color object
        """
        if not color_tuple or len(color_tuple) != 3:
            return black
        
        r, g, b = color_tuple
        # Convert from 0-255 to 0-1 range
        return Color(r / 255.0, g / 255.0, b / 255.0)
    
    def measure_text_dimensions(
        self,
        text: str,
        font_name: str,
        font_size: float,
        target_language: str = 'english'
    ) -> Tuple[float, float]:
        """
        Measure text dimensions (width and height).
        
        Args:
            text: Text to measure
            font_name: Font name
            font_size: Font size
            target_language: Target language for shaping-aware measurement
            
        Returns:
            Tuple of (width, height) in points
        """
        width = self._measure_text_width(
            text,
            font_name,
            font_size,
            target_language=target_language,
        )
        
        # Get font metrics for height
        metrics = self.font_manager.get_font_metrics(font_name, font_size)
        height = metrics['height']
        
        return (width, height)
