@echo off
echo ========================================
echo   RAG Database Setup Script
echo ========================================
echo.
echo This script will set up the RAG tables in your database.
echo.
echo Make sure you have:
echo   1. PostgreSQL installed and accessible
echo   2. Your DATABASE_URL configured in .env
echo.
pause

echo.
echo Running SQL setup script...
echo.

REM Try to extract database connection info from DATABASE_URL if available
REM Otherwise, prompt user for connection details

echo Please enter your database connection details:
echo.
set /p DB_HOST="Host (default: localhost): "
if "%DB_HOST%"=="" set DB_HOST=localhost

set /p DB_PORT="Port (default: 5432): "
if "%DB_PORT%"=="" set DB_PORT=5432

set /p DB_NAME="Database name: "
if "%DB_NAME%"=="" (
    echo ERROR: Database name is required!
    pause
    exit /b 1
)

set /p DB_USER="Username: "
if "%DB_USER%"=="" (
    echo ERROR: Username is required!
    pause
    exit /b 1
)

set /p DB_PASSWORD="Password: "

echo.
echo Connecting to database and running setup script...
echo.

if "%DB_PASSWORD%"=="" (
    psql -h %DB_HOST% -p %DB_PORT% -U %DB_USER% -d %DB_NAME% -f 08-setup-rag.sql
) else (
    set PGPASSWORD=%DB_PASSWORD%
    psql -h %DB_HOST% -p %DB_PORT% -U %DB_USER% -d %DB_NAME% -f 08-setup-rag.sql
)

if errorlevel 1 (
    echo.
    echo ERROR: Failed to run setup script.
    echo.
    echo Alternative: You can run the SQL file manually using:
    echo   psql -d %DB_NAME% -f 08-setup-rag.sql
    echo.
    pause
    exit /b 1
)

echo.
echo ========================================
echo   RAG Database Setup Complete!
echo ========================================
echo.
echo The following tables have been created:
echo   - documents
echo   - latex_chunks
echo.
echo Extensions enabled:
echo   - vector (pgvector)
echo.
pause

