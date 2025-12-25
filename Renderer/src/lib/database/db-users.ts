/**
 * User Database Operations
 */
import { pool, User, CreateUserData } from './db-connection';

// Create or update user on login
export async function upsertUser(userData: CreateUserData): Promise<User> {
  const client = await pool.connect();

  try {
    // First, try to find existing user by clerk_id or email
    const existingQuery = `
      SELECT * FROM users WHERE clerk_id = $1 OR email = $2 LIMIT 1
    `;
    const existingResult = await client.query(existingQuery, [
      userData.clerk_id,
      userData.email,
    ]);

    if (existingResult.rows.length > 0) {
      // User exists - update them
      const updateQuery = `
        UPDATE users SET
          clerk_id = $1,
          email = $2,
          name = COALESCE($3, name),
          image_url = COALESCE($4, image_url),
          last_login = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
        WHERE clerk_id = $1 OR email = $2
        RETURNING *
      `;
      const updateResult = await client.query(updateQuery, [
        userData.clerk_id,
        userData.email,
        userData.name || null,
        userData.image_url || null,
      ]);
      return updateResult.rows[0] as User;
    } else {
      // New user - insert
      const insertQuery = `
        INSERT INTO users (clerk_id, email, name, image_url, last_login)
        VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
        RETURNING *
      `;
      const insertResult = await client.query(insertQuery, [
        userData.clerk_id,
        userData.email,
        userData.name || null,
        userData.image_url || null,
      ]);
      return insertResult.rows[0] as User;
    }
  } finally {
    client.release();
  }
}

// Get user by Clerk ID
export async function getUserByClerkId(clerkId: string): Promise<User | null> {
  const client = await pool.connect();

  try {
    const query = 'SELECT * FROM users WHERE clerk_id = $1';
    const result = await client.query(query, [clerkId]);

    return (result.rows[0] as User) || null;
  } finally {
    client.release();
  }
}

// Get user by email
export async function getUserByEmail(email: string): Promise<User | null> {
  const client = await pool.connect();

  try {
    const query = 'SELECT * FROM users WHERE email = $1';
    const result = await client.query(query, [email]);

    return (result.rows[0] as User) || null;
  } finally {
    client.release();
  }
}

// Get user by ID
export async function getUserById(id: number): Promise<User | null> {
  const client = await pool.connect();

  try {
    const query = 'SELECT * FROM users WHERE id = $1';
    const result = await client.query(query, [id]);

    return (result.rows[0] as User) || null;
  } finally {
    client.release();
  }
}

// Update user's last login
export async function updateUserLastLogin(clerkId: string): Promise<void> {
  const client = await pool.connect();

  try {
    const query = `
      UPDATE users 
      SET last_login = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE clerk_id = $1
    `;
    await client.query(query, [clerkId]);
  } finally {
    client.release();
  }
}

// Get all users (for admin purposes)
export async function getAllUsers(): Promise<User[]> {
  const client = await pool.connect();

  try {
    const query = 'SELECT * FROM users ORDER BY created_at DESC';
    const result = await client.query(query);

    return result.rows as User[];
  } finally {
    client.release();
  }
}

// Get user statistics
export async function getUserStats() {
  const client = await pool.connect();

  try {
    const queries = await Promise.all([
      client.query('SELECT COUNT(*) as total_users FROM users'),
      client.query(
        'SELECT COUNT(*) as active_today FROM users WHERE last_login >= CURRENT_DATE'
      ),
      client.query(
        "SELECT COUNT(*) as new_this_week FROM users WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'"
      ),
      client.query(
        "SELECT COUNT(*) as new_this_month FROM users WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'"
      ),
    ]);

    return {
      totalUsers: parseInt(queries[0].rows[0].total_users),
      activeToday: parseInt(queries[1].rows[0].active_today),
      newThisWeek: parseInt(queries[2].rows[0].new_this_week),
      newThisMonth: parseInt(queries[3].rows[0].new_this_month),
    };
  } finally {
    client.release();
  }
}

// Delete user by ID (admin only)
export async function deleteUserById(userId: number): Promise<boolean> {
  const client = await pool.connect();

  try {
    const query = 'DELETE FROM users WHERE id = $1';
    const result = await client.query(query, [userId]);

    return (result.rowCount ?? 0) > 0;
  } finally {
    client.release();
  }
}

// Delete user by Clerk ID (admin only)
export async function deleteUserByClerkId(clerkId: string): Promise<boolean> {
  const client = await pool.connect();

  try {
    const query = 'DELETE FROM users WHERE clerk_id = $1';
    const result = await client.query(query, [clerkId]);

    return (result.rowCount ?? 0) > 0;
  } finally {
    client.release();
  }
}

// Get recent user activity (admin only)
export async function getRecentUserActivity(limit: number = 50): Promise<User[]> {
  const client = await pool.connect();

  try {
    const query = 'SELECT * FROM users ORDER BY last_login DESC LIMIT $1';
    const result = await client.query(query, [limit]);

    return result.rows as User[];
  } finally {
    client.release();
  }
}

// Get users by date range (admin only)
export async function getUsersByDateRange(
  startDate: Date,
  endDate: Date
): Promise<User[]> {
  const client = await pool.connect();

  try {
    const query = `
      SELECT * FROM users
      WHERE created_at >= $1 AND created_at <= $2
      ORDER BY created_at DESC
    `;
    const result = await client.query(query, [startDate, endDate]);

    return result.rows as User[];
  } finally {
    client.release();
  }
}

