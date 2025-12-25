#!/bin/bash

echo "========================================"
echo "  RAG Database Setup Script"
echo "========================================"
echo ""
echo "This script will set up the RAG tables in your database."
echo ""
echo "Make sure you have:"
echo "  1. PostgreSQL installed and accessible"
echo "  2. Your DATABASE_URL configured in .env"
echo ""

read -p "Press Enter to continue..."

echo ""
echo "Please enter your database connection details:"
echo ""

read -p "Host (default: localhost): " DB_HOST
DB_HOST=${DB_HOST:-localhost}

read -p "Port (default: 5432): " DB_PORT
DB_PORT=${DB_PORT:-5432}

read -p "Database name: " DB_NAME
if [ -z "$DB_NAME" ]; then
    echo "ERROR: Database name is required!"
    exit 1
fi

read -p "Username: " DB_USER
if [ -z "$DB_USER" ]; then
    echo "ERROR: Username is required!"
    exit 1
fi

read -sp "Password: " DB_PASSWORD
echo ""

echo ""
echo "Connecting to database and running setup script..."
echo ""

export PGPASSWORD="$DB_PASSWORD"
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f 08-setup-rag.sql

if [ $? -ne 0 ]; then
    echo ""
    echo "ERROR: Failed to run setup script."
    echo ""
    echo "Alternative: You can run the SQL file manually using:"
    echo "  psql -d $DB_NAME -f 08-setup-rag.sql"
    echo ""
    exit 1
fi

echo ""
echo "========================================"
echo "  RAG Database Setup Complete!"
echo "========================================"
echo ""
echo "The following tables have been created:"
echo "  - documents"
echo "  - latex_chunks"
echo ""
echo "Extensions enabled:"
echo "  - vector (pgvector)"
echo ""

