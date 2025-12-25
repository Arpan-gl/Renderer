import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAllUsers, type User } from "@/lib/database";
import { UserManagementEnhancedClient } from "@/components/admin/user-management-enhanced-client";

export const runtime = 'nodejs';

export default async function AdminUsersPage() {
  // Get all users from database
  let users: User[] = [];
  try {
    const fetchedUsers = await getAllUsers();
    users = fetchedUsers || [];
  } catch (error) {
    console.error('Failed to fetch users:', error);
    users = [];
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">User Management</h1>
        <p className="text-muted-foreground">
          Manage all registered users, assign roles, and control permissions.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Users ({users.length})</CardTitle>
          <CardDescription>
            View, search, and manage user accounts, roles, and permissions
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UserManagementEnhancedClient initialUsers={users} />
        </CardContent>
      </Card>
    </div>
  );
}
