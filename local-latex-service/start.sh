#!/bin/bash
echo "Starting Local LaTeX Compilation Service..."
echo

cd "$(dirname "$0")"

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "ERROR: Docker is not running. Please start Docker first."
    exit 1
fi

echo "Building and starting the LaTeX service..."
docker-compose up -d --build

if [ $? -ne 0 ]; then
    echo "ERROR: Failed to start the service."
    exit 1
fi

echo
echo "LaTeX Compilation Service is starting..."
echo
echo "Waiting for service to be ready..."
sleep 10

# Check if service is healthy
if curl -s http://localhost:8080/health > /dev/null 2>&1; then
    echo
    echo "Service is ready!"
    echo
    echo "API Endpoints:"
    echo "  POST http://localhost:8080/compile - Compile LaTeX to PDF"
    echo "  GET  http://localhost:8080/health  - Health check"
    echo
else
    echo "Service is still initializing. Wait a moment and try again."
    echo "You can check logs with: docker-compose logs -f"
fi

echo "To stop: run ./stop.sh or docker-compose down"
