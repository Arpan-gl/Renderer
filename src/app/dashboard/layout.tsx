import { currentUser } from '@clerk/nextjs/server';
import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { getCurrentUser } from "@/lib/auth";

export const runtime = 'nodejs';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const userData = await getCurrentUser();

  if (!userData?.clerkUser) {
    redirect("/auth/signin");
  }

  // Create a session-like object for compatibility
  const session = {
    user: {
      id: userData.clerkUser.id,
      email: userData.clerkUser.emailAddresses[0]?.emailAddress,
      name: userData.clerkUser.firstName && userData.clerkUser.lastName
        ? `${userData.clerkUser.firstName} ${userData.clerkUser.lastName}`
        : userData.clerkUser.firstName || userData.clerkUser.lastName || undefined,
      image: userData.clerkUser.imageUrl,
    }
  }

  return <DashboardClient session={session}>{children}</DashboardClient>
}
