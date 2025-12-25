"""
Data models for PDF structure representation.

This module defines the core data structures used to represent PDF documents,
including text elements, tables, images, and their formatting properties.
"""

from dataclasses import dataclass, field
from typing import List, Dict, Any, Union, Tuple, Optional

# Public exports for convenience
__all__ = [
    'DropCapLayout', 'BoundingBox', 'FontStyle', 'TextAlignment', 'TextElement',
    'BorderStyle', 'CellBorder', 'TableCell', 'TableElement', 'ImageElement',
    'Link', 'Column', 'Margins', 'Page', 'FontInfo', 'Document'
]


@dataclass
class DropCapLayout:
    """Represents indentation rules for text wrapping around a drop cap."""
    line_count: int
    indent: float

    def __post_init__(self):
        if self.line_count <= 0:
            raise ValueError(f"Drop cap line_count must be positive, got {self.line_count}")
        if self.indent < 0:
            raise ValueError(f"Drop cap indent must be non-negative, got {self.indent}")


@dataclass
class BoundingBox:
    """Represents the position and dimensions of an element on a page."""
    x: float
    y: float
    width: float
    height: float
    
    def __post_init__(self):
        """Validate bounding box dimensions."""
        if self.width < 0:
            raise ValueError(f"Width must be non-negative, got {self.width}")
        if self.height < 0:
            raise ValueError(f"Height must be non-negative, got {self.height}")


@dataclass
class FontStyle:
    """Represents font styling properties."""
    family: str
    size: float
    bold: bool = False
    italic: bool = False
    underline: bool = False
    color: Tuple[int, int, int] = (0, 0, 0)
    
    def __post_init__(self):
        """Validate font properties."""
        if self.size <= 0:
            raise ValueError(f"Font size must be positive, got {self.size}")
        if not self.family:
            raise ValueError("Font family cannot be empty")
        if len(self.color) != 3:
            raise ValueError(f"Color must be RGB tuple with 3 values, got {len(self.color)}")
        for component in self.color:
            if not 0 <= component <= 255:
                raise ValueError(f"Color components must be 0-255, got {component}")


@dataclass
class TextAlignment:
    """Represents text alignment and spacing properties."""
    horizontal: str = 'left'  # 'left', 'right', 'center', 'justify'
    vertical: str = 'top'  # 'top', 'middle', 'bottom'
    line_spacing: float = 1.0
    paragraph_spacing: float = 0.0
    
    def __post_init__(self):
        """Validate alignment properties."""
        valid_horizontal = {'left', 'right', 'center', 'justify'}
        if self.horizontal not in valid_horizontal:
            raise ValueError(f"Horizontal alignment must be one of {valid_horizontal}, got {self.horizontal}")
        
        valid_vertical = {'top', 'middle', 'bottom'}
        if self.vertical not in valid_vertical:
            raise ValueError(f"Vertical alignment must be one of {valid_vertical}, got {self.vertical}")
        
        if self.line_spacing <= 0:
            raise ValueError(f"Line spacing must be positive, got {self.line_spacing}")
        if self.paragraph_spacing < 0:
            raise ValueError(f"Paragraph spacing must be non-negative, got {self.paragraph_spacing}")


@dataclass
class TextElement:
    """Represents a text element with formatting and position."""
    text: str
    bbox: BoundingBox
    font: FontStyle
    alignment: TextAlignment
    element_type: str  # 'heading', 'paragraph', 'list_item', 'drop_cap', 'toc_entry', 'author_attribution', 'table_cell', 'header', 'footer'
    drop_cap_layout: Optional[DropCapLayout] = None
    
    def __post_init__(self):
        """Validate text element properties."""
        valid_types = {'heading', 'paragraph', 'list_item', 'drop_cap', 'toc_entry', 'author_attribution', 'table_cell', 'header', 'footer'}
        if self.element_type not in valid_types:
            raise ValueError(f"Element type must be one of {valid_types}, got {self.element_type}")


@dataclass
class BorderStyle:
    """Represents border styling for table cells."""
    top: bool = True
    bottom: bool = True
    left: bool = True
    right: bool = True
    width: float = 1.0
    color: Tuple[int, int, int] = (0, 0, 0)
    
    def __post_init__(self):
        """Validate border properties."""
        if self.width < 0:
            raise ValueError(f"Border width must be non-negative, got {self.width}")
        if len(self.color) != 3:
            raise ValueError(f"Color must be RGB tuple with 3 values, got {len(self.color)}")
        for component in self.color:
            if not 0 <= component <= 255:
                raise ValueError(f"Color components must be 0-255, got {component}")


@dataclass
class CellBorder:
    """Represents border style for individual table cells."""
    top: float = 0.0  # Border width (0 = no border)
    bottom: float = 0.0
    left: float = 0.0
    right: float = 0.0
    color: Tuple[int, int, int] = (0, 0, 0)


@dataclass
class TableCell:
    """Represents a single table cell with content and styling."""
    content: Optional['TextElement']
    row_span: int = 1
    col_span: int = 1
    border: Optional[CellBorder] = None
    background_color: Optional[Tuple[int, int, int]] = None
    
    def __post_init__(self):
        if self.row_span < 1:
            raise ValueError(f"row_span must be >= 1, got {self.row_span}")
        if self.col_span < 1:
            raise ValueError(f"col_span must be >= 1, got {self.col_span}")


