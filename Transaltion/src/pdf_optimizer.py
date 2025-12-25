"""
PDF Optimizer for reducing file size.

Handles compression, image optimization, and font subsetting to reduce
PDF file sizes while maintaining quality and functionality.
"""

from typing import Optional
import fitz  # PyMuPDF
from pathlib import Path


class PDFOptimizer:
    """
    Optimizes PDF files to reduce file size.
    
    Handles:
    - Stream compression
    - Image recompression
    - Font subsetting
    - Object deduplication
    - Metadata removal
    """
    
    def __init__(self):
        """Initialize PDFOptimizer."""
        pass
    
    def optimize(
        self,
        input_path: str,
        output_path: Optional[str] = None,
        compress_images: bool = True,
        image_quality: int = 85,
        deflate_streams: bool = True,
        garbage_collect: int = 4,
        use_ghostscript: bool = True,
    ) -> dict:
        """
        Optimize PDF file to reduce size.
        
        Args:
            input_path: Path to input PDF
            output_path: Path for optimized PDF (if None, overwrites input)
            compress_images: Whether to compress images
            image_quality: JPEG quality for image compression (1-100)
            deflate_streams: Whether to compress content streams
            garbage_collect: Garbage collection level (0-4, higher = more aggressive)
            use_ghostscript: Whether to use Ghostscript for advanced optimization
            
        Returns:
            Dictionary with optimization statistics
        """
        if output_path is None:
            output_path = input_path
        
        # Get original file size
        original_size = Path(input_path).stat().st_size
        
        # Open PDF
        doc = fitz.open(input_path)
        
        # Apply optimizations
        stats = {
            'original_size': original_size,
            'pages': len(doc),
            'compression_applied': deflate_streams,
            'images_compressed': 0,
            'garbage_level': garbage_collect,
            'ghostscript_used': False,
        }
        
        # Compress images if requested
        if compress_images:
            stats['images_compressed'] = self._compress_images(doc, image_quality)
        
        # Save with optimization flags
        save_options = self._get_save_options(deflate_streams, garbage_collect)
        
        # Save to temporary file first to avoid corruption
        import tempfile
        import os
        temp_fd, temp_path = tempfile.mkstemp(suffix='.pdf')
        os.close(temp_fd)
        
        try:
            doc.save(temp_path, **save_options)
            doc.close()
            
            # Run Ghostscript if requested and available
            if use_ghostscript:
                gs_temp_fd, gs_temp_path = tempfile.mkstemp(suffix='.pdf')
                os.close(gs_temp_fd)
                
                if self.run_ghostscript(temp_path, gs_temp_path):
                    # If Ghostscript succeeded, use its output
                    os.remove(temp_path)
                    temp_path = gs_temp_path
                    stats['ghostscript_used'] = True
                else:
                    # If Ghostscript failed, keep the PyMuPDF output
                    if os.path.exists(gs_temp_path):
                        os.remove(gs_temp_path)
            
            # Get optimized size
            optimized_size = Path(temp_path).stat().st_size
            stats['optimized_size'] = optimized_size
            stats['size_reduction'] = original_size - optimized_size
            stats['size_reduction_percent'] = (
                (original_size - optimized_size) / original_size * 100
                if original_size > 0 else 0
            )
            
            # Replace output file
            import shutil
            shutil.move(temp_path, output_path)
            
            return stats
            
        except Exception as e:
            # Clean up temp file if something goes wrong
            if os.path.exists(temp_path):
                os.remove(temp_path)
            raise e
    
    def _compress_images(self, doc: fitz.Document, quality: int) -> int:
        """
        Compress images in PDF document.
        
        Args:
            doc: PyMuPDF document
            quality: JPEG quality (1-100)
            
        Returns:
            Number of images compressed
        """
        compressed_count = 0
        
        for page_num in range(len(doc)):
            page = doc[page_num]
            image_list = page.get_images(full=True)
            
            for img_index, img_info in enumerate(image_list):
                try:
                    xref = img_info[0]
                    
                    # Get image data
                    base_image = doc.extract_image(xref)
                    if not base_image:
                        continue
                    
                    image_bytes = base_image["image"]
                    image_ext = base_image["ext"]
                    
                    # Only compress if image is large enough
                    if len(image_bytes) < 10000:  # Skip small images (< 10KB)
                        continue
                    
                    # Compress image
                    from PIL import Image
                    from io import BytesIO
                    
                    img = Image.open(BytesIO(image_bytes))
                    
                    # Convert RGBA to RGB if needed
                    if img.mode == 'RGBA':
                        # Create white background
                        background = Image.new('RGB', img.size, (255, 255, 255))
                        background.paste(img, mask=img.split()[3])  # Use alpha channel as mask
                        img = background
                    elif img.mode != 'RGB':
                        img = img.convert('RGB')
                    
                    # Compress to JPEG
                    output = BytesIO()
                    img.save(output, format='JPEG', quality=quality, optimize=True)
                    compressed_bytes = output.getvalue()
                    
                    # Only replace if compression actually reduced size
                    if len(compressed_bytes) < len(image_bytes):
                        # Replace image in PDF
                        page.replace_image(xref, stream=compressed_bytes)
                        compressed_count += 1
                    
                except Exception as e:
                    # Continue with other images if one fails
                    print(f"Warning: Failed to compress image {img_index} on page {page_num}: {e}")
                    continue
        
        return compressed_count
    
    def _get_save_options(self, deflate: bool, garbage_level: int) -> dict:
        """
        Get save options for PDF optimization.
        
        Args:
            deflate: Whether to deflate streams
            garbage_level: Garbage collection level (0-4)
            
        Returns:
            Dictionary of save options for PyMuPDF
        """
        options = {
            'garbage': garbage_level,  # 0-4, higher = more aggressive cleanup
            'clean': True,  # Clean and sanitize content streams
            'deflate': deflate,  # Compress uncompressed streams
            'deflate_images': deflate,  # Compress uncompressed images
            'deflate_fonts': deflate,  # Compress uncompressed fonts
            'linear': False,  # Don't linearize (optimize for web viewing)
            'pretty': False,  # Compact output
            'encryption': fitz.PDF_ENCRYPT_NONE,  # No encryption
        }
        
        return options
    
    def analyze_size(self, pdf_path: str) -> dict:
        """
        Analyze PDF file size breakdown.
        
        Args:
            pdf_path: Path to PDF file
            
        Returns:
            Dictionary with size analysis
        """
        doc = fitz.open(pdf_path)
        
        analysis = {
            'total_size': Path(pdf_path).stat().st_size,
            'pages': len(doc),
            'images': 0,
            'image_size': 0,
        }
        
        # Count images and estimate size
        for page_num in range(len(doc)):
            page = doc[page_num]
            image_list = page.get_images(full=True)
            
            for img_info in image_list:
                try:
                    xref = img_info[0]
                    base_image = doc.extract_image(xref)
                    if base_image:
                        analysis['images'] += 1
                        analysis['image_size'] += len(base_image["image"])
                except:
                    continue
        
        doc.close()
        
        # Calculate percentages
        if analysis['total_size'] > 0:
            analysis['image_percent'] = (
                analysis['image_size'] / analysis['total_size'] * 100
            )
        else:
            analysis['image_percent'] = 0
        
        return analysis
    
    def run_ghostscript(self, input_path: str, output_path: str) -> bool:
        """
        Run Ghostscript to clean and optimize the PDF.
        
        Args:
            input_path: Path to input PDF
            output_path: Path to output PDF
            
        Returns:
            True if successful, False otherwise
        """
        import subprocess
        import shutil
        import os
        
        # Check if gs is available
        gs_command = "gs"
        if shutil.which("gswin64c"):
            gs_command = "gswin64c"
        elif shutil.which("gswin32c"):
            gs_command = "gswin32c"
        elif not shutil.which("gs"):
            # On Windows, it might be in a standard path but not in PATH
            common_paths = [
                r"C:\Program Files\gs\gs10.06.0\bin\gswin64c.exe",
                r"C:\Program Files\gs\gs10.02.1\bin\gswin64c.exe",
                r"C:\Program Files\gs\gs10.02.0\bin\gswin64c.exe",
                r"C:\Program Files\gs\gs10.01.2\bin\gswin64c.exe",
                # Add more versions if needed or generic search
            ]
            found = False
            for path in common_paths:
                if os.path.exists(path):
                    gs_command = path
                    found = True
                    break
            
            if not found:
                print("Warning: Ghostscript not found. Skipping Ghostscript optimization.")
                return False
            
        try:
            cmd = [
                gs_command,
                "-dNOPAUSE",
                "-dBATCH",
                "-sDEVICE=pdfwrite",
                "-dCompatibilityLevel=1.7",
                "-dSubsetFonts=true",
                "-dEmbedAllFonts=true",
                f"-sOutputFile={output_path}",
                input_path
            ]
            
            # Run Ghostscript
            subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            return True
        except subprocess.CalledProcessError as e:
            print(f"Warning: Ghostscript optimization failed: {e}")
            return False
        except Exception as e:
            print(f"Warning: Ghostscript optimization failed: {e}")
            return False


