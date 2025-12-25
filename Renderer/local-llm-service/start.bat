@echo off
echo Starting Local LLM Service for AI Detection Bypass...
echo.

cd /d "%~dp0"

REM Check if Docker is running
docker info >nul 2>&1
if errorlevel 1 (
    echo ERROR: Docker is not running!
    echo Please start Docker Desktop and try again.
    pause
    exit /b 1
)

echo Building and starting the container...
docker-compose up -d --build

echo.
echo Waiting for the service to be ready...
timeout /t 10 /nobreak >nul

REM Check if service is healthy
curl -s http://localhost:11434/api/tags >nul 2>&1
if errorlevel 1 (
    echo.
    echo Service is still initializing (downloading models)...
    echo This may take a few minutes on first run.
    echo.
    echo You can check the logs with: docker logs local-llm-humanizer
    echo.
) else (
    echo.
    echo Local LLM Service is ready!
    echo.
    echo Available at: http://localhost:11434
    echo.
)

echo To view logs: docker logs -f local-llm-humanizer
echo To stop: docker-compose down
echo.
pause
