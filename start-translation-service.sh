#!/bin/bash

# Translation Service Startup Script
# This script starts the PDF translation service that integrates with the Renderer app

TRANSLATION_DIR="../Transaltion"
VENV_DIR="$TRANSLATION_DIR/venv"

echo "🌐 Starting Translation Service..."

# Check if the translation directory exists
if [ ! -d "$TRANSLATION_DIR" ]; then
    echo "❌ Translation directory not found at $TRANSLATION_DIR"
    echo "Please ensure the Transaltion folder is in the same parent directory as Renderer"
    exit 1
fi

cd "$TRANSLATION_DIR"

# Check if virtual environment exists
if [ -d "$VENV_DIR" ]; then
    echo "📦 Using existing virtual environment..."
    source "$VENV_DIR/bin/activate"
else
    echo "📦 Creating virtual environment..."
    python3 -m venv venv
    source "$VENV_DIR/bin/activate"
    echo "📥 Installing dependencies..."
    pip install -r requirements.txt
fi

# Check if GEMINI_API_KEY is set
if [ -z "$GEMINI_API_KEY" ]; then
    # Try to load from .env file
    if [ -f ".env" ]; then
        export $(grep GEMINI_API_KEY .env | xargs)
    fi
fi

if [ -z "$GEMINI_API_KEY" ]; then
    echo "⚠️  Warning: GEMINI_API_KEY not set. Translation will require API key in requests."
fi

echo "🚀 Starting FastAPI server on http://localhost:8000"
echo "   - Web UI: http://localhost:8000/web/"
echo "   - API Docs: http://localhost:8000/docs"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

python -m uvicorn src.api.app:app --host 0.0.0.0 --port 8000 --reload
