"""
Debug tool to capture and save the exact input that the translation engine processes.

This tool extracts and saves what the translation engine "sees" for a specific page,
including all text elements, context, and formatting information.
"""

import argparse
from pathlib import Path
from typing import Optional
import sys
import os

# Add parent directory to path for imports
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from src.pdf_parser import PDFParser
from src.structure_extractor import StructureExtractor
from src.models import Document, Page, TextElement, TableElement, ImageElement, BoundingBox
from src.context_manager import ContextManager
from copy import deepcopy


def format_bbox(bbox) -> str:
    """Format bounding box for display."""
    return f"x={bbox.x:.2f}, y={bbox.y:.2f}, w={bbox.width:.2f}, h={bbox.height:.2f}"


def format_font(font) -> str:
    """Format font information for display."""
    style = []
    if font.bold:
        style.append("bold")
    if font.italic:
        style.append("italic")
    style_str = f" ({', '.join(style)})" if style else ""
    return f"{font.family}, {font.size:.1f}pt{style_str}"


def format_alignment(alignment) -> str:
    """Format alignment information for display."""
    return f"h={alignment.horizontal}, v={alignment.vertical}, spacing={alignment.line_spacing:.2f}"


def split_multiline_elements(page: Page) -> None:
    """
    Apply the same splitting logic as the translation engine.
    This ensures debug output shows what translation engine actually processes.
    """
    new_elements = []
    
    for element in page.elements:
        if not isinstance(element, TextElement):
            new_elements.append(element)
            continue
        
        text = element.text or ""
        if '\n' not in text:
            new_elements.append(element)
            continue
        
        should_split = False
        
        toc_like_block = element.element_type == 'toc_entry'

        # Split centered/right-aligned text
        if element.alignment.horizontal in {'center', 'right'}:
            should_split = True
        
        # Split short multi-line elements (signature blocks, etc.)
        lines = text.split('\n')
        lines = [line.strip() for line in lines if line.strip()]
        
        if len(lines) >= 2:
            all_short = all(len(line) < 60 for line in lines)
            has_very_short = any(len(line) < 25 for line in lines)
            
            if all_short and has_very_short:
                should_split = True

        if toc_like_block and len(lines) >= 2:
            should_split = True
        
        if not should_split or len(lines) <= 1:
            new_elements.append(element)
            continue
        
        # Calculate height per line
        line_height = element.font.size * element.alignment.line_spacing
        if line_height <= 0:
            line_height = element.font.size * 1.2
        
        total_height = element.bbox.height
        height_per_line = total_height / len(lines) if len(lines) > 0 else element.font.size
        
        # Create separate elements for each line
        for i, line in enumerate(lines):
            y_offset = i * height_per_line
            
            new_elem = TextElement(
                text=line,
                bbox=BoundingBox(
                    x=element.bbox.x,
                    y=element.bbox.y + y_offset,
                    width=element.bbox.width,
                    height=height_per_line
                ),
                font=deepcopy(element.font),
                alignment=deepcopy(element.alignment),
                element_type=element.element_type
            )
            new_elements.append(new_elem)
    
    page.elements = new_elements


