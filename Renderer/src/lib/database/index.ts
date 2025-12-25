/**
 * Database Module - Barrel Export
 *
 * This module provides all database operations for the application.
 * The implementation has been split into smaller, more maintainable modules.
 */

// Connection and Types
export {
  pool,
  closePool,
  type User,
  type CreateUserData,
  type UpdateUserData,
  type DiscountCode,
  type CreateDiscountCodeData,
  type UpdateDiscountCodeData,
  type DiscountValidationResult,
} from './db-connection';

// User Operations
export {
  upsertUser,
  getUserByClerkId,
  getUserByEmail,
  getUserById,
  updateUserLastLogin,
  getAllUsers,
  getUserStats,
  deleteUserById,
  deleteUserByClerkId,
  getRecentUserActivity,
  getUsersByDateRange,
  searchUsers,
  getDetailedUserStats,
  updateUserRole,
  updateUserPermissions,
  grantUserPermission,
  revokeUserPermission,
  getAllAdmins,
  userHasPermission,
} from './db-users';

// Credit Operations
export {
  getUserCredits,
  getUserCreditsById,
  deductCredits,
  addCredits,
  setUserCredits,
  getCreditStats,
} from './db-credits';

// Subscription Operations
export {
  updateUserSubscription,
  getUserByStripeCustomerId,
  getSubscriptionStats,
  hasActiveSubscription,
} from './db-subscriptions';

// Analytics Operations
export { getAnalyticsData, getGrowthMetrics } from './db-analytics';

// Discount Operations
export {
  createDiscountCode,
  getAllDiscountCodes,
  getDiscountCodeById,
  getDiscountCodeByCode,
  updateDiscountCode,
  deleteDiscountCode,
  validateDiscountCode,
  incrementDiscountUsage,
  getDiscountStats,
  getDiscountAnalytics,
} from './db-discounts';
