/**
 * Database Connection and Types
 */
import { Pool } from 'pg';

// Create a connection pool
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost')
    ? false
    : { rejectUnauthorized: false },
});

// User interfaces
export interface User {
  id: number;
  clerk_id: string;
  email: string;
  name?: string;
  image_url?: string;
  created_at: Date;
  updated_at: Date;
  last_login: Date;
  credits: number;
  subscription_status: string;
  stripe_customer_id?: string;
  subscription_id?: string;
  subscription_end_date?: Date;
  role: 'user' | 'moderator' | 'admin';
  permissions: string[];
}

export interface CreateUserData {
  clerk_id: string;
  email: string;
  name?: string;
  image_url?: string;
}

export interface UpdateUserData {
  name?: string;
  image_url?: string;
  last_login?: Date;
}

// Discount Code Interfaces
export interface DiscountCode {
  id: number;
  code: string;
  stripe_coupon_id?: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  max_uses?: number;
  current_uses: number;
  expires_at?: Date;
  is_active: boolean;
  created_by?: number;
  created_at: Date;
  updated_at: Date;
}

export interface CreateDiscountCodeData {
  code: string;
  stripe_coupon_id?: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  max_uses?: number;
  expires_at?: Date | null;
  created_by?: number | null;
}

export interface UpdateDiscountCodeData {
  code?: string;
  discount_type?: 'percentage' | 'fixed';
  discount_value?: number;
  max_uses?: number;
  expires_at?: Date | null;
  is_active?: boolean;
}

export interface DiscountValidationResult {
  is_valid: boolean;
  discount_id?: number;
  discount_type?: 'percentage' | 'fixed';
  discount_value?: number;
  error_message?: string;
}

// Close the pool (for cleanup)
export async function closePool(): Promise<void> {
  await pool.end();
}
