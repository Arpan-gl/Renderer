@echo off
echo Testing Local LaTeX Compilation Service...
echo.

curl -s http://localhost:8080/health
echo.

if errorlevel 1 (
    echo ERROR: Service is not running or not healthy.
    echo Run start.bat to start the service.
) else (
    echo Service is healthy!
)

echo.
pause
