"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger 
} from "@/components/ui/dialog"
import { Plus } from "lucide-react"
import { DiscountForm } from "../discount-form"
import { toast } from "sonner"
import { DiscountCode, DiscountStats, DiscountManagementProps } from './discount-types'
import { DiscountStatsCards } from './discount-stats-cards'
import { DiscountTable } from './discount-table'

export function DiscountManagement({ initialDiscounts, initialStats }: DiscountManagementProps) {
  const [discounts, setDiscounts] = React.useState<DiscountCode[]>(initialDiscounts)
  const [stats, setStats] = React.useState<DiscountStats>(initialStats)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = React.useState(false)
  const [editingDiscount, setEditingDiscount] = React.useState<DiscountCode | null>(null)
  const [isLoading, setIsLoading] = React.useState(false)

  const refreshData = async () => {
    try {
      const response = await fetch('/api/admin/discounts?stats=true')
      if (response.ok) {
        const data = await response.json()
        if (data.success && data.data) {
          setDiscounts(data.data.discountCodes || [])
          if (data.data.stats) {
            setStats(data.data.stats)
          }
        }
      }
    } catch (error) {
      console.error('Error refreshing discount data:', error)
      toast.error('Failed to refresh discount data')
    }
  }

  const handleCreateDiscount = async (discountData: any) => {
    setIsLoading(true)
    try {
      const response = await fetch('/api/admin/discounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(discountData),
      })

      if (response.ok) {
        const result = await response.json()
        if (result.success) {
          toast.success('Discount code created successfully!')
          setIsCreateDialogOpen(false)
          await refreshData()
        } else {
          toast.error(result.error || 'Failed to create discount code')
        }
      } else {
        const error = await response.json()
        toast.error(error.error || 'Failed to create discount code')
      }
    } catch (error) {
      toast.error('Failed to create discount code')
    } finally {
      setIsLoading(false)
    }
  }

  const handleUpdateDiscount = async (id: number, discountData: any) => {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/admin/discounts/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(discountData),
      })

      if (response.ok) {
        const result = await response.json()
        if (result.success) {
          toast.success('Discount code updated successfully!')
          setEditingDiscount(null)
          await refreshData()
        } else {
          toast.error(result.error || 'Failed to update discount code')
        }
      } else {
        const error = await response.json()
        toast.error(error.error || 'Failed to update discount code')
      }
    } catch (error) {
      toast.error('Failed to update discount code')
    } finally {
      setIsLoading(false)
    }
  }

  const handleDeleteDiscount = async (id: number) => {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/admin/discounts/${id}`, {
        method: 'DELETE',
      })

      if (response.ok) {
        const result = await response.json()
        if (result.success) {
          toast.success('Discount code deleted successfully!')
          await refreshData()
        } else {
          toast.error(result.error || 'Failed to delete discount code')
        }
      } else {
        const error = await response.json()
        toast.error(error.error || 'Failed to delete discount code')
      }
    } catch (error) {
      toast.error('Failed to delete discount code')
    } finally {
      setIsLoading(false)
    }
  }

  const handleToggleActive = async (discount: DiscountCode) => {
    await handleUpdateDiscount(discount.id, {
      is_active: !discount.is_active
    })
  }

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <DiscountStatsCards stats={stats} />

      {/* Discount Codes Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Discount Codes</CardTitle>
              <CardDescription>
                Manage promotional discount codes for your application
              </CardDescription>
            </div>
            <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Discount
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Create Discount Code</DialogTitle>
                  <DialogDescription>
                    Create a new promotional discount code
                  </DialogDescription>
                </DialogHeader>
                <DiscountForm
                  onSubmit={handleCreateDiscount}
                  isLoading={isLoading}
                />
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <DiscountTable
            discounts={discounts}
            isLoading={isLoading}
            editingDiscount={editingDiscount}
            setEditingDiscount={setEditingDiscount}
            onToggleActive={handleToggleActive}
            onUpdate={handleUpdateDiscount}
            onDelete={handleDeleteDiscount}
          />
        </CardContent>
      </Card>
    </div>
  )
}
