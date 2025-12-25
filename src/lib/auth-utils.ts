import { auth } from "./auth"

export async function getCurrentUser() {
  const session = await auth()
  return session?.dbUser
}

export async function requireAuth() {
  const session = await auth()
  if (!session?.clerkUser) {
    throw new Error("Authentication required")
  }
  return session.clerkUser
}
