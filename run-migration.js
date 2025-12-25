#!/usr/bin/env node
/**
 * Database Migration Runner - Add Admin Roles System
 * 
 * This script runs the migration to add role and permissions columns to the users table.
 * It requires the DATABASE_URL environment variable to be set.
 */

const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

// Get database URL from environment
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('❌ Error: DATABASE_URL environment variable is not set');
  console.error('Please set DATABASE_URL in your .env.local file');
  process.exit(1);
}

const pool = new Pool({
  connectionString: databaseUrl,
});

async function runMigration() {
  const client = await pool.connect();
  
  try {
    console.log('🔄 Running migration: Add admin roles and permissions system...\n');
    
    // Read the migration SQL file
    const migrationPath = path.join(__dirname, 'sql-queries', '09-add-admin-roles-system.sql');
    const migrationSQL = fs.readFileSync(migrationPath, 'utf-8');
    
    // Execute the migration
    await client.query(migrationSQL);
    
    console.log('\n✅ Migration completed successfully!');
    console.log('📊 Added columns: role, permissions');
    console.log('🔐 Permissions available: manage_users, delete_users, view_analytics, manage_system, manage_discounts, manage_moderators');
    console.log('👤 Default admin emails configured: arpang754@gmail.com, anumaancs@gmail.com, zain@bestsaaskit.com\n');
    
    // Verify the migration
    const verifyQuery = `
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'users' 
      AND column_name IN ('role', 'permissions');
    `;
    const result = await client.query(verifyQuery);
    
    if (result.rows.length === 2) {
      console.log('✓ Verified: Both role and permissions columns exist in users table');
    } else {
      console.log('⚠ Warning: Could not verify all columns');
    }
    
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    if (error.code === '42701') {
      console.error('   Column might already exist. This is OK - the migration uses IF NOT EXISTS.');
    }
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