// Search users by email or name (admin only)
export async function searchUsers(searchTerm: string): Promise<User[]> {
  const client = await pool.connect();

  try {
    const query = `
      SELECT * FROM users
      WHERE email ILIKE $1 OR name ILIKE $1
      ORDER BY created_at DESC
    `;
    const result = await client.query(query, [`%${searchTerm}%`]);

    return result.rows as User[];
  } finally {
    client.release();
  }
}

// Get detailed user statistics (admin only)
export async function getDetailedUserStats() {
  const client = await pool.connect();

  try {
    const queries = await Promise.all([
      client.query('SELECT COUNT(*) as total_users FROM users'),
      client.query(
        'SELECT COUNT(*) as active_today FROM users WHERE last_login >= CURRENT_DATE'
      ),
      client.query(
        "SELECT COUNT(*) as active_week FROM users WHERE last_login >= CURRENT_DATE - INTERVAL '7 days'"
      ),
      client.query(
        "SELECT COUNT(*) as active_month FROM users WHERE last_login >= CURRENT_DATE - INTERVAL '30 days'"
      ),
      client.query(
        'SELECT COUNT(*) as new_today FROM users WHERE created_at >= CURRENT_DATE'
      ),
      client.query(
        "SELECT COUNT(*) as new_week FROM users WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'"
      ),
      client.query(
        "SELECT COUNT(*) as new_month FROM users WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'"
      ),
      client.query(`
        SELECT DATE(created_at) as date, COUNT(*) as count
        FROM users
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY DATE(created_at)
        ORDER BY date DESC
      `),
    ]);

    return {
      totalUsers: parseInt(queries[0].rows[0].total_users),
      activeToday: parseInt(queries[1].rows[0].active_today),
      activeThisWeek: parseInt(queries[2].rows[0].active_week),
      activeThisMonth: parseInt(queries[3].rows[0].active_month),
      newToday: parseInt(queries[4].rows[0].new_today),
      newThisWeek: parseInt(queries[5].rows[0].new_week),
      newThisMonth: parseInt(queries[6].rows[0].new_month),
      dailySignups: queries[7].rows,
    };
  } finally {
    client.release();
  }
}

// Update user role
export async function updateUserRole(
  userId: number,
  role: 'user' | 'moderator' | 'admin'
): Promise<User> {
  const client = await pool.connect();

  try {
    const query = `
      UPDATE users 
      SET role = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING *
    `;
    const result = await client.query(query, [role, userId]);

    if (result.rows.length === 0) {
      throw new Error(`User with id ${userId} not found`);
    }

    return result.rows[0] as User;
  } finally {
    client.release();
  }
}

// Update user permissions
export async function updateUserPermissions(
  userId: number,
  permissions: string[]
): Promise<User> {
  const client = await pool.connect();

  try {
    const query = `
      UPDATE users 
      SET permissions = $1, updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING *
    `;
    const result = await client.query(query, [permissions, userId]);

    if (result.rows.length === 0) {
      throw new Error(`User with id ${userId} not found`);
    }

    return result.rows[0] as User;
  } finally {
    client.release();
  }
}

// Grant permission to user
export async function grantUserPermission(
  userId: number,
  permission: string
): Promise<User> {
  const client = await pool.connect();

  try {
    const query = `
      UPDATE users 
      SET permissions = array_append(permissions, $1), updated_at = CURRENT_TIMESTAMP
      WHERE id = $2 AND NOT permissions @> ARRAY[$1]::TEXT[]
      RETURNING *
    `;
    const result = await client.query(query, [permission, userId]);

    if (result.rows.length === 0) {
      // User doesn't exist or already has permission
      const getUserQuery = 'SELECT * FROM users WHERE id = $1';
      const userResult = await client.query(getUserQuery, [userId]);
      if (userResult.rows.length === 0) {
        throw new Error(`User with id ${userId} not found`);
      }
      return userResult.rows[0] as User;
    }

    return result.rows[0] as User;
  } finally {
    client.release();
  }
}

// Revoke permission from user
export async function revokeUserPermission(
  userId: number,
  permission: string
): Promise<User> {
  const client = await pool.connect();

  try {
    const query = `
      UPDATE users 
      SET permissions = array_remove(permissions, $1), updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING *
    `;
    const result = await client.query(query, [permission, userId]);

    if (result.rows.length === 0) {
      throw new Error(`User with id ${userId} not found`);
    }

    return result.rows[0] as User;
  } finally {
    client.release();
  }
}

// Get all admins
export async function getAllAdmins(): Promise<User[]> {
  const client = await pool.connect();

  try {
    const query = `
      SELECT * FROM users 
      WHERE role = 'admin' 
      ORDER BY created_at DESC
    `;
    const result = await client.query(query);

    return result.rows as User[];
  } finally {
    client.release();
  }
}

// Check if user has specific permission
export async function userHasPermission(
  userId: number,
  permission: string
): Promise<boolean> {
  const client = await pool.connect();

  try {
    const query = `
      SELECT permissions @> ARRAY[$1]::TEXT[] as has_permission
      FROM users 
      WHERE id = $2
    `;
    const result = await client.query(query, [permission, userId]);

    if (result.rows.length === 0) {
      return false;
    }

    return result.rows[0].has_permission as boolean;
  } finally {
    client.release();
  }
}
