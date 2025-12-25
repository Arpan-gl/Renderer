#!/bin/bash
# Run the admin roles system migration

echo "🔄 Running migration: Add admin roles and permissions system..."

PGPASSWORD="$POSTGRES_PASSWORD" psql \
  -h "$POSTGRES_HOST" \
  -U "$POSTGRES_USER" \
  -d "$POSTGRES_DB" \
  -f sql-queries/09-add-admin-roles-system.sql

if [ $? -eq 0 ]; then
    echo "✅ Migration completed successfully!"
    echo "The 'role' and 'permissions' columns have been added to the users table."
else
    echo "❌ Migration failed. Please check your database connection."
    exit 1
fi
