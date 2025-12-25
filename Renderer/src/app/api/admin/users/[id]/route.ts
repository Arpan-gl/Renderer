import { NextRequest, NextResponse } from 'next/server';
import { checkAdminAccess } from '@/lib/admin-auth';
import {
  deleteUserById,
  getUserById,
  updateUserRole,
  updateUserPermissions,
  grantUserPermission,
  revokeUserPermission,
} from '@/lib/database';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Check admin access
    const { isAdmin } = await checkAdminAccess();
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized - Admin access required' },
        { status: 403 }
      );
    }

    const resolvedParams = await params;
    const userId = parseInt(resolvedParams.id);
    if (isNaN(userId)) {
      return NextResponse.json(
        { error: 'Invalid user ID' },
        { status: 400 }
      );
    }

    const user = await getUserById(userId);
    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ user });

  } catch (error) {
    console.error('Admin get user API error:', error);
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Check admin access
    const { isAdmin, user: adminUser } = await checkAdminAccess();
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized - Admin access required' },
        { status: 403 }
      );
    }

    const resolvedParams = await params;
    const userId = parseInt(resolvedParams.id);
    if (isNaN(userId)) {
      return NextResponse.json(
        { error: 'Invalid user ID' },
        { status: 400 }
      );
    }

    // Get user details before deletion for logging
    const userToDelete = await getUserById(userId);
    if (!userToDelete) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Prevent admin from deleting themselves
    if (userToDelete.email === adminUser.email) {
      return NextResponse.json(
        { error: 'Cannot delete your own admin account' },
        { status: 400 }
      );
    }

    const deleted = await deleteUserById(userId);
    if (!deleted) {
      return NextResponse.json(
        { error: 'Failed to delete user' },
        { status: 500 }
      );
    }

    console.log(`Admin ${adminUser.email} deleted user ${userToDelete.email} (ID: ${userId})`);

    return NextResponse.json({ 
      success: true, 
      message: 'User deleted successfully',
      deletedUser: {
        id: userToDelete.id,
        email: userToDelete.email,
        name: userToDelete.name
      }
    });

  } catch (error) {
    console.error('Admin delete user API error:', error);
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Check admin access
    const { isAdmin, user: adminUser } = await checkAdminAccess();
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized - Admin access required' },
        { status: 403 }
      );
    }

    const resolvedParams = await params;
    const userId = parseInt(resolvedParams.id);
    if (isNaN(userId)) {
      return NextResponse.json(
        { error: 'Invalid user ID' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { action, role, permissions, permission } = body;

    // Get target user
    const targetUser = await getUserById(userId);
    if (!targetUser) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Prevent admin from modifying their own role
    if ((action === 'update_role' || action === 'update_permissions') && adminUser) {
      if (targetUser.email === adminUser.email) {
        return NextResponse.json(
          { error: 'Cannot modify your own role or permissions' },
          { status: 400 }
        );
      }
    }

    let updatedUser;

    if (action === 'update_role' && role) {
      if (!['user', 'moderator', 'admin'].includes(role)) {
        return NextResponse.json(
          { error: 'Invalid role. Must be: user, moderator, or admin' },
          { status: 400 }
        );
      }
      updatedUser = await updateUserRole(userId, role);
      console.log(`Admin ${adminUser.email} updated user ${targetUser.email} role to ${role}`);
    } else if (action === 'update_permissions' && Array.isArray(permissions)) {
      updatedUser = await updateUserPermissions(userId, permissions);
      console.log(`Admin ${adminUser.email} updated user ${targetUser.email} permissions to ${permissions.join(', ')}`);
    } else if (action === 'grant_permission' && permission) {
      updatedUser = await grantUserPermission(userId, permission);
      console.log(`Admin ${adminUser.email} granted permission ${permission} to user ${targetUser.email}`);
    } else if (action === 'revoke_permission' && permission) {
      updatedUser = await revokeUserPermission(userId, permission);
      console.log(`Admin ${adminUser.email} revoked permission ${permission} from user ${targetUser.email}`);
    } else {
      return NextResponse.json(
        { error: 'Invalid action or missing required parameters' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      user: updatedUser,
      message: `User updated successfully`,
    });

  } catch (error) {
    console.error('User role management API error:', error);

    if (error instanceof Error && error.message.includes('not found')) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
