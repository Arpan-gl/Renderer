/**
 * Credit Management Database Operations
 */
import { pool } from './db-connection';

// Get user credits by Clerk ID (returns 100 for admins once migration is run)
export async function getUserCredits(clerkId: string): Promise<number> {
  const client = await pool.connect();

  try {
    // Try to get credits with role (after migration)
    try {
      const query = 'SELECT credits, role FROM users WHERE clerk_id = $1';
      const result = await client.query(query, [clerkId]);

      if (result.rows.length === 0) {
        return 0;
      }

      // Admins always have 100 credits
      if (result.rows[0].role === 'admin') {
        return 100;
      }

      return result.rows[0]?.credits || 0;
    } catch (error: any) {
      // Fallback if role column doesn't exist yet (before migration)
      if (error.code === '42703' && error.message.includes('role')) {
        const query = 'SELECT credits FROM users WHERE clerk_id = $1';
        const result = await client.query(query, [clerkId]);
        return result.rows[0]?.credits || 0;
      }
      throw error;
    }
  } finally {
    client.release();
  }
}

// Deduct credits from user (for AI chat usage)
// Admins are not charged (have unlimited credits) - once migration is run
export async function deductCredits(
  clerkId: string,
  amount: number = 1
): Promise<{ success: boolean; newBalance: number }> {
  const client = await pool.connect();

  try {
    // Try to check if user is admin first (after migration)
    let isAdmin = false;
    try {
      const roleQuery = 'SELECT role FROM users WHERE clerk_id = $1';
      const roleResult = await client.query(roleQuery, [clerkId]);
      
      if (roleResult.rows.length === 0) {
        return { success: false, newBalance: 0 };
      }

      // Admins are never charged - they have unlimited credits
      if (roleResult.rows[0].role === 'admin') {
        return { success: true, newBalance: 100 };
      }
    } catch (error: any) {
      // Fallback if role column doesn't exist yet (before migration)
      // isAdmin will be false, proceed with normal deduction
      if (error.code !== '42703') {
        throw error;
      }
    }

    await client.query('BEGIN');

    // Get current credits
    const currentResult = await client.query(
      'SELECT credits FROM users WHERE clerk_id = $1',
      [clerkId]
    );
    const currentCredits = currentResult.rows[0]?.credits || 0;

    if (currentCredits < amount) {
      await client.query('ROLLBACK');
      return { success: false, newBalance: currentCredits };
    }

    // Deduct credits
    const newBalance = currentCredits - amount;
    await client.query(
      'UPDATE users SET credits = $1, updated_at = CURRENT_TIMESTAMP WHERE clerk_id = $2',
      [newBalance, clerkId]
    );

    await client.query('COMMIT');
    return { success: true, newBalance };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Add credits to user (admin function)
export async function addCredits(
  userId: number,
  amount: number
): Promise<{ success: boolean; newBalance: number }> {
  const client = await pool.connect();

  try {
    const query = `
      UPDATE users
      SET credits = credits + $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING credits
    `;
    const result = await client.query(query, [amount, userId]);

    if (result.rows.length === 0) {
      return { success: false, newBalance: 0 };
    }

    return { success: true, newBalance: result.rows[0].credits };
  } finally {
    client.release();
  }
}

// Set user credits (admin function)
export async function setUserCredits(
  userId: number,
  credits: number
): Promise<{ success: boolean; newBalance: number }> {
  const client = await pool.connect();

  try {
    const query = `
      UPDATE users
      SET credits = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING credits
    `;
    const result = await client.query(query, [credits, userId]);

    if (result.rows.length === 0) {
      return { success: false, newBalance: 0 };
    }

    return { success: true, newBalance: result.rows[0].credits };
  } finally {
    client.release();
  }
}

// Get user credits by User ID (returns 100 for admins once migration is run)
export async function getUserCreditsById(userId: number): Promise<number> {
  const client = await pool.connect();

  try {
    // Try to get credits with role (after migration)
    try {
      const query = 'SELECT credits, role FROM users WHERE id = $1';
      const result = await client.query(query, [userId]);

      if (result.rows.length === 0) {
        return 0;
      }

      // Admins always have 100 credits
      if (result.rows[0].role === 'admin') {
        return 100;
      }

      return result.rows[0]?.credits || 0;
    } catch (error: any) {
      // Fallback if role column doesn't exist yet (before migration)
      if (error.code === '42703' && error.message.includes('role')) {
        const query = 'SELECT credits FROM users WHERE id = $1';
        const result = await client.query(query, [userId]);
        return result.rows[0]?.credits || 0;
      }
      throw error;
    }
  } finally {
    client.release();
  }
}

// Get credit statistics (admin function)
export async function getCreditStats() {
  const client = await pool.connect();

  try {
    const queries = await Promise.all([
      client.query('SELECT AVG(credits) as avg_credits FROM users'),
      client.query('SELECT SUM(credits) as total_credits FROM users'),
      client.query(
        'SELECT COUNT(*) as users_with_zero_credits FROM users WHERE credits = 0'
      ),
      client.query(
        'SELECT COUNT(*) as users_with_low_credits FROM users WHERE credits <= 5'
      ),
      client.query('SELECT MAX(credits) as max_credits FROM users'),
      client.query('SELECT MIN(credits) as min_credits FROM users'),
    ]);

    return {
      averageCredits: Math.round(
        parseFloat(queries[0].rows[0].avg_credits) || 0
      ),
      totalCredits: parseInt(queries[1].rows[0].total_credits) || 0,
      usersWithZeroCredits:
        parseInt(queries[2].rows[0].users_with_zero_credits) || 0,
      usersWithLowCredits:
        parseInt(queries[3].rows[0].users_with_low_credits) || 0,
      maxCredits: parseInt(queries[4].rows[0].max_credits) || 0,
      minCredits: parseInt(queries[5].rows[0].min_credits) || 0,
    };
  } finally {
    client.release();
  }
}
