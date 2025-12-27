"""
Local LaTeX Compilation Service
Compiles LaTeX documents with embedded image support.
Supports ALL Unicode characters including Rupee (₹), all languages, and special symbols.
"""

import os
import base64
import subprocess
import tempfile
import shutil
import uuid
import logging
import re
from io import BytesIO
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})  # Allow all origins for development

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Configuration
PORT = int(os.environ.get('PORT', 8080))
MAX_FILE_SIZE = int(os.environ.get('MAX_FILE_SIZE', 50 * 1024 * 1024))  # 50MB
COMPILE_TIMEOUT = int(os.environ.get('COMPILE_TIMEOUT', 180))  # 3 minutes for complex documents

# Supported compilers
COMPILERS = {
    'pdflatex': 'pdflatex',
    'xelatex': 'xelatex',
    'lualatex': 'lualatex',
}

# Unicode ranges that require XeLaTeX
UNICODE_RANGES = [
    (0x0900, 0x097F, 'Devanagari'),      # Hindi, Sanskrit, etc.
    (0x0980, 0x09FF, 'Bengali'),
    (0x0A00, 0x0A7F, 'Gurmukhi'),        # Punjabi
    (0x0A80, 0x0AFF, 'Gujarati'),
    (0x0B00, 0x0B7F, 'Oriya'),
    (0x0B80, 0x0BFF, 'Tamil'),
    (0x0C00, 0x0C7F, 'Telugu'),
    (0x0C80, 0x0CFF, 'Kannada'),
    (0x0D00, 0x0D7F, 'Malayalam'),
    (0x0D80, 0x0DFF, 'Sinhala'),
    (0x0E00, 0x0E7F, 'Thai'),
    (0x0E80, 0x0EFF, 'Lao'),
    (0x0F00, 0x0FFF, 'Tibetan'),
    (0x1000, 0x109F, 'Myanmar'),
    (0x1100, 0x11FF, 'Hangul Jamo'),     # Korean
    (0x2000, 0x206F, 'General Punctuation'),  # Includes special symbols
    (0x20A0, 0x20CF, 'Currency Symbols'),     # Rupee ₹ is here (U+20B9)
    (0x2100, 0x214F, 'Letterlike Symbols'),
    (0x2200, 0x22FF, 'Mathematical Operators'),
    (0x2300, 0x23FF, 'Miscellaneous Technical'),
    (0x2460, 0x24FF, 'Enclosed Alphanumerics'),
    (0x2500, 0x257F, 'Box Drawing'),
    (0x2580, 0x259F, 'Block Elements'),
    (0x25A0, 0x25FF, 'Geometric Shapes'),
    (0x2600, 0x26FF, 'Miscellaneous Symbols'),
    (0x2700, 0x27BF, 'Dingbats'),
    (0x2E80, 0x2EFF, 'CJK Radicals'),
    (0x3000, 0x303F, 'CJK Punctuation'),
    (0x3040, 0x309F, 'Hiragana'),        # Japanese
    (0x30A0, 0x30FF, 'Katakana'),
    (0x3100, 0x312F, 'Bopomofo'),
    (0x3130, 0x318F, 'Hangul Compatibility'),
    (0x4E00, 0x9FFF, 'CJK Unified Ideographs'),  # Chinese
    (0xAC00, 0xD7AF, 'Hangul Syllables'),        # Korean
    (0xFB50, 0xFDFF, 'Arabic Presentation A'),
    (0xFE70, 0xFEFF, 'Arabic Presentation B'),
    (0x0600, 0x06FF, 'Arabic'),
    (0x0590, 0x05FF, 'Hebrew'),
    (0x10900, 0x1091F, 'Phoenician'),
    (0x1F300, 0x1F5FF, 'Misc Symbols/Pictographs'),
    (0x1F600, 0x1F64F, 'Emoticons'),
    (0x1F680, 0x1F6FF, 'Transport/Map'),
    (0x1F900, 0x1F9FF, 'Supplemental Symbols'),
]

def contains_special_unicode(text: str) -> tuple[bool, list]:
    """Check if text contains Unicode characters that require XeLaTeX."""
    detected_scripts = []
    for char in text:
        code_point = ord(char)
        for start, end, script_name in UNICODE_RANGES:
            if start <= code_point <= end:
                if script_name not in detected_scripts:
                    detected_scripts.append(script_name)
                    logger.info(f"Detected {script_name} character: U+{code_point:04X} ({char})")
                break
    return len(detected_scripts) > 0, detected_scripts


