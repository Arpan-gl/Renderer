#!/bin/bash

# Start Ollama server in background
ollama serve &

# Wait for Ollama to be ready
echo "Waiting for Ollama to start..."
sleep 5

# Check if model exists, if not pull it
# Using qwen2:0.5b - very small (400MB) and fast for rephrasing tasks
if ! ollama list | grep -q "qwen2:0.5b"; then
    echo "Pulling qwen2:0.5b model (small & fast for rephrasing)..."
    ollama pull qwen2:0.5b
fi

# Also pull tinyllama as backup (even smaller)
if ! ollama list | grep -q "tinyllama"; then
    echo "Pulling tinyllama model (backup model)..."
    ollama pull tinyllama
fi

echo "Local LLM service ready!"
echo "Available models:"
ollama list

# Keep container running
wait
