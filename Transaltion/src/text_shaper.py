from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple, TYPE_CHECKING

from fontTools.ttLib import TTFont as FontToolsTTFont
from fontTools.pens.basePen import BasePen
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfgen.pathobject import PDFPathObject

from src.languages import language_orchestrator

try:  # pragma: no cover - availability depends on environment
    import uharfbuzz as hb
except Exception:  # pragma: no cover - fallback when harfbuzz missing
    hb = None

if TYPE_CHECKING:  # pragma: no cover
    from .font_manager import FontManager


@dataclass
class ShapedGlyph:
    """Represents a single shaped glyph with positional information."""

    glyph_id: int
    glyph_name: str
    cluster: int
    x_offset: float
    y_offset: float
    x_advance: float
    y_advance: float


@dataclass
class ShapedText:
    """Collection of glyphs representing shaped output for a string."""

    text: str
    glyphs: List[ShapedGlyph]
    width: float
    units_per_em: int
    font_name: str
    cluster_map: Dict[int, Tuple[int, int]]  # cluster -> (start_idx, end_idx inclusive)


class _ReportLabPen(BasePen):
    """Pen that records glyph outlines directly into a ReportLab path."""

    def __init__(
        self,
        glyph_set,
        path: PDFPathObject,
        scale: float,
        x_offset: float,
        y_offset: float,
    ) -> None:
        super().__init__(glyph_set)
        self._path = path
        self._scale = scale
        self._x_offset = x_offset
        self._y_offset = y_offset
        self.has_content = False

    def _transform(self, point: Tuple[float, float]) -> Tuple[float, float]:
        x, y = point
        # Round to 2 decimal places to reduce PDF file size
        return (
            round(self._x_offset + x * self._scale, 2),
            round(self._y_offset + y * self._scale, 2),
        )

    def _moveTo(self, p0: Tuple[float, float]) -> None:
        x, y = self._transform(p0)
        self._path.moveTo(x, y)
        self.has_content = True

    def _lineTo(self, p1: Tuple[float, float]) -> None:
        x, y = self._transform(p1)
        self._path.lineTo(x, y)
        self.has_content = True

    def _curveToOne(
        self,
        p1: Tuple[float, float],
        p2: Tuple[float, float],
        p3: Tuple[float, float],
    ) -> None:
        x1, y1 = self._transform(p1)
        x2, y2 = self._transform(p2)
        x3, y3 = self._transform(p3)
        self._path.curveTo(x1, y1, x2, y2, x3, y3)
        self.has_content = True

    def _closePath(self) -> None:
        self._path.close()


