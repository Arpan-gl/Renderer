import { currentUser } from '@clerk/nextjs/server';
import { isAdminEmail, hasAdminPermission, type AdminPermission } from "./admin-config";
import { redirect } from "next/navigation";

// Check if current user is admin
export async function isCurrentUserAdmin(): Promise<boolean> {
  const clerkUser = await currentUser();
  const email = clerkUser?.emailAddresses[0]?.emailAddress;
  return email ? isAdminEmail(email) : false;
}

// Get current admin user or null
export async function getCurrentAdminUser() {
  const clerkUser = await currentUser();
  if (!clerkUser) {
    return null;
  }
  
  const email = clerkUser.emailAddresses[0]?.emailAddress;
  if (!email || !isAdminEmail(email)) {
    return null;
  }
  
  return {
    id: clerkUser.id,
    email,
    name: clerkUser.firstName && clerkUser.lastName
      ? `${clerkUser.firstName} ${clerkUser.lastName}`
      : clerkUser.firstName || clerkUser.lastName || undefined,
    image: clerkUser.imageUrl,
  };
}

// Require admin access - redirect if not admin
export async function requireAdminAccess() {
  const clerkUser = await currentUser();
  
  if (!clerkUser) {
    redirect("/auth/signin?callbackUrl=/admin");
  }
  
  const email = clerkUser.emailAddresses[0]?.emailAddress;
  if (!email || !isAdminEmail(email)) {
    redirect("/dashboard?error=unauthorized");
  }
  
  return {
    id: clerkUser.id,
    email,
    name: clerkUser.firstName && clerkUser.lastName
      ? `${clerkUser.firstName} ${clerkUser.lastName}`
      : clerkUser.firstName || clerkUser.lastName || undefined,
    image: clerkUser.imageUrl,
  };
}

// Require specific admin permission
export async function requireAdminPermission(permission: AdminPermission) {
  const clerkUser = await currentUser();
  
  if (!clerkUser) {
    redirect("/auth/signin?callbackUrl=/admin");
  }
  
  const email = clerkUser.emailAddresses[0]?.emailAddress;
  if (!email || !hasAdminPermission(email, permission)) {
    redirect("/dashboard?error=insufficient_permissions");
  }
  
  return {
    id: clerkUser.id,
    email,
    name: clerkUser.firstName && clerkUser.lastName
      ? `${clerkUser.firstName} ${clerkUser.lastName}`
      : clerkUser.firstName || clerkUser.lastName || undefined,
    image: clerkUser.imageUrl,
  };
}

// Check admin access without redirect (for API routes)
export async function checkAdminAccess(): Promise<{ isAdmin: boolean; user: any | null }> {
  const clerkUser = await currentUser();
  
  if (!clerkUser) {
    return { isAdmin: false, user: null };
  }
  
  const email = clerkUser.emailAddresses[0]?.emailAddress;
  const isAdmin = email ? isAdminEmail(email) : false;
  
  return {
    isAdmin,
    user: isAdmin ? {
      id: clerkUser.id,
      email,
      name: clerkUser.firstName && clerkUser.lastName
        ? `${clerkUser.firstName} ${clerkUser.lastName}`
        : clerkUser.firstName || clerkUser.lastName || undefined,
      image: clerkUser.imageUrl,
    } : null,
  };
}
