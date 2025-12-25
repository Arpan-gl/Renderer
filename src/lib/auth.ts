import { currentUser } from '@clerk/nextjs/server'
import { getUserByClerkId, upsertUser } from './database'

// Get current authenticated user from Clerk and sync with database
export async function getCurrentUser() {
  try {
    const clerkUser = await currentUser()
    
    if (!clerkUser) {
      return null
    }

    // Sync user with database
    const email = clerkUser.emailAddresses[0]?.emailAddress
    const name = clerkUser.firstName && clerkUser.lastName
      ? clerkUser.firstName + ' ' + clerkUser.lastName
      : clerkUser.firstName || clerkUser.lastName || undefined

    if (email) {
      await upsertUser({
        clerk_id: clerkUser.id,
        email,
        name,
        image_url: clerkUser.imageUrl || undefined,
      })
    }

    // Get user from database
    const dbUser = await getUserByClerkId(clerkUser.id)

    return {
      clerkUser,
      dbUser,
    }
  } catch (error) {
    console.error('Error getting current user:', error)
    return null
  }
}

// Helper to check if user is authenticated
export async function requireAuth() {
  const user = await currentUser()
  if (!user) {
    throw new Error('Unauthorized')
  }
  return user
}

// Default export for compatibility with existing imports
export const auth = getCurrentUser
