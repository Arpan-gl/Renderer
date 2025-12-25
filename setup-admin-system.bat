@echo off
REM Setup Admin Panel and Role Management System
REM This script helps set up the admin roles and permissions system

echo.
echo ================================================
echo DocChat Admin System Setup
echo ================================================
echo.

REM Check if .env.local exists
if not exist .env.local (
    echo Error: .env.local file not found
    echo Please create .env.local with your DATABASE_URL
    exit /b 1
)

echo Admin System Setup Steps:
echo.
echo 1. Running database migration...
echo.

REM Extract DATABASE_URL from .env.local (simplified - manual step)
echo Please ensure you have DATABASE_URL set in your .env.local file
echo.

REM Run the migration using the default PostgreSQL connection
REM Note: This requires psql to be in PATH or you need to provide full path
psql -d postgres < sql-queries\09-add-admin-roles-system.sql

if errorlevel 1 (
    echo.
    echo Migration may have failed!
    echo Please ensure:
    echo  - DATABASE_URL is correct
    echo  - PostgreSQL database is running
    echo  - You have write permissions
    echo.
    echo Alternative: Run manually using psql:
    echo   psql "your_database_url" -f sql-queries\09-add-admin-roles-system.sql
    exit /b 1
)

echo.
echo ================================================
echo Setup Complete!
echo ================================================
echo.
echo Next steps:
echo 1. Run: npm run dev
echo 2. Log in with arpang754@gmail.com
echo 3. Go to /admin/users to manage users
echo.
pause
