# Local LaTeX Compilation Service

A Docker-based LaTeX compilation service that supports embedded images. This service compiles LaTeX documents with full support for `\includegraphics` and other image embedding commands.

## Features

- Full TeX Live installation with all standard packages
- Support for PNG, JPG, PDF images
- Base64 image injection at compile time
- REST API for compilation
- Health check endpoint
- Automatic cleanup of temporary files

## Quick Start

### Windows
```bash
start.bat
```

### Linux/Mac
```bash
chmod +x start.sh
./start.sh
```

## API Endpoints

### POST /compile
Compile a LaTeX document with optional images.

**Request Body:**
```json
{
  "latex": "\\documentclass{article}...",
  "images": [
    {
      "filename": "element_0.png",
      "base64": "iVBORw0KGgo...",
      "mimeType": "image/png"
    }
  ],
  "compiler": "pdflatex"
}
```

**Response:**
- Success: PDF file (application/pdf)
- Error: JSON with error message

### GET /health
Health check endpoint.

**Response:**
```json
{
  "status": "ok",
  "compiler": "pdflatex",
  "version": "..."
}
```

## Docker Commands

```bash
# Build and start
docker-compose up -d --build

# View logs
docker-compose logs -f

# Stop
docker-compose down

# Rebuild
docker-compose build --no-cache
```

## Configuration

Environment variables:
- `PORT`: Server port (default: 8080)
- `MAX_FILE_SIZE`: Maximum upload size (default: 50MB)
- `COMPILE_TIMEOUT`: Compilation timeout in seconds (default: 60)

## Supported Compilers

- pdflatex (default)
- xelatex
- lualatex

## Troubleshooting

### Missing packages
The image uses `texlive-full` which includes all packages. If you need a specific package, it should already be available.

### Image not found errors
Ensure the image filenames in your LaTeX match exactly what you pass in the `images` array.

### Compilation timeout
Increase the `COMPILE_TIMEOUT` environment variable for complex documents.