def get_universal_preamble(detected_scripts: list) -> str:
    """Generate a universal preamble that supports all Unicode characters."""
    preamble = r"""% Universal Unicode Support Preamble
\usepackage{fontspec}
\usepackage{xunicode}
\usepackage{xltxtra}

% Set main font to one with excellent Unicode coverage
% Use system fonts without explicit paths (XeLaTeX will find them)
\setmainfont{FreeSerif}
\setsansfont{FreeSans}
\setmonofont{FreeMono}

"""
    
    # Add language-specific font fallbacks
    if any(s in detected_scripts for s in ['Devanagari', 'Hindi']):
        preamble += r"""% Devanagari (Hindi, Sanskrit, etc.) support
\newfontfamily\devanagarifont{Noto Sans Devanagari}[Script=Devanagari]
\usepackage{ucharclasses}
\setTransitionsForDevanagari{\devanagarifont}{\normalfont}
"""
    
    if any(s in detected_scripts for s in ['CJK Unified Ideographs', 'Hiragana', 'Katakana', 'Chinese', 'Japanese']):
        preamble += r"""% CJK (Chinese, Japanese) support
\usepackage{xeCJK}
\setCJKmainfont{Noto Sans CJK SC}
\setCJKsansfont{Noto Sans CJK SC}
"""
    
    if 'Hangul Syllables' in detected_scripts or 'Korean' in detected_scripts:
        preamble += r"""% Korean support
\usepackage{xeCJK}
\setCJKmainfont{Noto Sans CJK KR}
"""
    
    if 'Arabic' in detected_scripts:
        preamble += r"""% Arabic support
\newfontfamily\arabicfont{Noto Sans Arabic}[Script=Arabic]
\usepackage{ucharclasses}
\setTransitionsForArabic{\arabicfont}{\normalfont}
"""
    
    if 'Hebrew' in detected_scripts:
        preamble += r"""% Hebrew support
\newfontfamily\hebrewfont{FreeSerif}[Script=Hebrew]
"""
    
    if 'Thai' in detected_scripts:
        preamble += r"""% Thai support
\newfontfamily\thaifont{Noto Sans Thai}[Script=Thai]
\usepackage{ucharclasses}
\setTransitionsForThai{\thaifont}{\normalfont}
"""
    
    if 'Currency Symbols' in detected_scripts:
        preamble += r"""% Currency symbols (₹, €, £, ¥, etc.) - FreeSerif supports these
"""
    
    return preamble


def strip_tikz_completely(latex_content: str) -> tuple[str, bool]:
    """
    Remove all TikZ content from the document as a fallback when TikZ fails to compile.
    Returns the cleaned content and a boolean indicating if TikZ was stripped.
    """
    original = latex_content
    cleaned = latex_content
    
    # Remove tikzpicture environments and their content
    cleaned = re.sub(r'\\begin\{tikzpicture\}.*?\\end\{tikzpicture\}', 
                     r'% [TikZ diagram removed due to compilation error]', 
                     cleaned, flags=re.DOTALL)
    
    # Remove inline \tikz commands
    cleaned = re.sub(r'\\tikz\s*\[[^\]]*\]\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', 
                     '% [TikZ removed]', cleaned)
    cleaned = re.sub(r'\\tikz\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', 
                     '% [TikZ removed]', cleaned)
    
    # Remove usetikzlibrary
    cleaned = re.sub(r'\\usetikzlibrary\{[^}]*\}\n?', '', cleaned)
    
    # Remove usepackage{tikz} lines
    cleaned = re.sub(r'\\usepackage(\[[^\]]*\])?\{tikz\}\n?', '', cleaned)
    cleaned = re.sub(r'\\usepackage(\[[^\]]*\])?\{pgfplots\}\n?', '', cleaned)
    
    # Remove tikzset
    cleaned = re.sub(r'\\tikzset\{[^}]*\}\n?', '', cleaned)
    
    was_stripped = cleaned != original
    if was_stripped:
        logger.info("Stripped TikZ content from document due to compilation errors")
    
    return cleaned, was_stripped


