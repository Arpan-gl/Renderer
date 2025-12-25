// Discount Management Types

export interface DiscountCode {
  id: number
  code: string
  stripe_coupon_id?: string
  discount_type: 'percentage' | 'fixed'
  discount_value: number
  max_uses?: number
  current_uses: number
  expires_at?: string
  is_active: boolean
  created_by?: number
  created_at: string
  updated_at: string
  created_by_email?: string
  created_by_name?: string
}

export interface DiscountStats {
  totalCodes: number
  activeCodes: number
  expiredCodes: number
  usedCodes: number
  totalUsage: number
}

export interface DiscountManagementProps {
  initialDiscounts: DiscountCode[]
  initialStats: DiscountStats
}
