"use server"

import { auth } from "./auth"
import { upsertUser } from "./database"
import { sendEmail, createWelcomeEmail } from "./resend"

export async function saveUserToDatabase() {
  try {
    const session = await auth()

    if (!session?.clerkUser?.id || !session?.dbUser) {
      return { success: false, error: "Not authenticated" }
    }

    const clerkUser = session.clerkUser
    const email = clerkUser.emailAddresses[0]?.emailAddress

    if (!email) {
      return { success: false, error: "No email found" }
    }

    const userData = {
      clerk_id: clerkUser.id,
      email,
      name: clerkUser.firstName && clerkUser.lastName
        ? `${clerkUser.firstName} ${clerkUser.lastName}`
        : clerkUser.firstName || clerkUser.lastName || undefined,
      image_url: clerkUser.imageUrl || undefined,
    }

    const savedUser = await upsertUser(userData)

    // Check if this is a new user (created_at and updated_at are the same)
    const isNewUser = savedUser.created_at.getTime() === savedUser.updated_at.getTime()

    // Send welcome email for new users
    if (isNewUser && savedUser.email && savedUser.name) {
      try {
        const welcomeEmailData = createWelcomeEmail(savedUser.name, savedUser.email)
        await sendEmail(welcomeEmailData)
        console.log(`Welcome email sent to ${savedUser.email}`)
      } catch (emailError) {
        console.error("Failed to send welcome email:", emailError)
        // Don't fail the user creation if email fails
      }
    }

    return {
      success: true,
      user: {
        id: savedUser.id,
        email: savedUser.email,
        name: savedUser.name,
        created_at: savedUser.created_at,
        last_login: savedUser.last_login
      }
    }
  } catch (error) {
    console.error("Error saving user to database:", error)
    return { success: false, error: "Database error" }
  }
}