def fix_common_latex_issues(latex_content: str) -> str:
    """
    Auto-fix common LaTeX issues that cause compilation failures.
    This includes missing packages, TikZ libraries, and sanitizing problematic code.
    """
    fixed_content = latex_content
    
    # Check if TikZ is used
    uses_tikz = '\\begin{tikzpicture}' in fixed_content or '\\tikz' in fixed_content
    
    if uses_tikz:
        # AGGRESSIVE FIX: Remove problematic TikZ constructs that AI often generates incorrectly
        # These are common AI mistakes in TikZ code
        
        # Remove malformed node positioning like "right)" or "left)" without proper syntax
        fixed_content = re.sub(r'\(right\)', '(0,0)', fixed_content)
        fixed_content = re.sub(r'\(left\)', '(0,0)', fixed_content)
        fixed_content = re.sub(r'\(above\)', '(0,0)', fixed_content)
        fixed_content = re.sub(r'\(below\)', '(0,0)', fixed_content)
        
        # Fix common malformed TikZ coordinate expressions
        # Replace ($ ... right ... $) with simple coordinates when malformed
        fixed_content = re.sub(r'\(\$[^$]*\b(right|left|above|below)\b[^$]*\$\)', '(0,0)', fixed_content)
        
        # Remove shadow options if they're causing issues (they often are)
        fixed_content = re.sub(r',?\s*shadow[^,\]]*', '', fixed_content)
        fixed_content = re.sub(r',?\s*drop shadow[^,\]]*', '', fixed_content)
        fixed_content = re.sub(r',?\s*circular shadow[^,\]]*', '', fixed_content)
        
        # Fix common "Unknown function" errors by removing problematic calc expressions
        # Replace complex calc expressions with simple ones
        fixed_content = re.sub(r'\(\$\s*\([^)]+\)\s*!\s*[0-9.]+\s*!\s*\([^)]+\)\s*\$\)', '(0,0)', fixed_content)
        
        # Ensure tikz package is loaded
        if '\\usepackage{tikz}' not in fixed_content:
            documentclass_match = re.search(r'(\\documentclass(\[[^\]]*\])?\{[^}]+\})', fixed_content)
            if documentclass_match:
                insert_pos = documentclass_match.end()
                fixed_content = (
                    fixed_content[:insert_pos] +
                    "\n\\usepackage{tikz}" +
                    fixed_content[insert_pos:]
                )
                logger.info("Added missing \\usepackage{tikz}")
        
        # Always add comprehensive TikZ libraries to prevent missing library errors
        comprehensive_libs = "shadows, shapes.geometric, shapes.misc, arrows, arrows.meta, positioning, calc, fit, backgrounds, decorations.pathreplacing, decorations.markings"
        
        if '\\usetikzlibrary' in fixed_content:
            # Replace existing usetikzlibrary with comprehensive one
            fixed_content = re.sub(
                r'\\usetikzlibrary\{[^}]+\}',
                f'\\\\usetikzlibrary{{{comprehensive_libs}}}',
                fixed_content
            )
            logger.info("Replaced usetikzlibrary with comprehensive libraries")
        else:
            tikz_pkg_match = re.search(r'(\\usepackage\{tikz\})', fixed_content)
            if tikz_pkg_match:
                insert_pos = tikz_pkg_match.end()
                fixed_content = (
                    fixed_content[:insert_pos] +
                    f"\n\\usetikzlibrary{{{comprehensive_libs}}}" +
                    fixed_content[insert_pos:]
                )
                logger.info("Added comprehensive TikZ libraries")
    
    # Fix textpos package if textblock is used
    if '\\begin{textblock' in fixed_content:
        if '\\usepackage[absolute,overlay]{textpos}' not in fixed_content and \
           '\\usepackage{textpos}' not in fixed_content:
            documentclass_match = re.search(r'(\\documentclass(\[[^\]]*\])?\{[^}]+\})', fixed_content)
            if documentclass_match:
                insert_pos = documentclass_match.end()
                fixed_content = (
                    fixed_content[:insert_pos] +
                    "\n\\usepackage[absolute,overlay]{textpos}" +
                    fixed_content[insert_pos:]
                )
                logger.info("Added missing textpos package")
    
    # Fix graphicx package if includegraphics is used
    if '\\includegraphics' in fixed_content and '\\usepackage{graphicx}' not in fixed_content:
        documentclass_match = re.search(r'(\\documentclass(\[[^\]]*\])?\{[^}]+\})', fixed_content)
        if documentclass_match:
            insert_pos = documentclass_match.end()
            fixed_content = (
                fixed_content[:insert_pos] +
                "\n\\usepackage{graphicx}" +
                fixed_content[insert_pos:]
            )
            logger.info("Added missing graphicx package")
    
    # Remove problematic empty tikzpicture environments
    fixed_content = re.sub(r'\\begin\{tikzpicture\}\s*\\end\{tikzpicture\}', '', fixed_content)
    
    # Fix common escape issues
    fixed_content = fixed_content.replace('\\%', '%')  # Already escaped
    
    return fixed_content


