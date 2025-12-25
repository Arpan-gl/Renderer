-- ============================================================================
-- CREATE USERS TABLE FOR CLERK AUTHENTICATION
-- ============================================================================
-- This file creates the main users table compatible with Clerk authentication
-- Clerk handles authentication, so we store Clerk user ID instead of Google ID

-- Drop existing table if needed (use with caution in production!)
-- DROP TABLE IF EXISTS users CASCADE;

-- Create users table
CREATE TABLE IF NOT EXISTS users (
    -- Primary key
    id SERIAL PRIMARY KEY,
    
    -- Clerk authentication fields
    clerk_id VARCHAR(255) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(255),
    image_url TEXT,
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    
    -- Credits system for AI usage
    credits INTEGER DEFAULT 10 NOT NULL,
    
    -- Subscription and billing
    subscription_status VARCHAR(50) DEFAULT 'free' NOT NULL 
        CHECK (subscription_status IN ('free', 'pro')),
    stripe_customer_id VARCHAR(255),
    subscription_id VARCHAR(255),
    subscription_end_date TIMESTAMP WITH TIME ZONE,
    
    -- Constraints
    CONSTRAINT users_email_check CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT users_credits_check CHECK (credits >= 0)
);

-- Create performance indexes
CREATE INDEX IF NOT EXISTS idx_users_clerk_id ON users(clerk_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_subscription_status ON users(subscription_status);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);
CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login);
CREATE INDEX IF NOT EXISTS idx_users_updated_at ON users(updated_at);
CREATE INDEX IF NOT EXISTS idx_users_subscription_created ON users(subscription_status, created_at);
CREATE INDEX IF NOT EXISTS idx_users_activity_subscription ON users(last_login, subscription_status);
CREATE INDEX IF NOT EXISTS idx_users_stripe_customer_id ON users(stripe_customer_id) WHERE stripe_customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_subscription_end_date ON users(subscription_end_date) WHERE subscription_end_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_pro_active ON users(created_at, last_login) WHERE subscription_status = 'pro';
CREATE INDEX IF NOT EXISTS idx_users_free_active ON users(created_at, last_login) WHERE subscription_status = 'free';
CREATE INDEX IF NOT EXISTS idx_users_credits ON users(credits);

-- Add table comments
COMMENT ON TABLE users IS 'Main users table storing Clerk authentication, subscription, and usage data';
COMMENT ON COLUMN users.clerk_id IS 'Clerk user ID - primary identifier from Clerk authentication';

-- Success message
DO $$
BEGIN
    RAISE NOTICE '✅ Users table created successfully with Clerk support';
    RAISE NOTICE '   - Clerk ID field: clerk_id';
    RAISE NOTICE '   - Email field: email (unique)';
    RAISE NOTICE '   - All indexes created';
END $$;

