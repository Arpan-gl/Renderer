#!/bin/bash
echo "Starting BGE-M3 Embedding Service..."
echo ""
echo "First run will download the model (~2.3GB). Please wait..."
echo ""

# Check if virtual environment exists
if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
fi

# Activate virtual environment
source venv/bin/activate

# Install requirements
echo "Installing dependencies..."
pip install -r requirements.txt -q

# Start the service
echo ""
echo "Starting server on http://localhost:8001"
echo "API docs available at http://localhost:8001/docs"
echo ""
python main.py
