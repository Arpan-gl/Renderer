#!/bin/bash

# Setup Admin Panel and Role Management System
# This script helps set up the admin roles and permissions system

echo "================================================"
echo "DocChat Admin System Setup"
echo "================================================"
echo ""

# Check if .env.local exists
if [ ! -f .env.local ]; then
    echo "❌ Error: .env.local file not found"
    echo "Please create .env.local with your DATABASE_URL"
    exit 1
fi

echo "📋 Admin System Setup Steps:"
echo ""
echo "1. Running database migration..."
echo ""

# Check if psql is available
if ! command -v psql &> /dev/null; then
    echo "❌ Error: psql not found. Please install PostgreSQL client."
    exit 1
fi

# Extract DATABASE_URL from .env.local
DATABASE_URL=$(grep DATABASE_URL .env.local | cut -d '=' -f 2- | tr -d '"')

if [ -z "$DATABASE_URL" ]; then
    echo "❌ Error: DATABASE_URL not found in .env.local"
    exit 1
fi

echo "Using DATABASE_URL: $DATABASE_URL"
echo ""

# Run the migration
psql "$DATABASE_URL" -f sql-queries/09-add-admin-roles-system.sql

if [ $? -ne 0 ]; then
    echo ""
    echo "❌ Migration failed!"
    echo "Please ensure:"
    echo "  - DATABASE_URL is correct"
    echo "  - PostgreSQL database is running"
    echo "  - You have write permissions"
    exit 1
fi

echo ""
echo "✅ Database migration completed!"
echo ""
echo "2. Admin Configuration:"
echo ""
echo "Default admin email: arpang754@gmail.com"
echo ""
echo "To add more admins, edit: src/lib/admin-config.ts"
echo ""
echo "================================================"
echo "✅ Setup Complete!"
echo "================================================"
echo ""
echo "Next steps:"
echo "1. Run: npm run dev"
echo "2. Log in with arpang754@gmail.com"
echo "3. Go to /admin/users to manage users"
echo ""