def optimize_pdf(
    input_path: str,
    output_path: Optional[str] = None,
    compress_images: bool = True,
    image_quality: int = 85,
    verbose: bool = True,
) -> dict:
    """
    Convenience function to optimize a PDF file.
    
    Args:
        input_path: Path to input PDF
        output_path: Path for optimized PDF (if None, overwrites input)
        compress_images: Whether to compress images
        image_quality: JPEG quality for image compression (1-100)
        verbose: Whether to print statistics
        
    Returns:
        Dictionary with optimization statistics
    """
    optimizer = PDFOptimizer()
    
    if verbose:
        print(f"Optimizing PDF: {input_path}")
    
    stats = optimizer.optimize(
        input_path,
        output_path,
        compress_images=compress_images,
        image_quality=image_quality,
        deflate_streams=True,
        garbage_collect=4,
        use_ghostscript=True,
    )
    
    if verbose:
        original_mb = stats['original_size'] / (1024 * 1024)
        optimized_mb = stats['optimized_size'] / (1024 * 1024)
        reduction_mb = stats['size_reduction'] / (1024 * 1024)
        
        print(f"  Original size: {original_mb:.2f} MB")
        print(f"  Optimized size: {optimized_mb:.2f} MB")
        print(f"  Size reduction: {reduction_mb:.2f} MB ({stats['size_reduction_percent']:.1f}%)")
        
        if stats['images_compressed'] > 0:
            print(f"  Images compressed: {stats['images_compressed']}")
    
    return stats
