#!/usr/bin/env node
/**
 * Admin Setup Script
 * Runs the admin setup SQL to configure your admin role and unlimited credits
 */

const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

async function setupAdmin() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes('localhost')
      ? false
      : { rejectUnauthorized: false },
  });

  try {
    console.log('🔐 Starting admin setup...\n');

    // Read the SQL file
    const sqlPath = path.join(__dirname, 'sql-queries', 'QUICK-ADMIN-SETUP.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    // Split by semicolon and filter empty statements
    const statements = sql
      .split(';')
      .map(s => s.trim())
      .filter(s => s && !s.startsWith('--'));

    // Execute each statement
    for (const statement of statements) {
      console.log(`⏳ Executing: ${statement.substring(0, 50)}...`);
      
      try {
        const result = await pool.query(statement);
        
        // If it's a SELECT, show the results
        if (statement.trim().toUpperCase().startsWith('SELECT')) {
          console.log('✅ Query results:');
          if (result.rows.length > 0) {
            console.table(result.rows);
          } else {
            console.log('   (No rows found)');
          }
        } else {
          console.log(`✅ Success (${result.rowCount || 'done'})\n`);
        }
      } catch (error: any) {
        // Ignore "already exists" errors
        if (error.code === '42701' || error.message.includes('already exists')) {
          console.log('ℹ️  Already exists (skipped)\n');
        } else {
          throw error;
        }
      }
    }

    console.log('\n✨ Admin setup completed successfully!');
    console.log('📝 Your email (arpang754@gmail.com) is now set as admin');
    console.log('💡 Refresh your app to see unlimited credits (∞)\n');

  } catch (error: any) {
    console.error('❌ Error during admin setup:');
    console.error(error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

setupAdmin();