class TextShaper:
    """Shapes complex-script text and renders glyph outlines to a canvas."""

    def __init__(self, font_manager: "FontManager", enable_text_layer: bool = True) -> None:
        self.font_manager = font_manager
        self._font_cache: Dict[str, Dict[str, object]] = {}
        self.enable_text_layer = enable_text_layer

    @staticmethod
    def _harfbuzz_available() -> bool:
        return hb is not None

    def requires_shaping(self, target_language: str) -> bool:
        if not self._harfbuzz_available():
            return False
        try:
            config = language_orchestrator.get_config(target_language)
            return config.requires_shaping
        except Exception:
            return False

    def shape_text(
        self,
        text: str,
        font_name: str,
        font_size: float,
    ) -> Optional[ShapedText]:
        """Return shaped glyph data for the supplied text if possible."""
        if not text:
            return ShapedText(
                text=text,
                glyphs=[],
                width=0.0,
                units_per_em=1,
                font_name=font_name,
                cluster_map={},
            )

        resources = self._ensure_font_resources(font_name)
        if not resources or resources.get("hb_font") is None:
            return None

        hb_font = resources["hb_font"]
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(hb_font, buffer)

        infos = buffer.glyph_infos
        positions = buffer.glyph_positions
        units_per_em = resources["units_per_em"]
        scale = font_size / float(units_per_em)

        glyphs: List[ShapedGlyph] = []
        width = 0.0
        tt_font: FontToolsTTFont = resources["ttfont"]  # type: ignore[assignment]

        for info, pos in zip(infos, positions):
            glyph_id = info.codepoint
            glyph_name = tt_font.getGlyphName(glyph_id)
            x_offset = pos.x_offset * scale
            y_offset = pos.y_offset * scale
            x_advance = pos.x_advance * scale
            y_advance = pos.y_advance * scale
            glyphs.append(
                ShapedGlyph(
                    glyph_id=glyph_id,
                    glyph_name=glyph_name,
                    cluster=info.cluster,
                    x_offset=x_offset,
                    y_offset=y_offset,
                    x_advance=x_advance,
                    y_advance=y_advance,
                )
            )
            width += x_advance

        cluster_map: Dict[int, Tuple[int, int]] = {}
        for idx, glyph in enumerate(glyphs):
            start, end = cluster_map.get(glyph.cluster, (idx, idx))
            start = min(start, idx)
            end = max(end, idx)
            cluster_map[glyph.cluster] = (start, end)

        return ShapedText(
            text=text,
            glyphs=glyphs,
            width=width,
            units_per_em=units_per_em,
            font_name=font_name,
            cluster_map=cluster_map,
        )

    def draw_glyphs(
        self,
        canvas: Canvas,
        shaped_text: ShapedText,
        x_start: float,
        baseline: float,
        font_size: float,
        simulate_bold: bool = False,
        bold_offset: float = 0.0,
        extra_advances: Optional[List[float]] = None,
        tight_bounds: bool = False,
    ) -> float:
        """
        Render shaped glyphs onto the canvas and return rendered width.
        
        Args:
            canvas: ReportLab canvas
            shaped_text: Shaped text data
            x_start: Starting x position
            baseline: Baseline y position
            font_size: Font size
            simulate_bold: Whether to simulate bold by double-drawing
            bold_offset: Offset for bold simulation
            extra_advances: Additional advance values for justification
            tight_bounds: If True, remove left-side padding from glyphs (for decorative letters)
        
        Returns:
            Rendered width in points
        """
        if not shaped_text.glyphs:
            return 0.0

        resources = self._ensure_font_resources(shaped_text.font_name)
        if not resources:
            return 0.0

        glyph_set = resources["glyph_set"]
        units_per_em = resources["units_per_em"]
        cursor_x = 0.0
        cursor_y = 0.0
        rendered_width = 0.0
        advances = extra_advances or [0.0] * len(shaped_text.glyphs)

        # First calculate the total rendered width
        temp_cursor_x = 0.0
        for index, glyph in enumerate(shaped_text.glyphs):
            advance = glyph.x_advance + (advances[index] if index < len(advances) else 0.0)
            temp_cursor_x += advance
        total_width = temp_cursor_x

        # SOLUTION: Render invisible text first so it's selectable/extractable
        # Draw the text stretched across the full width to ensure all characters are extractable
        # Only add invisible text layer if enabled (can be disabled to reduce file size)
        if self.enable_text_layer:
            self._draw_invisible_text_stretched(
                canvas, 
                shaped_text.text, 
                x_start, 
                baseline, 
                font_size, 
                total_width,
                shaped_text.font_name
            )

        # Create a single path for the entire line to prevent conflation artifacts
        # Merging all glyphs into one path ensures the renderer treats them as a single shape
        # This eliminates the white cracks between overlapping components without needing strokes
        path = canvas.beginPath()

        for index, glyph in enumerate(shaped_text.glyphs):
            x_pos = x_start + cursor_x + glyph.x_offset
            y_pos = baseline + cursor_y + glyph.y_offset
            self._add_glyph_to_path(
                path,
                glyph_set,
                glyph.glyph_name,
                x_pos,
                y_pos,
                font_size,
                units_per_em,
                tight_bounds=tight_bounds,
                glyph_index=index,
            )
            if simulate_bold and bold_offset > 0.0:
                self._add_glyph_to_path(
                    path,
                    glyph_set,
                    glyph.glyph_name,
                    x_pos + bold_offset,
                    y_pos,
                    font_size,
                    units_per_em,
                    tight_bounds=tight_bounds,
                    glyph_index=index,
                )

            advance = glyph.x_advance + (advances[index] if index < len(advances) else 0.0)
            cursor_x += advance
            cursor_y += glyph.y_advance
            rendered_width = cursor_x

        # Draw the single merged path once
        if path.getCode():
            # Use Non-Zero Winding Rule ('f') explicitly to ensure overlaps are filled, not holed
            # canvas.drawPath uses the default which might be Even-Odd in some contexts
            code = path.getCode()
            if code:
                canvas.addLiteral(code + ' f')

        return rendered_width

    def build_space_adjustments(
        self,
        shaped_text: ShapedText,
        extra_per_slot: float,
        requested_slots: int,
    ) -> Tuple[List[float], int]:
        """Return per-glyph advance adjustments for justification spacing."""
        glyph_count = len(shaped_text.glyphs)
        adjustments = [0.0] * glyph_count
        if glyph_count == 0 or extra_per_slot <= 0.0 or requested_slots <= 0:
            return adjustments, 0

        applied = 0
        text_chars = list(shaped_text.text)
        sorted_clusters = sorted(shaped_text.cluster_map.items(), key=lambda item: item[0])

        for cluster_index, (start_idx, end_idx) in sorted_clusters:
            if cluster_index >= len(text_chars):
                continue
            if not text_chars[cluster_index].isspace():
                continue
            last_glyph_index = min(end_idx, glyph_count - 1)
            adjustments[last_glyph_index] += extra_per_slot
            applied += 1
            if applied >= requested_slots:
                break

        return adjustments, applied

    def _ensure_font_resources(self, font_name: str) -> Optional[Dict[str, object]]:
        cached = self._font_cache.get(font_name)
        if cached:
            return cached

        source = self.font_manager.get_font_source(font_name)
        if not source:
            return None

        font_path, subfont_index = source
        ttc_index = subfont_index or 0

        try:
            with open(font_path, "rb") as fh:
                font_data = fh.read()
            tt_font = FontToolsTTFont(font_path, fontNumber=ttc_index)
            glyph_set = tt_font.getGlyphSet()
            units_per_em = tt_font["head"].unitsPerEm
            hb_font = None
            if self._harfbuzz_available():
                face = hb.Face(font_data, ttc_index)
                hb_font = hb.Font(face)
                hb_font.scale = (units_per_em, units_per_em)
                hb.ot_font_set_funcs(hb_font)

            resources = {
                "path": font_path,
                "index": ttc_index,
                "data": font_data,
                "ttfont": tt_font,
                "glyph_set": glyph_set,
                "units_per_em": units_per_em,
                "hb_font": hb_font,
            }
            self._font_cache[font_name] = resources
            return resources
        except Exception as exc:  # pragma: no cover - defensive logging
            print(f"[TextShaper] Failed to prepare font resources for {font_name}: {exc}")
            return None

    @staticmethod
    def _draw_invisible_text_stretched(
        canvas: Canvas, 
        text: str, 
        x_start: float, 
        baseline: float, 
        font_size: float,
        total_width: float,
        font_name: str = None
    ) -> None:
        """
        Draw invisible text stretched across the full rendered width.
        This ensures all characters are properly extractable by PDF readers.
        
        Args:
            canvas: ReportLab canvas
            text: Original text string
            x_start: Starting x position
            baseline: Baseline y position
            font_size: Font size
            total_width: Total width of rendered glyphs
            font_name: Font name to use
        """
        try:
            canvas.saveState()
            
            # Use the same font as the glyphs if provided
            actual_font = font_name if font_name else 'Helvetica'
            try:
                # Check if font is registered
                from reportlab.pdfbase import pdfmetrics
                if actual_font not in pdfmetrics.getRegisteredFontNames():
                    # Try to find a compatible font if the specific one isn't found
                    # This is a fallback, but better than Helvetica for non-Latin
                    if 'Devanagari' in actual_font or 'Hindi' in actual_font:
                        for f in pdfmetrics.getRegisteredFontNames():
                            if 'Devanagari' in f or 'Hindi' in f:
                                actual_font = f
                                break
                
                canvas.setFont(actual_font, font_size)
            except:
                # If all else fails, fall back to Helvetica (will break non-Latin copy-paste)
                # But we try to avoid this
                print(f"[TextShaper] Warning: Font {actual_font} not found for invisible text. Copy-paste may be affected.")
                actual_font = 'Helvetica'
                canvas.setFont(actual_font, font_size)
            
            # Calculate how much we need to stretch the text
            # We'll use horizontal scaling to make the invisible text span the full width
            from reportlab.pdfbase import pdfmetrics
            
            try:
                font = pdfmetrics.getFont(actual_font)
                natural_width = sum(font.face.getCharWidth(ord(char)) for char in text)
                natural_width = (natural_width / 1000.0) * font_size
            except:
                # Fallback: estimate natural width
                natural_width = len(text) * font_size * 0.6
            
            # Calculate the scaling factor needed
            if natural_width > 0 and total_width > 0:
                h_scale = (total_width / natural_width) * 100  # ReportLab expects percentage
            else:
                h_scale = 100  # No scaling needed
            
            # Use text object for better control - the text rendering mode (Tr) must be
            # set INSIDE the BT/ET block, so we use the textRenderingMode method on the text object
            text_obj = canvas.beginText()
            text_obj.setTextOrigin(x_start, baseline)
            text_obj.setFont(actual_font, font_size)
            text_obj.setHorizScale(h_scale)
            # Set text rendering mode to invisible (3) INSIDE the text object
            # This ensures it's properly scoped to this text block only
            text_obj.setTextRenderMode(3)
            
            # Draw the stretched text
            text_obj.textOut(text)
            canvas.drawText(text_obj)
            
            # NOTE: We don't need to reset Tr here because:
            # 1. The text rendering mode is per-text-block (inside BT/ET)
            # 2. restoreState() will restore graphics state
            # 3. Each new beginText() starts with default rendering mode
            
            canvas.restoreState()
        except Exception as e:
            # If invisible text fails, continue without it
            print(f"[TextShaper] Warning: Failed to add invisible text layer: {e}")

    @staticmethod
    def _begin_actual_text(canvas: Canvas, text: str) -> None:
        """Begin a marked content section with ActualText to embed the original text."""
        # NOTE: This approach doesn't work reliably with ReportLab
        # Using invisible text layer instead (see _draw_invisible_text)
        pass

    @staticmethod
    def _end_actual_text(canvas: Canvas) -> None:
        """End the marked content section."""
        # NOTE: This approach doesn't work reliably with ReportLab
        # Using invisible text layer instead (see _draw_invisible_text)
        pass

    @staticmethod
    def _add_glyph_to_path(
        path: PDFPathObject,
        glyph_set,
        glyph_name: str,
        x_pos: float,
        y_pos: float,
        font_size: float,
        units_per_em: int,
        tight_bounds: bool = False,
        glyph_index: int = 0,
    ) -> None:
        """
        Add a single glyph outline to an existing path.
        
        Args:
            path: ReportLab PDFPathObject to append to
            glyph_set: Font glyph set
            glyph_name: Name of the glyph to draw
            x_pos: X position
            y_pos: Y position
            font_size: Font size
            units_per_em: Font units per em
            tight_bounds: If True, remove top padding from first glyph only (for decorative letters)
            glyph_index: Index of the glyph in the sequence (0 = first glyph)
        """
        glyph = glyph_set.get(glyph_name)
        if glyph is None:
            return

        y_offset = y_pos
        
        # Remove top padding for tight rendering (e.g., decorative letters)
        # Only apply to the FIRST glyph (the main consonant), not to matras or other combining marks
        if tight_bounds and glyph_index == 0:
            try:
                from fontTools.pens.boundsPen import BoundsPen
                
                # Use BoundsPen to calculate the actual drawn bounds (tight ink bounds)
                bounds_pen = BoundsPen(glyph_set)
                glyph.draw(bounds_pen)
                bounds = bounds_pen.bounds
                
                if bounds is not None:
                    xMin, yMin, xMax, yMax = bounds
                    # yMax is the topmost point where there's actual ink
                    # yMin is the bottommost point (for descenders and matras below)
                    scale = font_size / float(units_per_em)
                    
                    # Try to get the actual ascender from the font
                    try:
                        # Access the font from glyph_set
                        if hasattr(glyph_set, 'font'):
                            tt_font = glyph_set.font
                            # Try OS/2 table first (typographic ascender)
                            if 'OS/2' in tt_font:
                                ascender = tt_font['OS/2'].sTypoAscender
                            # Fall back to hhea table
                            elif 'hhea' in tt_font:
                                ascender = tt_font['hhea'].ascent
                            else:
                                ascender = units_per_em * 0.8
                        else:
                            ascender = units_per_em * 0.8
                    except:
                        ascender = units_per_em * 0.8
                    
                    # Calculate the padding between expected top (ascender) and actual ink (yMax)
                    top_padding = ascender - yMax
                    
                    # Shift the glyph up to remove MOST of the top padding
                    # But keep a small offset (reduce by 70% instead of 100%) so it sits slightly lower
                    # This prevents the letter from being too tight and gives proper spacing
                    y_offset = y_pos + (top_padding * scale * 0.70)
            except Exception as e:
                # If calculation fails, use original position
                import traceback
                print(f"[TextShaper] Debug - tight bounds error: {e}")
                traceback.print_exc()
                pass

        pen = _ReportLabPen(
            glyph_set,
            path,
            scale=font_size / float(units_per_em),
            x_offset=x_pos,
            y_offset=y_offset,
        )
        glyph.draw(pen)
