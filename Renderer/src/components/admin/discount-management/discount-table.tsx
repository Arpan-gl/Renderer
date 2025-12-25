"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table"
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger 
} from "@/components/ui/dialog"
import { 
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Edit, Trash2, Copy, Eye, EyeOff } from "lucide-react"
import { DiscountForm } from "../discount-form"
import { toast } from "sonner"
import { DiscountCode } from './discount-types'
import { 
  formatDiscountValue, 
  formatDate, 
  isExpired, 
  isMaxUsesReached,
  copyToClipboard 
} from './discount-utils'

interface DiscountTableProps {
  discounts: DiscountCode[]
  isLoading: boolean
  editingDiscount: DiscountCode | null
  setEditingDiscount: (discount: DiscountCode | null) => void
  onToggleActive: (discount: DiscountCode) => Promise<void>
  onUpdate: (id: number, data: any) => Promise<void>
  onDelete: (id: number) => Promise<void>
}

export function DiscountTable({
  discounts,
  isLoading,
  editingDiscount,
  setEditingDiscount,
  onToggleActive,
  onUpdate,
  onDelete,
}: DiscountTableProps) {
  const copyDiscountCode = async (code: string) => {
    await copyToClipboard(code)
    toast.success('Discount code copied to clipboard!')
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Value</TableHead>
            <TableHead>Usage</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {discounts.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                No discount codes found. Create your first discount code to get started.
              </TableCell>
            </TableRow>
          ) : (
            discounts.map((discount) => (
              <TableRow key={discount.id}>
                <TableCell className="font-mono">
                  <div className="flex items-center space-x-2">
                    <span>{discount.code}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => copyDiscountCode(discount.code)}
                      className="h-6 w-6 p-0"
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline">
                    {discount.discount_type}
                  </Badge>
                </TableCell>
                <TableCell>
                  {formatDiscountValue(discount.discount_type, discount.discount_value)}
                </TableCell>
                <TableCell>
                  <span className="text-sm">
                    {discount.current_uses}
                    {discount.max_uses && ` / ${discount.max_uses}`}
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col space-y-1">
                    <Badge 
                      variant={discount.is_active ? "default" : "secondary"}
                    >
                      {discount.is_active ? "Active" : "Inactive"}
                    </Badge>
                    {isExpired(discount.expires_at) && (
                      <Badge variant="destructive">Expired</Badge>
                    )}
                    {isMaxUsesReached(discount) && (
                      <Badge variant="destructive">Max Uses Reached</Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  {discount.expires_at 
                    ? formatDate(discount.expires_at)
                    : "Never"
                  }
                </TableCell>
                <TableCell>
                  {formatDate(discount.created_at)}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end space-x-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onToggleActive(discount)}
                      disabled={isLoading}
                    >
                      {discount.is_active ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingDiscount(discount)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-md">
                        <DialogHeader>
                          <DialogTitle>Edit Discount Code</DialogTitle>
                          <DialogDescription>
                            Update the discount code settings
                          </DialogDescription>
                        </DialogHeader>
                        {editingDiscount && (
                          <DiscountForm
                            discount={editingDiscount}
                            onSubmit={(data) => onUpdate(editingDiscount.id, data)}
                            isLoading={isLoading}
                          />
                        )}
                      </DialogContent>
                    </Dialog>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isLoading}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete Discount Code</AlertDialogTitle>
                          <AlertDialogDescription>
                            Are you sure you want to delete the discount code "{discount.code}"? 
                            This action cannot be undone and will also remove the associated Stripe coupon.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => onDelete(discount.id)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