@dataclass
class TableElement:
    """Represents a table with cells and formatting."""
    rows: int
    cols: int
    cells: List[List[Optional['TextElement']]]
    bbox: BoundingBox
    borders: BorderStyle = field(default_factory=BorderStyle)
    header_rows: int = 0  # Number of header rows (repeated on page breaks)
    cell_widths: Optional[List[float]] = None  # Column widths
    cell_heights: Optional[List[float]] = None  # Row heights
    cell_borders: Optional[List[List[Optional[CellBorder]]]] = None  # Per-cell borders
    
    def __post_init__(self):
        """Validate table structure."""
        if self.rows <= 0:
            raise ValueError(f"Rows must be positive, got {self.rows}")
        if self.cols <= 0:
            raise ValueError(f"Columns must be positive, got {self.cols}")
        if len(self.cells) != self.rows:
            raise ValueError(f"Expected {self.rows} rows, got {len(self.cells)}")
        for i, row in enumerate(self.cells):
            if len(row) != self.cols:
                raise ValueError(f"Row {i} has {len(row)} cells, expected {self.cols}")


@dataclass
class ImageElement:
    """Represents an image with position and metadata."""
    image_data: bytes
    bbox: BoundingBox
    format: str  # 'png', 'jpg', 'jpeg', etc.
    
    def __post_init__(self):
        """Validate image properties."""
        if not self.image_data:
            raise ValueError("Image data cannot be empty")
        valid_formats = {'png', 'jpg', 'jpeg', 'gif', 'bmp', 'tiff'}
        if self.format.lower() not in valid_formats:
            raise ValueError(f"Image format must be one of {valid_formats}, got {self.format}")


@dataclass
class Link:
    """Represents a hyperlink or internal link annotation."""
    bbox: BoundingBox
    dest_type: str  # 'internal', 'external', 'uri'
    dest_page: Optional[int] = None  # For internal links (0-based page number)
    dest_uri: Optional[str] = None  # For external links (URL)
    dest_zoom: Optional[float] = None  # Zoom level for internal links
    dest_x: Optional[float] = None  # X coordinate for internal link destination
    dest_y: Optional[float] = None  # Y coordinate for internal link destination
    
    def __post_init__(self):
        """Validate link properties."""
        valid_types = {'internal', 'external', 'uri'}
        if self.dest_type not in valid_types:
            raise ValueError(f"Link type must be one of {valid_types}, got {self.dest_type}")
        if self.dest_type == 'internal' and self.dest_page is None:
            raise ValueError("Internal links must have dest_page specified")
        if self.dest_type in ['external', 'uri'] and not self.dest_uri:
            raise ValueError("External/URI links must have dest_uri specified")


@dataclass
class Column:
    """Represents a column in a multi-column layout."""
    x: float
    width: float
    elements: List[Union[TextElement, TableElement, ImageElement]] = field(default_factory=list)
    bbox: Optional[BoundingBox] = None
    
    def __post_init__(self):
        """Validate column properties."""
        if self.width <= 0:
            raise ValueError(f"Column width must be positive, got {self.width}")
        if self.bbox is None:
            self.bbox = BoundingBox(x=self.x, y=0.0, width=self.width, height=0.0)


@dataclass
class Margins:
    """Represents page margins."""
    top: float = 0.0
    bottom: float = 0.0
    left: float = 0.0
    right: float = 0.0
    
    def __post_init__(self):
        """Validate margins."""
        if self.top < 0 or self.bottom < 0 or self.left < 0 or self.right < 0:
            raise ValueError("Margins must be non-negative")


@dataclass
class Page:
    """Represents a single page in the document."""
    number: int
    width: float
    height: float
    elements: List[Union[TextElement, TableElement, ImageElement]] = field(default_factory=list)
    columns: List[Column] = field(default_factory=list)
    margins: Optional[Margins] = None
    links: List[Link] = field(default_factory=list)  # PDF links/annotations on this page
    headers: List[TextElement] = field(default_factory=list)  # Header elements at top of page
    footers: List[TextElement] = field(default_factory=list)  # Footer elements at bottom of page
    
    def __post_init__(self):
        """Validate page properties."""
        if self.number < 0:
            raise ValueError(f"Page number must be non-negative, got {self.number}")
        if self.width <= 0:
            raise ValueError(f"Page width must be positive, got {self.width}")
        if self.height <= 0:
            raise ValueError(f"Page height must be positive, got {self.height}")


@dataclass
class FontInfo:
    """Represents font metadata extracted from PDF."""
    name: str
    family: str
    is_embedded: bool = False
    is_subset: bool = False
    encoding: str = 'utf-8'
    
    def __post_init__(self):
        """Validate font info."""
        if not self.name:
            raise ValueError("Font name cannot be empty")
        if not self.family:
            raise ValueError("Font family cannot be empty")


@dataclass
class Document:
    """Represents the complete PDF document structure."""
    pages: List[Page] = field(default_factory=list)
    fonts: Dict[str, FontInfo] = field(default_factory=dict)
    metadata: Dict[str, Any] = field(default_factory=dict)
    
    def __post_init__(self):
        """Validate document structure."""
        # Ensure page numbers are sequential
        for i, page in enumerate(self.pages):
            if page.number != i:
                raise ValueError(f"Page numbers must be sequential, expected {i} at index {i}, got {page.number}")
