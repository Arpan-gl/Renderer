#!/bin/bash

echo "============================================"
echo "  Local LLM Setup for AI Detection Bypass"
echo "============================================"
echo

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "ERROR: Docker is not running!"
    echo "Please start Docker and try again."
    exit 1
fi

echo "Starting Ollama container..."
docker-compose --profile humanization up -d local-llm

echo
echo "Waiting for Ollama to initialize (30 seconds)..."
sleep 30

echo
echo "Pulling qwen2:0.5b model (small & fast, ~400MB)..."
docker exec local-llm-humanizer ollama pull qwen2:0.5b

echo
echo "Pulling tinyllama model (backup, ~600MB)..."
docker exec local-llm-humanizer ollama pull tinyllama

echo
echo "============================================"
echo "  Setup Complete!"
echo "============================================"
echo
echo "Available models:"
docker exec local-llm-humanizer ollama list

echo
echo "Service URL: http://localhost:11434"
echo
echo "To test: curl http://localhost:11434/api/tags"
