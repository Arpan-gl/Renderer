/**
 * Database Module
 *
 * This file re-exports the database module for backwards compatibility.
 * The implementation has been split into smaller, more maintainable modules
 * in the ./database/ directory.
 *
 * @see ./database/index.ts for the main module
 */

// Re-export everything from the modular database system
export * from './database/index';
