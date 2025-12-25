# Database Migration - Admin Roles System

The error you're seeing means the database schema is missing the `role` and `permissions` columns needed for the admin system to work.

## Quick Fix - Choose ONE method:

### Option 1: Using Node.js (Recommended - Simplest)
```bash
node run-migration.js
```

### Option 2: Using Windows Batch File
```bash
run-migration.bat
```

### Option 3: Using Shell Script (Linux/Mac)
```bash
bash run-migration.sh
```

### Option 4: Direct PostgreSQL Command
```bash
psql -h your_host -U your_user -d your_db -f sql-queries/09-add-admin-roles-system.sql
```

## What The Migration Does

The migration script `09-add-admin-roles-system.sql` will:

1. ✅ Add `role` column to users table (values: 'user', 'moderator', 'admin')
2. ✅ Add `permissions` column to users table (array of permission strings)
3. ✅ Create an index on the role column for faster queries
4. ✅ Set up admin accounts for configured email addresses:
   - arpang754@gmail.com
   - anumaancs@gmail.com
   - zain@bestsaaskit.com
5. ✅ Create a permissions reference view

## Environment Variables Needed

Make sure these are set in your `.env.local`:
```
DATABASE_URL=postgresql://username:password@host:port/database
POSTGRES_HOST=localhost
POSTGRES_USER=your_user
POSTGRES_PASSWORD=your_password
POSTGRES_DB=your_database
```

## After Running Migration

Once the migration completes successfully:
1. ✅ The error about missing 'role' column will be fixed
2. ✅ Admin role management will work properly
3. ✅ The admin panel will be fully functional
4. ✅ User credit management will work correctly

## Troubleshooting

If you get an error about the column already existing, that's fine! The migration uses `IF NOT EXISTS` so it's safe to run multiple times.

If you get a connection error:
- Check that your PostgreSQL is running
- Verify DATABASE_URL is correct
- Make sure POSTGRES_* environment variables are set
- Test with: `psql -h your_host -U your_user -d your_db -c "SELECT 1"`
