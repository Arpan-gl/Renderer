# Translation Service - Copilot Instructions

## Python Environment
- **ALWAYS use the virtual environment located at `d:\Transaltion-Service\venv\`**
- Python executable: `d:\Transaltion-Service\venv\Scripts\python.exe`
- Pip executable: `d:\Transaltion-Service\venv\Scripts\pip.exe`
- Activate script: `.\activate.ps1` or `.\venv\Scripts\Activate.ps1`

## Running Python Commands
**CRITICAL**: Never use `C:/Python313/python.exe` or system Python. Always use the venv:

### Correct Commands:
```powershell
# Run application (Gemini - default)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --api-key YOUR_KEY

# Run with Ollama (local, no API key)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --model ollama --ollama-model gemma3:latest

# Install packages
.\venv\Scripts\pip.exe install package-name

# Run tests
.\venv\Scripts\python.exe -m pytest tests/

# Check CUDA availability
.\venv\Scripts\python.exe -c "import torch; print('CUDA:', torch.cuda.is_available())"
```

### Wrong Commands (DO NOT USE):
```powershell
# ❌ WRONG - Using system Python
C:/Python313/python.exe src/main.py

# ❌ WRONG - Using generic python command
python src/main.py

# ❌ WRONG - pip without venv
pip install package-name
```

## GPU/CUDA Requirements
- The venv must have PyTorch with CUDA support for GPU acceleration
- Install with: `.\venv\Scripts\pip.exe install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121`
- Verify CUDA: `.\venv\Scripts\python.exe -c "import torch; print(torch.cuda.is_available())"`

## Project Structure
- Source code: `src/`
- Tests: `tests/`
- Sample PDFs: `samples/`
- Main entry point: `src/main.py`

## Translation Models
- Gemini 2.5 Flash (default API connector): `--model gemini --api-key YOUR_KEY` (or set `GEMINI_API_KEY`).
- Ollama (local fallback): `--model ollama --ollama-model gemma:latest` (no API key needed).

## Common Tasks

### Running Translation
```powershell
# Activate venv first
.\activate.ps1

# Default run (Gemini 2.5 Flash - requires `GEMINI_API_KEY` or `--api-key`)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --api-key YOUR_KEY

# Force Ollama (local, no API key needed)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --model ollama --ollama-model gemma3:latest

# Scale worker pool or disable parallelism when needed
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --max-workers 16
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --sequential

# Debug mode - save intermediate PDFs
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --debug-steps

# Show available Gemini models
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --show-gemini-models

# Use specific Gemini model
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --gemini-model gemini-2.5-pro

# Disable intelligent context (faster but lower quality)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --simple-context

# Post-process with Ghostscript (requires Ghostscript installed)
.\venv\Scripts\python.exe src/main.py samples/input.pdf samples/output.pdf --target-lang hindi --ghostscript
```

### Installing Dependencies
```powershell
# From requirements.txt
.\venv\Scripts\pip.exe install -r requirements.txt

# Individual package
.\venv\Scripts\pip.exe install package-name
```

### Running Tests
```powershell
.\venv\Scripts\python.exe -m pytest tests/ -v
```

## Important Notes
1. **Always activate the venv before running any Python commands**
2. **Never mix system Python with venv packages**
3. **GPU acceleration requires CUDA-enabled PyTorch in the venv**
4. **Check CUDA availability if GPU acceleration isn't working**
5. **Default model is Gemini 2.5 Flash** - requires `GEMINI_API_KEY` env var or `--api-key` flag
6. **Use `--pages` flag to limit pages during testing** - e.g., `--pages 1-3,5`

## CLI Quick Reference
| Flag | Description |
|------|-------------|
| `--target-lang` | Target language (required): `hindi`, `english`, etc. |
| `--source-lang` | Source language (default: `english`) |
| `--model` | Translation model: `gemini` (default) or `ollama` |
| `--gemini-model` | Specific Gemini model slug (default: `gemini-2.5-flash`) |
| `--ollama-model` | Ollama model name (default: `gemma3:latest`) |
| `--pages` | Page selection: `1,3,5-7` |
| `--max-workers` | Parallel workers (default: 10) |
| `--sequential` | Disable parallelism |
| `--simple-context` | Use simple page-level context (faster) |
| `--no-text-layer` | Disable invisible text layer (smaller files) |
| `--no-optimize` | Skip PDF optimization |
| `--debug-steps` | Save intermediate PDFs to `debug_output/` |
| `--show-gemini-models` | Display available Gemini models |
| `--enable-gemini-batching` | Enable experimental batch translation |
| `--ghostscript` | Post-process with Ghostscript |
| `--benchmark` | Enable performance metrics |
| `--verbose` | Detailed output |

## Text Rendering & Justification
- Preserve the professional justification pipeline in `src/text_renderer.py`:
	- `_render_justified_line` must distribute extra width manually so left & right edges align exactly.
	- `_render_justified_shaped_line` must use per-glyph adjustments for complex scripts (Hindi/Devanagari).
- When wrapping paragraphs in `TranslationEngine`, keep `_wrap_paragraph_justified` as the default for `alignment='justify'`.
- Always run `.\\venv\\Scripts\\python.exe -m pytest tests/test_justification.py -v` after touching wrapping or rendering logic.
- To validate end-to-end output, translate `samples/input.pdf` pages `8-10` and inspect `samples/output_verified_8-10.pdf`.
- Use the PDF extraction tools (e.g., `mcp_pdf_reader_extract_pdf_page`) to confirm edge-to-edge justification—no manual eyeballing alone.
