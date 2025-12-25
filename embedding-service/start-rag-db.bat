@echo off
echo ========================================
echo   RAG Database - Docker Setup
echo ========================================
echo.

REM Check if Docker is running
docker info >nul 2>&1
if errorlevel 1 (
    echo ERROR: Docker is not running. Please start Docker Desktop first.
    pause
    exit /b 1
)

echo Starting RAG PostgreSQL database with pgvector...
echo.

docker-compose up -d

if errorlevel 1 (
    echo ERROR: Failed to start Docker containers.
    pause
    exit /b 1
)

echo.
echo ========================================
echo   RAG Database Started Successfully!
echo ========================================
echo.
echo Connection details:
echo   Host:     localhost
echo   Port:     5433
echo   Database: rag_database
echo   User:     rag_user
echo   Password: rag_password_change_me
echo.
echo Connection string for .env:
echo   RAG_DATABASE_URL=postgresql://rag_user:rag_password_change_me@localhost:5433/rag_database
echo.
echo To stop the database:
echo   docker-compose down
echo.
echo To view logs:
echo   docker-compose logs -f
echo.
pause
