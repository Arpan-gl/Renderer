@echo off
echo Stopping Local LLM Service...
cd /d "%~dp0"
docker-compose down
echo Done!
pause
