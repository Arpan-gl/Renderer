"""
PDF Reconstructor for creating output PDFs with translated content.

Rebuilds PDFs with translated text while preserving exact layout, formatting,
and structure from the original document.
"""

import fitz  # PyMuPDF for adding links post-processing
from typing import Optional, Iterable
from dataclasses import replace
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
from io import BytesIO
from PIL import Image

from src.models import Document, Page, TextElement, TableElement, ImageElement, BoundingBox, Link
from src.font_manager import FontManager
from src.text_renderer import TextRenderer


HYPERLINK_RGB: tuple[int, int, int] = (0, 0, 255)


class PDFReconstructor:
    """
    Reconstructs PDF documents with translated content.
    
    Handles:
    - Creating output PDF using ReportLab
    - Rendering pages with all elements
    - Positioning text with exact coordinates
    - Drawing tables with borders
    - Placing images
    - Preserving page dimensions from source PDF
    """
    
    def __init__(self, target_language: str = 'english', enable_text_layer: bool = True):
        """
        Initialize PDFReconstructor.
        
        Args:
            target_language: Target language for font selection
            enable_text_layer: Whether to add invisible text layer for shaped text (default: True)
        """
        self.target_language = target_language
        self.font_manager = FontManager()
        self.text_renderer = TextRenderer(self.font_manager, enable_text_layer=enable_text_layer)
    
    def reconstruct(self, document: Document, output_path: str):
        """
        Reconstruct PDF from document model.
        
        Args:
            document: Document model with translated content
            output_path: Path to save output PDF
        """
        if not document.pages:
            raise ValueError("Document has no pages to reconstruct")
        
        # Create canvas with first page dimensions
        first_page = document.pages[0]
        page_size = (first_page.width, first_page.height)
        
        canvas = Canvas(output_path, pagesize=page_size)
        
        # Render each page
        for page in document.pages:
            self.render_page(page, canvas)
            canvas.showPage()  # Move to next page
        
        # Save the PDF
        canvas.save()
        
        # Post-process: Add links back using PyMuPDF
        self._add_links_to_pdf(document, output_path)
    
    def render_page(self, page: Page, canvas: Canvas):
        """
        Render a single page with all elements.
        Links are added in post-processing using PyMuPDF.
        
        Args:
            page: Page model with elements
            canvas: ReportLab canvas to draw on
        """
        # Set page size if different from current
        canvas.setPageSize((page.width, page.height))
        
        # Render all elements in order (convert coordinates for ReportLab)
        for element in page.elements:
            styled_element = self._apply_link_styling_to_element(element, page.links)
            converted_element = self._convert_element_coordinates(styled_element, page.height)

            if isinstance(converted_element, TextElement):
                self.render_text_element(converted_element, canvas)
            elif isinstance(converted_element, TableElement):
                self.render_table_element(converted_element, canvas)
            elif isinstance(converted_element, ImageElement):
                self.render_image_element(converted_element, canvas)

    def _apply_link_styling_to_element(self, element, links: Iterable[Link]):
        """Return a copy of the element with hyperlink styling applied when overlapping links exist."""
        if not links:
            return element

        if isinstance(element, TextElement):
            return self._style_text_for_links(element, links)

        if isinstance(element, TableElement):
            styled_cells = []
            for row in element.cells:
                styled_row = []
                for cell in row:
                    if cell is None:
                        styled_row.append(None)
                    else:
                        styled_row.append(self._style_text_for_links(cell, links))
                styled_cells.append(styled_row)

            return replace(element, cells=styled_cells)

        return element

    def _style_text_for_links(self, element: TextElement, links: Iterable[Link]) -> TextElement:
        """Apply hyperlink font styling when the text element intersects a link."""
        for link in links:
            if self._bboxes_overlap(element.bbox, link.bbox):
                if element.font.color == HYPERLINK_RGB:
                    return element

                return replace(
                    element,
                    font=replace(element.font, color=HYPERLINK_RGB)
                )

        return element

    @staticmethod
    def _bboxes_overlap(bbox1: BoundingBox, bbox2: BoundingBox, tolerance: float = 0.5) -> bool:
        """Check whether two bounding boxes overlap in the PDF coordinate space."""
        x1_min, y1_min = bbox1.x - tolerance, bbox1.y - tolerance
        x1_max = bbox1.x + bbox1.width + tolerance
        y1_max = bbox1.y + bbox1.height + tolerance

        x2_min, y2_min = bbox2.x - tolerance, bbox2.y - tolerance
        x2_max = bbox2.x + bbox2.width + tolerance
        y2_max = bbox2.y + bbox2.height + tolerance

        horizontal_overlap = x1_min < x2_max and x2_min < x1_max
        vertical_overlap = y1_min < y2_max and y2_min < y1_max

        return horizontal_overlap and vertical_overlap

    def _convert_element_coordinates(self, element, page_height: float):
        """Convert bounding boxes from PDF (top-left origin) to ReportLab (bottom-left origin)."""
        if isinstance(element, TextElement):
            bbox = self._convert_bbox(element.bbox, page_height)
            
            # For short LEFT-ALIGNED text elements (< 50 chars, single line), expand the bounding box width
            # This prevents unwanted text wrapping when translated text is longer than original
            # Common for: author attributions, titles, labels (but NOT centered titles)
            # Only expand if left-aligned to preserve center/right alignment
            if (len(element.text.strip()) < 50 and '\n' not in element.text and
                element.alignment.horizontal == 'left'):
                # Expand width by 50% to give more room for translation
                expanded_bbox = BoundingBox(
                    x=bbox.x,
                    y=bbox.y,
                    width=bbox.width * 1.5,
                    height=bbox.height
                )
                return replace(element, bbox=expanded_bbox)
            
            return replace(element, bbox=bbox)

        if isinstance(element, ImageElement):
            return replace(element, bbox=self._convert_bbox(element.bbox, page_height))

        if isinstance(element, TableElement):
            converted_bbox = self._convert_bbox(element.bbox, page_height)

            converted_cells = []
            for row in element.cells:
                converted_row = []
                for cell in row:
                    if cell is None:
                        converted_row.append(None)
                    else:
                        converted_row.append(replace(cell, bbox=self._convert_bbox(cell.bbox, page_height)))
                converted_cells.append(converted_row)

            return replace(element, bbox=converted_bbox, cells=converted_cells)

        # Non-text/table/image elements (shouldn't occur) - return as-is
        return element

    def _convert_bbox(self, bbox: BoundingBox, page_height: float) -> BoundingBox:
        """Convert a bounding box to ReportLab coordinate system."""
        converted_y = page_height - (bbox.y + bbox.height)
        if converted_y < 0:
            # Allow small negative rounding errors but clamp larger values to 0
            converted_y = 0.0 if converted_y > -1e-3 else max(converted_y, 0.0)
        return BoundingBox(x=bbox.x, y=converted_y, width=bbox.width, height=bbox.height)
    
    def render_text_element(self, element: TextElement, canvas: Canvas):
        """
        Render text element with exact positioning and formatting.
        
        Args:
            element: TextElement to render
            canvas: ReportLab canvas to draw on
        """
        # Use TextRenderer to handle all text rendering
        self.text_renderer.render_text(canvas, element, self.target_language)
    
    def render_table_element(self, element: TableElement, canvas: Canvas):
        """
        Render table with borders and cell content.
        
        Args:
            element: TableElement to render
            canvas: ReportLab canvas to draw on
        """
        bbox = element.bbox
        rows = element.rows
        cols = element.cols
        
        # Calculate cell dimensions
        cell_width = bbox.width / cols if cols > 0 else bbox.width
        cell_height = bbox.height / rows if rows > 0 else bbox.height
        
        # Draw table borders
        if element.borders:
            self._draw_table_borders(canvas, bbox, rows, cols, cell_width, cell_height, element.borders)
        
        # Render cell content
        for row_idx, row in enumerate(element.cells):
            for col_idx, cell in enumerate(row):
                if cell:
                    # Calculate cell position
                    cell_x = bbox.x + (col_idx * cell_width)
                    cell_y = bbox.y + bbox.height - ((row_idx + 1) * cell_height)
                    
                    # Create a modified cell element with adjusted position
                    cell_bbox = BoundingBox(
                        x=cell_x + 2,  # Small padding
                        y=cell_y + 2,
                        width=cell_width - 4,
                        height=cell_height - 4
                    )
                    
                    # Create a new TextElement with the cell's bounding box
                    cell_element = TextElement(
                        text=cell.text,
                        bbox=cell_bbox,
                        font=cell.font,
                        alignment=cell.alignment,
                        element_type=cell.element_type
                    )
                    
                    self.render_text_element(cell_element, canvas)
    
    def _draw_table_borders(self, canvas: Canvas, bbox: BoundingBox, rows: int, cols: int,
                           cell_width: float, cell_height: float, borders):
        """
        Draw table borders.
        
        Args:
            canvas: ReportLab canvas
            bbox: Table bounding box
            rows: Number of rows
            cols: Number of columns
            cell_width: Width of each cell
            cell_height: Height of each cell
            borders: BorderStyle object
        """
        # Set border style
        canvas.setLineWidth(borders.width if hasattr(borders, 'width') else 0.5)
        
        # Convert border color if available
        if hasattr(borders, 'color') and borders.color:
            from reportlab.lib.colors import Color
            r, g, b = borders.color
            canvas.setStrokeColor(Color(r / 255.0, g / 255.0, b / 255.0))
        
        # Draw horizontal lines
        for i in range(rows + 1):
            y = bbox.y + bbox.height - (i * cell_height)
            canvas.line(bbox.x, y, bbox.x + bbox.width, y)
        
        # Draw vertical lines
        for i in range(cols + 1):
            x = bbox.x + (i * cell_width)
            canvas.line(x, bbox.y, x, bbox.y + bbox.height)
    
    def render_image_element(self, element: ImageElement, canvas: Canvas):
        """
        Render image at exact position.
        
        Args:
            element: ImageElement to render
            canvas: ReportLab canvas to draw on
        """
        try:
            # Convert image data to PIL Image
            image_stream = BytesIO(element.image_data)
            pil_image = Image.open(image_stream)
            
            # Create ImageReader for ReportLab
            image_reader = ImageReader(pil_image)
            
            # Draw image at exact position with exact dimensions
            canvas.drawImage(
                image_reader,
                element.bbox.x,
                element.bbox.y,
                width=element.bbox.width,
                height=element.bbox.height,
                preserveAspectRatio=True,
                mask='auto'
            )
        except Exception as e:
            # If image rendering fails, draw a placeholder rectangle
            print(f"Warning: Failed to render image: {e}")
            canvas.setStrokeColorRGB(0.5, 0.5, 0.5)
            canvas.setFillColorRGB(0.9, 0.9, 0.9)
            canvas.rect(
                element.bbox.x,
                element.bbox.y,
                element.bbox.width,
                element.bbox.height,
                fill=1,
                stroke=1
            )
            
            # Draw "Image" text in center
            canvas.setFillColorRGB(0.5, 0.5, 0.5)
            canvas.setFont('Helvetica', 10)
            text_x = element.bbox.x + element.bbox.width / 2 - 15
            text_y = element.bbox.y + element.bbox.height / 2
            canvas.drawString(text_x, text_y, "Image")
    
    def _add_links_to_pdf(self, document: Document, pdf_path: str):
        """
        Add all links back to the PDF using PyMuPDF after ReportLab generation.
        This preserves internal and external links with exact destinations and visual highlighting.
        
        Args:
            document: Document model with link information
            pdf_path: Path to the PDF file to add links to
        """
        try:
            # Count total links across all pages
            total_links = sum(len(page.links) for page in document.pages)
            if total_links == 0:
                print("  ℹ No links to add to PDF")
                return
            
            print(f"  ℹ Adding {total_links} links to PDF...")
            
            # Open the generated PDF
            pdf_doc = fitz.open(pdf_path)
            total_pages = len(pdf_doc)
            links_added = 0
            links_skipped = 0
            
            # Add links to each page
            for page_model in document.pages:
                if page_model.number >= total_pages:
                    continue
                
                fitz_page = pdf_doc[page_model.number]
                
                for link in page_model.links:
                    try:
                        # Skip internal links that point to pages beyond what we have
                        if link.dest_type == 'internal' and link.dest_page >= total_pages:
                            links_skipped += 1
                            continue
                        
                        # Create link dictionary for PyMuPDF
                        link_dict = {
                            'kind': None,  # Will be set based on link type
                            'from': fitz.Rect(
                                link.bbox.x,
                                link.bbox.y,
                                link.bbox.x + link.bbox.width,
                                link.bbox.y + link.bbox.height
                            )
                        }
                        
                        if link.dest_type == 'internal':
                            # Internal link to another page
                            link_dict['kind'] = fitz.LINK_GOTO
                            link_dict['page'] = link.dest_page
                            
                            # Add destination coordinates if available
                            if link.dest_x is not None and link.dest_y is not None:
                                link_dict['to'] = fitz.Point(link.dest_x, link.dest_y)
                            else:
                                # Default to top-left of destination page
                                link_dict['to'] = fitz.Point(0, 0)
                        
                        elif link.dest_type in ['uri', 'external']:
                            # External URI link
                            if link.dest_uri:
                                link_dict['kind'] = fitz.LINK_URI
                                link_dict['uri'] = link.dest_uri
                        
                        # Insert the link into the page
                        if link_dict.get('kind') is not None:
                            fitz_page.insert_link(link_dict)
                            links_added += 1
                    
                    except Exception as e:
                        print(f"Warning: Failed to add link on page {page_model.number}: {e}")
                        links_skipped += 1
                        continue
            
            print(f"  ✓ Added {links_added} links ({links_skipped} skipped)")
            
            # Save to a temporary file first, then replace original
            import tempfile
            import os
            temp_fd, temp_path = tempfile.mkstemp(suffix='.pdf')
            os.close(temp_fd)
            
            try:
                pdf_doc.save(temp_path, encryption=fitz.PDF_ENCRYPT_NONE)
                pdf_doc.close()
                
                # Replace original file with temp file
                import shutil
                shutil.move(temp_path, pdf_path)
            except Exception as e:
                # Clean up temp file if something goes wrong
                if os.path.exists(temp_path):
                    os.remove(temp_path)
                raise e
        
        except Exception as e:
            print(f"Warning: Failed to add links to PDF: {e}")
            # Continue anyway - PDF is still usable without links