def inject_unicode_support(latex_content: str, detected_scripts: list) -> str:
    """Inject Unicode support preamble into LaTeX document."""
    
    # Check if document already has fontspec (already set up for Unicode)
    if '\\usepackage{fontspec}' in latex_content:
        logger.info("Document already has fontspec, not injecting preamble")
        return latex_content
    
    # Find the position after \documentclass
    documentclass_match = re.search(r'\\documentclass(\[[^\]]*\])?\{[^}]+\}', latex_content)
    if not documentclass_match:
        logger.warning("No documentclass found, cannot inject preamble")
        return latex_content
    
    insert_pos = documentclass_match.end()
    
    # Generate and inject preamble
    preamble = get_universal_preamble(detected_scripts)
    
    new_content = (
        latex_content[:insert_pos] +
        "\n" + preamble + "\n" +
        latex_content[insert_pos:]
    )
    
    return new_content


def detect_compiler(latex_content: str) -> tuple[str, bool, list]:
    """
    Auto-detect the required LaTeX compiler based on the document content.
    Returns (compiler_name, needs_modification, detected_scripts)
    """
    # Check for TeX magic comment first
    match = re.search(r'^\s*%\s*!TEX\s+program\s*=\s*(\w+)', latex_content, re.IGNORECASE | re.MULTILINE)
    if match:
        compiler = match.group(1).lower()
        if compiler in COMPILERS:
            logger.info(f"Detected compiler '{compiler}' from TeX magic comment.")
            return compiler, False, []

    # Check for packages/commands that require a specific engine
    if any(pkg in latex_content for pkg in ['\\usepackage{fontspec}', '\\usepackage{polyglossia}', '\\setmainfont', '\\newfontfamily']):
        logger.info("Detected 'fontspec' or related packages; selecting 'xelatex'.")
        return 'xelatex', False, []
    
    if any(pkg in latex_content for pkg in ['\\usepackage{unicode-math}', '\\usepackage{luacode}']):
        logger.info("Detected 'unicode-math' or 'luacode'; selecting 'lualatex'.")
        return 'lualatex', False, []
    
    if '\\usepackage{xeCJK}' in latex_content:
        logger.info("Detected xeCJK package; selecting 'xelatex'.")
        return 'xelatex', False, []
    
    # Check for Unicode characters that require XeLaTeX
    has_unicode, detected_scripts = contains_special_unicode(latex_content)
    if has_unicode:
        logger.info(f"Detected special Unicode characters in scripts: {detected_scripts}. Switching to xelatex.")
        return 'xelatex', True, detected_scripts

    logger.info("No specific compiler requirements detected; defaulting to 'xelatex' for best Unicode support.")
    # Default to xelatex for best compatibility
    return 'xelatex', False, []


def extract_latex_error(log_content: str) -> str:
    """Extract a concise and meaningful error message from a LaTeX log file."""
    lines = log_content.split('\n')
    error_lines = []
    capture = False
    
    for i, line in enumerate(lines):
        # LaTeX errors usually start with '!'
        if line.startswith('!'):
            capture = True
        
        if capture:
            error_lines.append(line)
            # Stop capturing after a few lines or at the end of the error block
            if len(error_lines) > 10 or (line.strip() == '' and len(error_lines) > 1):
                break
                
    if error_lines:
        return '\n'.join(error_lines)
        
    # If no '!' error is found, search for common fatal errors
    for line in lines:
        if "Fatal Package fontspec Error" in line:
            return "Fatal Error: The 'fontspec' package requires XeTeX or LuaTeX. Please use the 'xelatex' or 'lualatex' compiler."
        if "Undefined control sequence" in line:
            return f"Error: Undefined control sequence near '{line.strip()}'"
        if "Unicode character" in line and "not set up" in line:
            return f"Unicode Error: {line.strip()}\nTry using XeLaTeX with fontspec package for Unicode support."

    # Fallback to the last few lines of the log
    return "No specific error message found. Check the full log for details.\n" + '\n'.join(lines[-20:])


