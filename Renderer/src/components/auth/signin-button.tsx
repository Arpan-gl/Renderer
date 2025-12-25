"use client"

import { SignInButton as ClerkSignInButton } from '@clerk/nextjs'
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { type VariantProps } from "class-variance-authority"

interface SignInButtonProps {
  children?: React.ReactNode
  className?: string
  mode?: 'modal' | 'redirect'
  variant?: VariantProps<typeof buttonVariants>['variant']
  size?: VariantProps<typeof buttonVariants>['size']
}

export function SignInButton({ 
  children, 
  className, 
  mode = 'redirect',
  variant = 'default',
  size = 'default'
}: SignInButtonProps) {
  // Clerk's SignInButton always renders as a button, so we apply styles via className
  // and use a non-button element inside to avoid nesting
  const buttonClasses = cn(buttonVariants({ variant, size }), className)
  
  return (
    <ClerkSignInButton mode={mode}>
      <span className={buttonClasses} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
        {children || "Sign In"}
      </span>
    </ClerkSignInButton>
  )
}
