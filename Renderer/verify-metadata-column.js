#!/usr/bin/env node
/**
 * Verify Metadata Column Exists
 * 
 * This script checks if the metadata JSONB column exists in the documents table.
 * Run this before testing logo embedding to ensure database schema is ready.
 */

const { Pool } = require('pg');

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('❌ DATABASE_URL not set. Please configure in .env.local');
  process.exit(1);
}

const pool = new Pool({
  connectionString: databaseUrl,
});

async function verifyMetadataColumn() {
  const client = await pool.connect();
  
  try {
    console.log('🔍 Checking for metadata column in documents table...\n');
    
    // Check if metadata column exists
    const result = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'documents' 
      AND column_name = 'metadata';
    `);
    
    if (result.rows.length > 0) {
      const column = result.rows[0];
      console.log('✅ Metadata column found!');
      console.log(`   Column Name: ${column.column_name}`);
      console.log(`   Data Type: ${column.data_type}`);
      console.log('\n✨ Database is ready for logo embedding feature!');
    } else {
      console.log('⚠️  Metadata column NOT found');
      console.log('\nRun the migration to add metadata support:');
      console.log('   node verify-metadata-column.js --migrate');
      
      // If --migrate flag, add the column
      if (process.argv.includes('--migrate')) {
        console.log('\n🔄 Adding metadata column...');
        
        await client.query(`
          ALTER TABLE documents 
          ADD COLUMN IF NOT EXISTS metadata JSONB;
        `);
        
        console.log('✅ Metadata column added successfully!');
      }
    }
    
    // Show sample documents
    const docs = await client.query(`
      SELECT id, title, document_type, metadata 
      FROM documents 
      LIMIT 3;
    `);
    
    if (docs.rows.length > 0) {
      console.log('\n📄 Sample Documents:');
      docs.rows.forEach((doc, idx) => {
        console.log(`   ${idx + 1}. "${doc.title}" (${doc.document_type})`);
        if (doc.metadata) {
          console.log(`      ✅ Has metadata: ${Object.keys(doc.metadata).join(', ')}`);
        } else {
          console.log(`      ⚠️  No metadata yet`);
        }
      });
    }
    
  } catch (error) {
    console.error('❌ Error checking metadata column:');
    console.error(error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

verifyMetadataColumn();