@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint."""
    try:
        # Check if xelatex is available (preferred compiler)
        result = subprocess.run(
            ['xelatex', '--version'], capture_output=True, text=True, timeout=10
        )
        version = result.stdout.split('\n')[0] if result.returncode == 0 else 'unknown'
        
        # List available fonts for debugging
        font_result = subprocess.run(
            ['fc-list', ':lang=hi', '-f', '%{family}\n'],
            capture_output=True, text=True, timeout=10
        )
        hindi_fonts = list(set(font_result.stdout.strip().split('\n')))[:10]
        
        return jsonify({
            'status': 'ok',
            'available_compilers': list(COMPILERS.keys()),
            'default_compiler': 'xelatex',
            'xelatex_version': version,
            'sample_hindi_fonts': hindi_fonts,
            'unicode_support': True,
        })
    except Exception as e:
        logger.error(f"Health check failed: {e}")
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/compile', methods=['POST'])
def compile_latex():
    """Compile LaTeX document with optional images. Supports ALL Unicode characters."""
    request_id = str(uuid.uuid4())
    logger.info(f"Received new compilation request (ID: {request_id}) from {request.remote_addr}")

    try:
        if not request.is_json:
            logger.warning(f"[{request_id}] Request is not JSON.")
            return jsonify({'error': 'Request must be JSON'}), 400
        
        data = request.get_json()
        
        if 'latex' not in data:
            logger.warning(f"[{request_id}] Request is missing 'latex' content.")
            return jsonify({'error': 'Missing latex content'}), 400

        original_latex_content = data['latex']
        images = data.get('images', [])
        requested_compiler = data.get('compiler', None)

        logger.info(f"[{request_id}] Payload summary: LaTeX content length={len(original_latex_content)}, Images={len(images)}, Requested compiler='{requested_compiler}'")

        # Try compilation with retries:
        # 1. First try with TikZ fixes
        # 2. If TikZ error, strip TikZ and retry
        max_attempts = 2
        tikz_stripped = False
        
        for attempt in range(1, max_attempts + 1):
            logger.info(f"[{request_id}] Compilation attempt {attempt}/{max_attempts}")
            
            if attempt == 1:
                # First attempt: apply fixes
                latex_content = fix_common_latex_issues(original_latex_content)
            else:
                # Second attempt: strip TikZ completely
                latex_content, tikz_stripped = strip_tikz_completely(original_latex_content)
                if tikz_stripped:
                    logger.warning(f"[{request_id}] Stripped TikZ from document for retry")
                    # Still apply other fixes
                    latex_content = fix_common_latex_issues(latex_content)

            # Detect compiler and check if we need to inject Unicode support
            compiler, needs_modification, detected_scripts = detect_compiler(latex_content)
            
            if requested_compiler and requested_compiler in COMPILERS:
                if requested_compiler == 'pdflatex' and needs_modification:
                    logger.warning(f"[{request_id}] Frontend requested 'pdflatex' but document contains Unicode. Forcing 'xelatex'.")
                    compiler = 'xelatex'
                elif requested_compiler != compiler:
                    logger.info(f"[{request_id}] Using requested compiler '{requested_compiler}' instead of auto-detected '{compiler}'")
                    compiler = requested_compiler
            
            # Inject Unicode support if needed
            if needs_modification and detected_scripts:
                logger.info(f"[{request_id}] Injecting Unicode support for scripts: {detected_scripts}")
                latex_content = inject_unicode_support(latex_content, detected_scripts)
            
            logger.info(f"[{request_id}] Using compiler: '{compiler}'")

            # Create temporary directory for compilation
            work_dir = tempfile.mkdtemp(prefix=f'latex_{request_id}_')
            
            try:
                # Write images to work directory
                if not images:
                    logger.info(f"[{request_id}] No images found in payload.")
                else:
                    logger.info(f"[{request_id}] Writing {len(images)} image(s) to disk...")
                    for img in images:
                        if 'filename' not in img or 'base64' not in img:
                            logger.warning(f"[{request_id}] Skipping invalid image object: {list(img.keys()) if isinstance(img, dict) else img}")
                            continue
                        
                        filename = os.path.basename(img['filename'])
                        img_path = os.path.join(work_dir, filename)
                        
                        try:
                            base64_data = img['base64']
                            if ',' in base64_data:
                                base64_data = base64_data.split(',')[1]
                            
                            img_data = base64.b64decode(base64_data)
                            with open(img_path, 'wb') as f:
                                f.write(img_data)
                            logger.info(f"[{request_id}] Successfully wrote image to '{img_path}' ({len(img_data)} bytes)")
                        except Exception as e:
                            logger.error(f"[{request_id}] FAILED to write image '{filename}'. Error: {e}")
                
                # Write LaTeX file
                tex_path = os.path.join(work_dir, 'document.tex')
                with open(tex_path, 'w', encoding='utf-8') as f:
                    f.write(latex_content)
                
                logger.info(f"[{request_id}] LaTeX preview (first 500 chars): {latex_content[:500]}")
                logger.info(f"[{request_id}] Starting compilation in '{work_dir}' with '{compiler}'...")
                
                # Set up environment for XeLaTeX font discovery
                env = os.environ.copy()
                env['TEXMFHOME'] = '/usr/share/texmf'
                env['FONTCONFIG_PATH'] = '/etc/fonts'
                
                compilation_success = True
                last_error = None
                last_log = ""
                
                # Run compiler (twice for references, TOC, etc.)
                for pass_num in range(1, 3):
                    logger.info(f"[{request_id}] Compilation pass {pass_num}...")
                    
                    cmd = [
                        COMPILERS[compiler],
                        '-interaction=nonstopmode',
                        '-halt-on-error',
                        '-output-directory', work_dir,
                        tex_path
                    ]
                    
                    if compiler in ['xelatex', 'lualatex']:
                        cmd.insert(1, '-shell-escape')
                    
                    result = subprocess.run(
                        cmd,
                        capture_output=True,
                        text=True,
                        encoding='utf-8',
                        errors='replace',
                        timeout=COMPILE_TIMEOUT,
                        cwd=work_dir,
                        env=env
                    )
                    
                    if result.returncode != 0:
                        log_file_path = os.path.join(work_dir, 'document.log')
                        log_content = ""
                        if os.path.exists(log_file_path):
                            with open(log_file_path, 'r', encoding='utf-8', errors='ignore') as f:
                                log_content = f.read()
                        
                        last_error = extract_latex_error(log_content or result.stdout)
                        last_log = log_content
                        logger.error(f"[{request_id}] Compilation failed on pass {pass_num}. Details: {last_error}")
                        compilation_success = False
                        break
                
                if compilation_success:
                    pdf_path = os.path.join(work_dir, 'document.pdf')
                    if os.path.exists(pdf_path):
                        pdf_size = os.path.getsize(pdf_path)
                        logger.info(f"[{request_id}] Compilation successful. PDF size: {pdf_size / 1024:.2f} KB. TikZ stripped: {tikz_stripped}")
                        
                        # Read PDF to memory before cleanup
                        with open(pdf_path, 'rb') as f:
                            pdf_data = f.read()
                        
                        shutil.rmtree(work_dir)
                        
                        return send_file(BytesIO(pdf_data), mimetype='application/pdf')
                    else:
                        logger.error(f"[{request_id}] PDF not generated despite successful compilation run.")
                        last_error = "PDF not generated despite successful compilation run"
                        compilation_success = False
                
                # Check if this is a TikZ error and we should retry
                is_tikz_error = (
                    last_error and (
                        'tikz' in last_error.lower() or
                        'pgf' in last_error.lower() or
                        'Unknown function' in last_error or
                        'shadow' in last_error.lower() or
                        'shapes' in last_error.lower()
                    )
                )
                
                if not compilation_success and attempt < max_attempts and is_tikz_error:
                    logger.info(f"[{request_id}] TikZ error detected, will retry with TikZ stripped")
                    shutil.rmtree(work_dir)
                    continue
                elif not compilation_success:
                    # Final failure - return error
                    shutil.rmtree(work_dir)
                    return jsonify({
                        'error': 'Compilation failed',
                        'details': last_error,
                        'compiler': compiler,
                        'tikz_stripped': tikz_stripped,
                        'log': last_log[-8000:] if last_log else ''
                    }), 400
                    
            except Exception as e:
                shutil.rmtree(work_dir, ignore_errors=True)
                raise e
                
    except subprocess.TimeoutExpired:
        logger.error(f"[{request_id}] Compilation timed out after {COMPILE_TIMEOUT}s.")
        return jsonify({'error': f'Compilation timeout ({COMPILE_TIMEOUT}s)'}), 408
    except Exception as e:
        logger.exception(f"[{request_id}] An unexpected error occurred.")
        return jsonify({'error': 'An internal server error occurred', 'details': str(e)}), 500
    
    # Should not reach here, but return a generic error if we do
    return jsonify({'error': 'Compilation failed after all retry attempts'}), 500


@app.route('/fonts', methods=['GET'])
def list_fonts():
    """List available fonts for debugging."""
    try:
        # List all fonts
        result = subprocess.run(
            ['fc-list', '-f', '%{family}\n'],
            capture_output=True, text=True, timeout=30
        )
        all_fonts = sorted(set(result.stdout.strip().split('\n')))
        
        # List Hindi/Devanagari fonts
        hindi_result = subprocess.run(
            ['fc-list', ':lang=hi', '-f', '%{family}\n'],
            capture_output=True, text=True, timeout=10
        )
        hindi_fonts = sorted(set(hindi_result.stdout.strip().split('\n')))
        
        # List Chinese fonts
        chinese_result = subprocess.run(
            ['fc-list', ':lang=zh', '-f', '%{family}\n'],
            capture_output=True, text=True, timeout=10
        )
        chinese_fonts = sorted(set(chinese_result.stdout.strip().split('\n')))
        
        # List Arabic fonts
        arabic_result = subprocess.run(
            ['fc-list', ':lang=ar', '-f', '%{family}\n'],
            capture_output=True, text=True, timeout=10
        )
        arabic_fonts = sorted(set(arabic_result.stdout.strip().split('\n')))
        
        return jsonify({
            'total_fonts': len(all_fonts),
            'hindi_fonts': hindi_fonts,
            'chinese_fonts': chinese_fonts[:20],
            'arabic_fonts': arabic_fonts,
            'sample_all': all_fonts[:50]
        })
    except Exception as e:
        logger.error(f"Font listing failed: {e}")
        return jsonify({'error': str(e)}), 500


@app.route('/compile-with-overlay', methods=['POST'])
def compile_with_overlay():
    """Placeholder for server-side overlay logic."""
    return jsonify({
        'error': 'This endpoint is a placeholder. Overlay logic should be handled client-side.',
    }), 501


@app.route('/test-unicode', methods=['GET'])
def test_unicode():
    """Test Unicode compilation with various scripts."""
    test_latex = r"""\documentclass{article}
