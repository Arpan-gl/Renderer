"use server"

// Clerk handles sign-in/sign-out client-side through <SignIn> and <SignOut> components
// These server actions are kept for backwards compatibility but redirect to Clerk's pages

import { redirect } from "next/navigation"

export async function signInAction() {
  redirect("/auth/signin")
}

export async function signOutAction() {
  // Clerk handles sign out through its UserButton or SignOutButton components
  redirect("/")
}
