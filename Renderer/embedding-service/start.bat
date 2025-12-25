@echo off
echo Starting BGE-M3 Embedding Service...
echo.
echo First run will download the model (~2.3GB). Please wait...
echo.

REM Check if virtual environment exists
if not exist "venv" (
    echo Creating virtual environment...
    python -m venv venv
)

REM Activate virtual environment
call venv\Scripts\activate.bat

REM Install requirements
echo Installing dependencies...
pip install -r requirements.txt -q

REM Start the service
echo.
echo Starting server on http://localhost:8001
echo API docs available at http://localhost:8001/docs
echo.
python main.py