\usepackage{fontspec}
\setmainfont{DejaVu Serif}
\begin{document}

\section{Unicode Test}

\textbf{Currency Symbols:}
Dollar: \$100, Euro: €50, Pound: £30, Rupee: ₹500, Yen: ¥1000

\textbf{Special Characters:}
Copyright: ©, Registered: ®, Trademark: ™

\textbf{Mathematical:}
α β γ δ ε ζ η θ ι κ λ μ ν ξ ο π ρ σ τ υ φ χ ψ ω

\textbf{Arrows:}
← → ↑ ↓ ↔ ↕ ⇐ ⇒ ⇑ ⇓

\end{document}"""
    
    try:
        work_dir = tempfile.mkdtemp(prefix='unicode_test_')
        tex_path = os.path.join(work_dir, 'test.tex')
        
        with open(tex_path, 'w', encoding='utf-8') as f:
            f.write(test_latex)
        
        result = subprocess.run(
            ['xelatex', '-interaction=nonstopmode', '-output-directory', work_dir, tex_path],
            capture_output=True, text=True, timeout=60, cwd=work_dir
        )
        
        pdf_path = os.path.join(work_dir, 'test.pdf')
        success = os.path.exists(pdf_path)
        
        shutil.rmtree(work_dir)
        
        return jsonify({
            'success': success,
            'compiler': 'xelatex',
            'returncode': result.returncode,
            'stderr_preview': result.stderr[:500] if result.stderr else None
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    logger.info(f"Starting LaTeX Compilation Service on port {PORT}")
    logger.info("Unicode support: ENABLED (XeLaTeX default)")
    logger.info("Supported scripts: All Unicode including Devanagari, CJK, Arabic, Currency symbols")
    app.run(host='0.0.0.0', port=PORT, debug=False)
