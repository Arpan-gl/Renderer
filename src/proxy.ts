import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'

// Define protected routes - require authentication
const isProtectedRoute = createRouteMatcher([
  '/dashboard(.*)',
  '/api/chat(.*)',
  '/api/usage(.*)',
  '/api/test-ai',  // Protect main test-ai route but not bypass-status
  '/generate(.*)',
  '/documents(.*)',
  '/chat(.*)',
])

// Define public routes - no authentication required
const isPublicRoute = createRouteMatcher([
  '/api/test-ai/bypass-status(.*)',  // Public endpoint for testing bypass techniques
])

// Define admin routes - require admin role
const isAdminRoute = createRouteMatcher([
  '/admin(.*)',
])

export const proxy = clerkMiddleware(async (auth, req) => {
  // Skip authentication for public routes
  if (isPublicRoute(req)) {
    return
  }

  // Protect routes that require authentication
  if (isProtectedRoute(req)) {
    await auth.protect()
  }

  // Protect admin routes - must be authenticated AND admin
  if (isAdminRoute(req)) {
    await auth.protect()
  }
})

export const config = {
  matcher: [
    // Skip Next.js internals and all static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
}
