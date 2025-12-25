# Fix Admin Credits Not Working

## Problem
You're logged in with your admin email (`arpang754@gmail.com`) but credits still show 0 and you can't edit documents.

## Root Cause
The database migration that adds the `role` column and sets you as admin **hasn't been run yet**.

## Solution - Run This Command NOW

```bash
psql "$DATABASE_URL" -f sql-queries/QUICK-ADMIN-SETUP.sql
```

### What This Does
1. ✅ Adds the `role` column to your database (if missing)
2. ✅ Adds the `permissions` column (if missing)  
3. ✅ Sets your email (arpang754@gmail.com) as admin with role = 'admin'
4. ✅ Gives you all admin permissions

## After Running the Command

**The app will automatically:**
- Detect you as admin (email-based check)
- See your `role = 'admin'` in the database
- Give you 100 credits on every refresh
- Display "∞" (unlimited) on your dashboard
- Let you access the admin panel at `/admin/users`

## Step by Step

1. Open a terminal/PowerShell
2. Navigate to your project:
   ```bash
   cd "c:\Users\arpan goyal\Desktop\DocChat"
   ```

3. Run the setup:
   ```bash
   psql "$DATABASE_URL" -f sql-queries/QUICK-ADMIN-SETUP.sql
   ```

4. You should see output like:
   ```
    email          | role  | permissions
   ----------------+-------+----------------------------------------------
    arpang754@gmail.com | admin | {manage_users,...}
   ```

5. Go back to your app and **refresh the page**

6. Credits should now show as **∞** (unlimited)

## If That Doesn't Work

Check that:
1. Your `.env.local` has the correct `DATABASE_URL`
2. You can connect to PostgreSQL: `psql "$DATABASE_URL" -c "SELECT version();"`
3. Your user email in the app exactly matches the email in the SQL command

## Once It Works

The full migration (09-add-admin-roles-system.sql) can be run later without issues:
```bash
psql "$DATABASE_URL" -f sql-queries/09-add-admin-roles-system.sql
```
