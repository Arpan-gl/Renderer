"""
Local LaTeX Compilation Service
Compiles LaTeX documents with embedded image support.
"""

import os
import base64
import subprocess
import tempfile
import shutil
import uuid
import logging
import re
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "http://localhost:3000"}})

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Configuration
PORT = int(os.environ.get('PORT', 8080))
MAX_FILE_SIZE = int(os.environ.get('MAX_FILE_SIZE', 50 * 1024 * 1024))  # 50MB
COMPILE_TIMEOUT = int(os.environ.get('COMPILE_TIMEOUT', 120))  # 2 minutes

# Supported compilers
COMPILERS = {
    'pdflatex': 'pdflatex',
    'xelatex': 'xelatex',
    'lualatex': 'lualatex',
}


def detect_compiler(latex_content: str) -> str:
    """
    Auto-detect the required LaTeX compiler based on the document content.
    - `xelatex` is needed for `fontspec` or `polyglossia`.
    - `lualatex` is needed for `unicode-math` or `luacode`.
    - `pdflatex` is the default.
    It also respects TeX magic comments like `%!TEX program = xelatex`.
    """
    # Check for TeX magic comment
    match = re.search(r'^\s*%\s*!TEX\s+program\s*=\s*(\w+)', latex_content, re.IGNORECASE | re.MULTILINE)
    if match:
        compiler = match.group(1).lower()
        if compiler in COMPILERS:
            logger.info(f"Detected compiler '{compiler}' from TeX magic comment.")
            return compiler

    # Check for packages/commands that require a specific engine
    if any(pkg in latex_content for pkg in ['\\usepackage{fontspec}', '\\usepackage{polyglossia}', '\\setmainfont', '\\newfontfamily']):
        logger.info("Detected 'fontspec' or related packages; selecting 'xelatex'.")
        return 'xelatex'
    if any(pkg in latex_content for pkg in ['\\usepackage{unicode-math}', '\\usepackage{luacode}']):
        logger.info("Detected 'unicode-math' or 'luacode'; selecting 'lualatex'.")
        return 'lualatex'

    logger.info("No specific compiler requirements detected; defaulting to 'pdflatex'.")
    return 'pdflatex'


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

    # Fallback to the last few lines of the log
    return "No specific error message found. Check the full log for details.\n" + '\n'.join(lines[-20:])


@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint."""
    try:
        # Check if pdflatex is available as a baseline
        result = subprocess.run(
            ['pdflatex', '--version'], capture_output=True, text=True, timeout=10
        )
        version = result.stdout.split('\n')[0] if result.returncode == 0 else 'unknown'
        
        return jsonify({
            'status': 'ok',
            'available_compilers': list(COMPILERS.keys()),
            'pdflatex_version': version,
        })
    except Exception as e:
        logger.error(f"Health check failed: {e}")
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/compile', methods=['POST'])
def compile_latex():
    """Compile LaTeX document with optional images."""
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

        latex_content = data['latex']
        images = data.get('images', [])
        requested_compiler = data.get('compiler', None)

        logger.info(f"[{request_id}] Payload summary: LaTeX content length={len(latex_content)}, Images={len(images)}, Requested compiler='{requested_compiler}'")

        # Force auto-detection: ALWAYS determine the compiler from the content.
        # This makes the backend resilient to incorrect frontend requests.
        compiler = detect_compiler(latex_content)
        if requested_compiler and requested_compiler != compiler:
            logger.warning(f"[{request_id}] Frontend requested compiler '{requested_compiler}', but auto-detection determined '{compiler}' is required. The auto-detected compiler will be used.")
        
        logger.info(f"[{request_id}] Using auto-detected compiler: '{compiler}'")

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
                        logger.warning(f"[{request_id}] Skipping invalid image object: {img}")
                        continue
                    
                    filename = os.path.basename(img['filename']) # Security: prevent path traversal
                    img_path = os.path.join(work_dir, filename)
                    
                    try:
                        img_data = base64.b64decode(img['base64'])
                        with open(img_path, 'wb') as f:
                            f.write(img_data)
                        logger.info(f"[{request_id}] Successfully wrote image to '{img_path}' ({len(img_data)} bytes)")
                    except Exception as e:
                        logger.error(f"[{request_id}] FAILED to write image '{filename}'. Error: {e}")
                        # Do not continue if an image fails to write, as compilation will fail anyway
                        return jsonify({'error': f"Failed to write image {filename} to disk"}), 500
            
            # Write LaTeX file
            tex_path = os.path.join(work_dir, 'document.tex')
            with open(tex_path, 'w', encoding='utf-8') as f:
                f.write(latex_content)
            
            logger.info(f"[{request_id}] Starting compilation in '{work_dir}' with '{compiler}'...")
            
            # Run compiler (twice for references, TOC, etc.)
            for pass_num in range(1, 3):
                logger.info(f"[{request_id}] Compilation pass {pass_num}...")
                result = subprocess.run(
                    [
                        COMPILERS[compiler],
                        '-interaction=nonstopmode',
                        '-halt-on-error',
                        '-output-directory', work_dir,
                        tex_path
                    ],
                    capture_output=True,
                    text=True,
                    encoding='utf-8',
                    errors='replace',
                    timeout=COMPILE_TIMEOUT,
                    cwd=work_dir
                )
                
                if result.returncode != 0:
                    log_file_path = os.path.join(work_dir, 'document.log')
                    log_content = ""
                    if os.path.exists(log_file_path):
                        with open(log_file_path, 'r', encoding='utf-8', errors='ignore') as f:
                            log_content = f.read()
                    
                    error_details = extract_latex_error(log_content or result.stdout)
                    logger.error(f"[{request_id}] Compilation failed on pass {pass_num}. Details: {error_details}")
                    
                    return jsonify({
                        'error': 'Compilation failed',
                        'details': error_details,
                        'compiler': compiler,
                        'log': log_content[-8000:]  # Return last 8000 chars of the log
                    }), 400
            
            pdf_path = os.path.join(work_dir, 'document.pdf')
            if not os.path.exists(pdf_path):
                logger.error(f"[{request_id}] Compilation appeared to succeed, but no PDF was generated.")
                return jsonify({'error': 'PDF not generated despite successful compilation run'}), 500
            
            pdf_size = os.path.getsize(pdf_path)
            logger.info(f"[{request_id}] Compilation successful. PDF size: {pdf_size / 1024:.2f} KB.")
            
            return send_file(pdf_path, mimetype='application/pdf')
            
        finally:
            shutil.rmtree(work_dir)
            logger.info(f"[{request_id}] Cleaned up work directory: {work_dir}")
                
    except subprocess.TimeoutExpired:
        logger.error(f"[{request_id}] Compilation timed out after {COMPILE_TIMEOUT}s.")
        return jsonify({'error': f'Compilation timeout ({COMPILE_TIMEOUT}s)'}), 408
    except Exception as e:
        logger.exception(f"[{request_id}] An unexpected error occurred.")
        return jsonify({'error': 'An internal server error occurred', 'details': str(e)}), 500

@app.route('/compile-with-overlay', methods=['POST'])
def compile_with_overlay():
    """Placeholder for server-side overlay logic."""
    return jsonify({
        'error': 'This endpoint is a placeholder. Overlay logic should be handled client-side.',
    }), 501

if __name__ == '__main__':
    logger.info(f"Starting LaTeX Compilation Service on port {PORT}")
    app.run(host='0.0.0.0', port=PORT, debug=False)
