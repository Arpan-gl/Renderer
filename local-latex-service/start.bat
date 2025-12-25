@echo off
echo Starting Local LaTeX Compilation Service...
echo.

cd /d "%~dp0"

REM Check if Docker is running
docker info > nul 2>&1
if errorlevel 1 (
    echo ERROR: Docker is not running. Please start Docker Desktop first.
    pause
    exit /b 1
)

echo Building and starting the LaTeX service...
docker-compose up -d --build

if errorlevel 1 (
    echo ERROR: Failed to start the service.
    pause
    exit /b 1
)

echo.
echo LaTeX Compilation Service is starting...
echo.
echo Waiting for service to be ready...
timeout /t 10 /nobreak > nul

REM Check if service is healthy
curl -s http://localhost:8080/health > nul 2>&1
if errorlevel 1 (
    echo Service is still initializing. Wait a moment and try again.
    echo You can check logs with: docker-compose logs -f
) else (
    echo.
    echo Service is ready!
    echo.
    echo API Endpoints:
    echo   POST http://localhost:8080/compile - Compile LaTeX to PDF
    echo   GET  http://localhost:8080/health  - Health check
    echo.
)

echo To stop: run stop.bat or docker-compose down
echo.
pause
