@echo off
echo Stopping Local LaTeX Compilation Service...
cd /d "%~dp0"
docker-compose down
echo Service stopped.
pause
