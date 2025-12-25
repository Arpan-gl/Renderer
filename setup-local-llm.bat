@echo off
echo ============================================
echo   Local LLM Setup for AI Detection Bypass
echo ============================================
echo.

REM First check if Ollama is already running locally
curl -s http://localhost:11434/api/tags >nul 2>&1
if not errorlevel 1 (
    echo Ollama is already running locally on port 11434!
    echo.
    echo Checking for required model...
    ollama list | findstr /C:"qwen2:0.5b" >nul 2>&1
    if errorlevel 1 (
        echo Pulling qwen2:0.5b model...
        ollama pull qwen2:0.5b
    ) else (
        echo qwen2:0.5b model already installed!
    )
    echo.
    echo ============================================
    echo   Setup Complete! Using local Ollama
    echo ============================================
    echo.
    echo Available models:
    ollama list
    echo.
    echo Service URL: http://localhost:11434
    echo.
    pause
    exit /b 0
)

REM If no local Ollama, use Docker
echo No local Ollama found, using Docker...
echo.

REM Check if Docker is running
docker info >nul 2>&1
if errorlevel 1 (
    echo ERROR: Docker is not running and Ollama is not installed!
    echo.
    echo Option 1: Install Ollama from https://ollama.ai
    echo Option 2: Start Docker Desktop and run this script again
    echo.
    pause
    exit /b 1
)

echo Starting Ollama container on port 11435...
docker-compose --profile humanization up -d local-llm

echo.
echo Waiting for Ollama to initialize (30 seconds)...
timeout /t 30 /nobreak >nul

echo.
echo Pulling qwen2:0.5b model (small ^& fast, ~400MB)...
docker exec local-llm-humanizer ollama pull qwen2:0.5b

echo.
echo ============================================
echo   Setup Complete!
echo ============================================
echo.
echo Available models:
docker exec local-llm-humanizer ollama list

echo.
echo Service URL: http://localhost:11435
echo NOTE: Update LOCAL_LLM_PORT=11435 in your .env file
echo.
pause
