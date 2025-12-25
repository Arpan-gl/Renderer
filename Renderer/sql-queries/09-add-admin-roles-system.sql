-- ============================================================================
-- ADD ADMIN ROLES AND PERMISSIONS SYSTEM
-- ============================================================================
-- This migration adds user roles and permissions support to the users table

-- 1. Add role and permissions columns to users table
ALTER TABLE users
ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'user' NOT NULL
    CHECK (role IN ('user', 'moderator', 'admin')),
ADD COLUMN IF NOT EXISTS permissions TEXT[] DEFAULT ARRAY[]::TEXT[];

-- 2. Create indexes for role-based queries
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 3. Add comments for documentation
COMMENT ON COLUMN users.role IS 'User role: user (default), moderator, or admin';
COMMENT ON COLUMN users.permissions IS 'Array of permission strings that user has (e.g., manage_users, view_analytics, manage_discounts)';

-- 4. Define permission constants as a view for easy reference
CREATE OR REPLACE VIEW admin_permissions AS
SELECT 'manage_users'::TEXT as permission UNION ALL
SELECT 'delete_users'::TEXT UNION ALL
SELECT 'view_analytics'::TEXT UNION ALL
SELECT 'manage_system'::TEXT UNION ALL
SELECT 'manage_discounts'::TEXT UNION ALL
SELECT 'manage_moderators'::TEXT;

-- 5. Update the default admin users (all configured admins)
UPDATE users 
SET role = 'admin', 
    permissions = ARRAY['manage_users', 'delete_users', 'view_analytics', 'manage_system', 'manage_discounts', 'manage_moderators']
WHERE email IN ('arpang754@gmail.com', 'anumaancs@gmail.com', 'zain@bestsaaskit.com');

-- 6. Display success message
DO $$
BEGIN
    RAISE NOTICE '✅ Admin roles and permissions system added successfully!';
    RAISE NOTICE '📊 Added columns: role, permissions';
    RAISE NOTICE '🔐 Permissions available: manage_users, delete_users, view_analytics, manage_system, manage_discounts, manage_moderators';
    RAISE NOTICE '👤 Default admin set: arpang754@gmail.com';
    RAISE NOTICE '';
END $$;
