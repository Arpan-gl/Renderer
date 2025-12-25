// Discount Management Module - Barrel Exports

export type { 
  DiscountCode, 
  DiscountStats, 
  DiscountManagementProps 
} from './discount-types'

export { 
  formatDiscountValue, 
  formatDate, 
  isExpired, 
  isMaxUsesReached,
  copyToClipboard 
} from './discount-utils'

export { DiscountStatsCards } from './discount-stats-cards'
export { DiscountTable } from './discount-table'
export { DiscountManagement } from './discount-management'
