@echo off
REM Run the admin roles system migration on Windows

echo 🔄 Running migration: Add admin roles and permissions system...

REM Set the connection string from environment variables
set PGPASSWORD=%POSTGRES_PASSWORD%

psql -h %POSTGRES_HOST% -U %POSTGRES_USER% -d %POSTGRES_DB% -f sql-queries\09-add-admin-roles-system.sql

if %errorlevel% equ 0 (
    echo ✅ Migration completed successfully!
    echo The 'role' and 'permissions' columns have been added to the users table.
) else (
    echo ❌ Migration failed. Please check your database connection.
    exit /b 1
)

pause
