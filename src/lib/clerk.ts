import { clerkClient } from '@clerk/nextjs/server'

// Helper to get Clerk user ID from session
export async function getClerkUserId(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null
  return userId
}

// Helper to get user from Clerk
export async function getClerkUser(userId: string) {
  try {
    const client = await clerkClient()
    const user = await client.users.getUser(userId)
    return user
  } catch (error) {
    console.error('Error fetching Clerk user:', error)
    return null
  }
}

