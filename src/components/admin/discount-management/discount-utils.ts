// Discount Management Utility Functions

import { DiscountCode } from './discount-types'

/**
 * Format discount value based on type (percentage or fixed)
 */
export function formatDiscountValue(type: string, value: number): string {
  return type === 'percentage' ? `${value}%` : `$${(value / 100).toFixed(2)}`
}

/**
 * Format date string to locale format
 */
export function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * Check if a discount code has expired
 */
export function isExpired(expiresAt?: string): boolean {
  if (!expiresAt) return false
  return new Date(expiresAt) < new Date()
}

/**
 * Check if a discount code has reached max uses
 */
export function isMaxUsesReached(discount: DiscountCode): boolean {
  if (!discount.max_uses) return false
  return discount.current_uses >= discount.max_uses
}

/**
 * Copy text to clipboard
 */
export async function copyToClipboard(text: string): Promise<void> {
  await navigator.clipboard.writeText(text)
}
