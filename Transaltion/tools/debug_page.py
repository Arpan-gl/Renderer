"""
Quick debug helper - shortcut to debug a page without typing full command.

Usage:
    python tools/debug_page.py 6
    python tools/debug_page.py 6 custom_output.md
"""

import sys
import subprocess
from pathlib import Path

def main():
    if len(sys.argv) < 2:
        print("Usage: python tools/debug_page.py <page_number> [output_file]")
        print("Example: python tools/debug_page.py 6")
        print("Example: python tools/debug_page.py 6 debug_output.md")
        sys.exit(1)
    
    page_number = sys.argv[1]
    
    # Default input PDF
    input_pdf = "samples/input.pdf"
    
    # Build command
    cmd = [
        r".\venv\Scripts\python.exe",
        "src/debug_translation_input.py",
        input_pdf,
        page_number
    ]
    
    # Add custom output if specified
    if len(sys.argv) >= 3:
        cmd.extend(["--output", sys.argv[2]])
    
    # Run the debug tool
    print(f"Debugging page {page_number} from {input_pdf}...")
    result = subprocess.run(cmd)
    sys.exit(result.returncode)

if __name__ == "__main__":
    main()
