-- ============================================================================
-- QUICK ADMIN SETUP - Run this immediately to get admin credits working
-- ============================================================================
-- This file adds the role and permissions columns and sets your admin role
-- Run this FIRST before the full migration if you want admin features immediately

-- 1. Add role and permissions columns to users table (if they don't exist)
ALTER TABLE users
ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'user' NOT NULL
    CHECK (role IN ('user', 'moderator', 'admin')),
ADD COLUMN IF NOT EXISTS permissions TEXT[] DEFAULT ARRAY[]::TEXT[];

-- 2. Create index for role-based queries
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 3. Set your email as admin (replace with your actual email if different)
UPDATE users 
SET role = 'admin', 
    permissions = ARRAY['manage_users', 'delete_users', 'view_analytics', 'manage_system', 'manage_discounts', 'manage_moderators']
WHERE email = 'arpang754@gmail.com';

-- 4. Set other admin emails
UPDATE users 
SET role = 'admin', 
    permissions = ARRAY['manage_users', 'delete_users', 'view_analytics', 'manage_system', 'manage_discounts', 'manage_moderators']
WHERE email IN ('anumaancs@gmail.com', 'zain@bestsaaskit.com');

-- 5. Verify admin was set (check the output)
SELECT email, role, permissions FROM users WHERE role = 'admin';
