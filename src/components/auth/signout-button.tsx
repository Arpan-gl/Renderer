"use client"

import { SignOutButton as ClerkSignOutButton } from '@clerk/nextjs'
import { Button } from "@/components/ui/button"

interface SignOutButtonProps {
  children?: React.ReactNode
  className?: string
}

export function SignOutButton({ children, className }: SignOutButtonProps) {
  return (
    <ClerkSignOutButton>
      <Button variant="ghost" className={className}>
        {children || "Sign Out"}
      </Button>
    </ClerkSignOutButton>
  )
}