def extract_page_input(page: Page, page_number: int, use_context_manager: bool = True) -> str:
    """
    Extract all information that the translation engine sees for a specific page.
    
    Args:
        page: Page object to extract information from
        page_number: Page number for display
        use_context_manager: Whether to use intelligent context management
        
    Returns:
        Markdown-formatted string with all page information
    """
    output = []
    
    # Header
    output.append(f"# Translation Input Debug - Page {page_number}\n")
    output.append(f"**Page Size:** {page.width:.2f} × {page.height:.2f} points\n")
    output.append(f"**Total Elements:** {len(page.elements)}\n")
    output.append(f"**Columns:** {len(page.columns)}\n")
    output.append("\n---\n")
    
    # Page-level context
    output.append("## Page-Level Context\n")
    output.append("This is the full context extracted from all elements on the page:\n")
    output.append("```\n")
    context_parts = []
    for elem in page.elements:
        if isinstance(elem, TextElement) and elem.text:
            prefix = f"[{elem.element_type}]" if elem.element_type else ""
            context_parts.append(f"{prefix} {elem.text.strip()}")
        elif isinstance(elem, TableElement):
            cell_texts = []
            for row in elem.cells:
                for cell in row:
                    if cell and hasattr(cell, 'text') and cell.text:
                        cell_texts.append(cell.text.strip())
            table_text = " | ".join(cell_texts)
            context_parts.append(f"[table] {table_text[:200]}...")
    
    full_context = "\n".join(context_parts)
    if len(full_context) > 2000:
        full_context = full_context[:2000] + "..."
    output.append(full_context)
    output.append("\n```\n\n")
    
    # Intelligent Context Analysis
    if use_context_manager:
        output.append("## Intelligent Context Segments\n")
        output.append("The context manager groups elements into optimized segments:\n\n")
        
        context_manager = ContextManager()
        segments = context_manager.analyze_page(page)
        
        for i, segment in enumerate(segments, 1):
            output.append(f"### Segment {i}\n")
            output.append(f"- **Context Level:** {segment.context_level.value}\n")
            output.append(f"- **Elements:** {len(segment.element_indices)} elements (indices: {segment.element_indices})\n")
            output.append(f"- **Context Text:** {segment.context_text[:200]}{'...' if len(segment.context_text) > 200 else ''}\n\n")
    
    output.append("---\n\n")
    
    # Individual elements
    output.append("## Individual Elements\n")
    output.append("Each element is processed in order by the translation engine:\n\n")
    
    for i, element in enumerate(page.elements):
        output.append(f"### Element {i}\n")
        
        if isinstance(element, TextElement):
            output.append(f"**Type:** TextElement ({element.element_type})\n")
            output.append(f"**Position:** {format_bbox(element.bbox)}\n")
            output.append(f"**Font:** {format_font(element.font)}\n")
            output.append(f"**Alignment:** {format_alignment(element.alignment)}\n")
            
            if element.drop_cap_layout:
                output.append(f"**Drop Cap Layout:** {element.drop_cap_layout.line_count} lines, indent={element.drop_cap_layout.indent:.2f}\n")
            
            output.append("\n**Text Content:**\n")
            output.append("```\n")
            output.append(element.text or "(empty)")
            output.append("\n```\n")
            
            # Adjacent context (what gets passed to translation)
            output.append("\n**Adjacent Context (for translation):**\n")
            output.append("```\n")
            adjacent_context = []
            if i > 0:
                prev = page.elements[i-1]
                if isinstance(prev, TextElement) and prev.text:
                    adjacent_context.append(f"[Previous] {prev.text.strip()[:200]}")
            if i < len(page.elements) - 1:
                next_elem = page.elements[i+1]
                if isinstance(next_elem, TextElement) and next_elem.text:
                    adjacent_context.append(f"[Next] {next_elem.text.strip()[:200]}")
            
            output.append(" | ".join(adjacent_context) if adjacent_context else "(no adjacent context)")
            output.append("\n```\n\n")
            
        elif isinstance(element, TableElement):
            output.append(f"**Type:** TableElement\n")
            output.append(f"**Position:** {format_bbox(element.bbox)}\n")
            output.append(f"**Rows × Columns:** {len(element.cells)} × {len(element.cells[0]) if element.cells else 0}\n")
            
            output.append("\n**Table Content:**\n")
            output.append("| Row | Col | Text |\n")
            output.append("|-----|-----|------|\n")
            
            for row_idx, row in enumerate(element.cells):
                for col_idx, cell in enumerate(row):
                    if cell and hasattr(cell, 'text'):
                        text_preview = cell.text[:50] + "..." if len(cell.text) > 50 else cell.text
                        output.append(f"| {row_idx} | {col_idx} | {text_preview} |\n")
            
            output.append("\n")
            
        elif isinstance(element, ImageElement):
            output.append(f"**Type:** ImageElement\n")
            output.append(f"**Position:** {format_bbox(element.bbox)}\n")
            output.append(f"**Image Data:** {len(element.image_data)} bytes\n\n")
        
        output.append("---\n\n")
    
    # Column information
    if page.columns:
        output.append("## Column Layout\n")
        output.append(f"Page has {len(page.columns)} columns:\n\n")
        
        for i, column in enumerate(page.columns):
            output.append(f"### Column {i}\n")
            if getattr(column, 'bbox', None):
                output.append(f"**Position:** {format_bbox(column.bbox)}\n")
            else:
                output.append(
                    f"**Position:** x={getattr(column, 'x', 0):.2f}, "
                    f"width={getattr(column, 'width', 0):.2f}\n"
                )
            output.append(f"**Elements:** {len(column.elements)}\n\n")
    
    return "".join(output)


def main():
    """Main entry point for the debug tool."""
    parser = argparse.ArgumentParser(
        description="Debug tool to see what the translation engine receives for a specific page"
    )
    parser.add_argument("input_pdf", type=str, help="Path to input PDF file")
    parser.add_argument("page_number", type=int, help="Page number to debug (1-indexed)")
    parser.add_argument(
        "--output", 
        type=str, 
        default=None,
        help="Output markdown file (default: debug_page_N.md)"
    )
    parser.add_argument(
        "--no-context-manager",
        action="store_true",
        help="Disable intelligent context management analysis"
    )
    
    args = parser.parse_args()
    
    # Validate inputs
    input_path = Path(args.input_pdf)
    if not input_path.exists():
        print(f"Error: Input file not found: {input_path}")
        sys.exit(1)
    
    if args.page_number < 1:
        print(f"Error: Page number must be >= 1")
        sys.exit(1)
    
    # Parse PDF
    print(f"Parsing PDF: {input_path}")
    parser_obj = PDFParser()
    document = parser_obj.parse(str(input_path))
    
    # Extract structure (classify elements)
    print(f"Extracting structure...")
    extractor = StructureExtractor()
    document = extractor.extract_structure(document)
    
    # Validate page number
    if args.page_number > len(document.pages):
        print(f"Error: Page {args.page_number} not found. PDF has {len(document.pages)} pages.")
        sys.exit(1)
    
    # Get page (convert to 0-indexed)
    page = document.pages[args.page_number - 1]
    
    # Apply translation engine pre-processing (split multiline elements)
    print(f"Applying translation engine pre-processing...")
    split_multiline_elements(page)
    
    # Extract information
    print(f"Extracting translation input for page {args.page_number}...")
    use_context = not args.no_context_manager
    output_content = extract_page_input(page, args.page_number, use_context)
    
    # Determine output path
    if args.output:
        output_path = Path(args.output)
    else:
        output_path = Path(f"debug_page_{args.page_number}.md")
    
    # Save to file
    output_path.write_text(output_content, encoding='utf-8')
    print(f"\n✓ Debug output saved to: {output_path}")
    print(f"  - Page: {args.page_number}")
    print(f"  - Elements: {len(page.elements)}")
    print(f"  - File size: {output_path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
