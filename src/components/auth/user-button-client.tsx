"use client"

import { UserButton as ClerkUserButton } from '@clerk/nextjs'

export function UserButtonClient() {
  return <ClerkUserButton afterSignOutUrl="/" />
}
