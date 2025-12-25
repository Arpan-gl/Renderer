#!/usr/bin/env python3
"""
Local LaTeX compilation service with Hindi/Devanagari font support.
"""

import os
import subprocess
import tempfile
import base64
from flask import Flask, request, jsonify, send_file
import logging

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'service': 'latex-compiler'})

@app.route('/compile', methods=['POST'])
def compile_latex():
    """
    Compile LaTeX to PDF.
    
    Request JSON:
    {
        "content": "LaTeX content",
        "compiler": "xelatex" | "pdflatex" | "lualatex"
    }
    
    Response:
    - Success: PDF file or base64 encoded PDF
    - Error: JSON with error details
    """
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400
        
        content = data.get('content', '')
        compiler = data.get('compiler', 'xelatex')
        return_base64 = data.get('base64', True)
        
        if not content:
            return jsonify({'error': 'No LaTeX content provided'}), 400
        
        # Validate compiler
        if compiler not in ['xelatex', 'pdflatex', 'lualatex']:
            compiler = 'xelatex'
        
        logger.info(f"Compiling with {compiler}, content length: {len(content)}")
        
        # Create temporary directory
        with tempfile.TemporaryDirectory() as tmpdir:
            tex_path = os.path.join(tmpdir, 'document.tex')
            pdf_path = os.path.join(tmpdir, 'document.pdf')
            
            # Write LaTeX content
            with open(tex_path, 'w', encoding='utf-8') as f:
                f.write(content)
            
            # Compile LaTeX
            cmd = [
                compiler,
                '-interaction=nonstopmode',
                '-halt-on-error',
                '-output-directory=' + tmpdir,
                tex_path
            ]
            
            # Run compilation (twice for references)
            for i in range(2):
                result = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=120,
                    cwd=tmpdir
                )
                
                if result.returncode != 0 and i == 1:
                    # Log the error
                    log_path = os.path.join(tmpdir, 'document.log')
                    log_content = ''
                    if os.path.exists(log_path):
                        with open(log_path, 'r', encoding='utf-8', errors='ignore') as f:
                            log_content = f.read()[-2000:]  # Last 2000 chars
                    
                    logger.error(f"Compilation failed: {result.stderr}")
                    return jsonify({
                        'error': 'Compilation failed',
                        'stderr': result.stderr[-500:] if result.stderr else '',
                        'log': log_content
                    }), 500
            
            # Check if PDF was created
            if not os.path.exists(pdf_path):
                return jsonify({'error': 'PDF not generated'}), 500
            
            # Return PDF
            if return_base64:
                with open(pdf_path, 'rb') as f:
                    pdf_data = f.read()
                return jsonify({
                    'success': True,
                    'pdf': base64.b64encode(pdf_data).decode('utf-8'),
                    'size': len(pdf_data)
                })
            else:
                return send_file(
                    pdf_path,
                    mimetype='application/pdf',
                    as_attachment=True,
                    download_name='document.pdf'
                )
                
    except subprocess.TimeoutExpired:
        return jsonify({'error': 'Compilation timeout'}), 500
    except Exception as e:
        logger.exception("Compilation error")
        return jsonify({'error': str(e)}), 500

@app.route('/fonts', methods=['GET'])
def list_fonts():
    """List available fonts."""
    try:
        result = subprocess.run(['fc-list', ':lang=hi'], capture_output=True, text=True)
        fonts = result.stdout.strip().split('\n')
        return jsonify({'hindi_fonts': fonts[:20]})  # First 20 fonts
    except Exception as e:
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8002))
    app.run(host='0.0.0.0', port=port, debug=False)
