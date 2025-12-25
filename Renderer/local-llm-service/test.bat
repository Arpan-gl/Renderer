@echo off
echo Testing Local LLM Service...
echo.

curl -s http://localhost:11434/api/tags >nul 2>&1
if errorlevel 1 (
    echo ERROR: Local LLM service is not running!
    echo Run start.bat first.
    pause
    exit /b 1
)

echo Service is running. Testing rephrase capability...
echo.

echo Input: "The results demonstrate significant improvement in performance."
echo.

curl -s http://localhost:11434/api/generate -d "{\"model\": \"qwen2:0.5b\", \"prompt\": \"Rephrase this naturally: The results demonstrate significant improvement in performance.\", \"stream\": false}"

echo.
echo.
echo Test complete!
pause
