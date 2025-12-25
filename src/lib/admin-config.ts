// Admin configuration - Loaded from environment variables
const envAdminEmails = process.env.ADMIN_EMAILS || '';
const adminEmailsList = envAdminEmails
  .split(',')
  .map((email) => email.trim())
  .filter((email) => email.length > 0);

export const ADMIN_EMAILS = adminEmailsList as unknown as readonly string[];

export type AdminEmail = typeof ADMIN_EMAILS[number];

// Check if an email is an admin email
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email as AdminEmail);
}

// Available permissions that can be granted to users
export const AVAILABLE_PERMISSIONS = [
  'manage_users',
  'delete_users',
  'view_analytics',
  'manage_system',
  'manage_discounts',
  'manage_moderators',
] as const;

export type Permission = typeof AVAILABLE_PERMISSIONS[number];

// Admin permissions (deprecated - kept for backwards compatibility)
export const ADMIN_PERMISSIONS = {
  VIEW_USERS: 'manage_users',
  DELETE_USERS: 'delete_users',
  VIEW_ANALYTICS: 'view_analytics',
  MANAGE_SYSTEM: 'manage_system',
  MANAGE_DISCOUNTS: 'manage_discounts',
} as const;

export type AdminPermission = typeof ADMIN_PERMISSIONS[keyof typeof ADMIN_PERMISSIONS];

// Get admin permissions for an email (all admins have all permissions for now)
export function getAdminPermissions(email: string | null | undefined): AdminPermission[] {
  if (!isAdminEmail(email)) return [];
  
  return Object.values(ADMIN_PERMISSIONS);
}

// Check if admin has specific permission
export function hasAdminPermission(
  email: string | null | undefined, 
  permission: AdminPermission
): boolean {
  const permissions = getAdminPermissions(email);
  return permissions.includes(permission);
}

// Permission descriptions for UI
export const PERMISSION_DESCRIPTIONS: Record<Permission, { label: string; description: string }> = {
  'manage_users': {
    label: 'Manage Users',
    description: 'Can view and manage all users'
  },
  'delete_users': {
    label: 'Delete Users',
    description: 'Can delete user accounts'
  },
  'view_analytics': {
    label: 'View Analytics',
    description: 'Can access analytics dashboard'
  },
  'manage_system': {
    label: 'Manage System',
    description: 'Can manage system settings and configuration'
  },
  'manage_discounts': {
    label: 'Manage Discounts',
    description: 'Can create and manage discount codes'
  },
  'manage_moderators': {
    label: 'Manage Moderators',
    description: 'Can promote users to moderator or admin role'
  }
};
