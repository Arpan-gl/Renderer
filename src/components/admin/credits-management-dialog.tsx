"use client"

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Coins, Plus, Zap } from "lucide-react";
import { type User } from "@/lib/database";

interface CreditsManagementDialogProps {
  user: User;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function CreditsManagementDialog({
  user,
  isOpen,
  onOpenChange,
  onSuccess,
}: CreditsManagementDialogProps) {
  const [action, setAction] = useState<"add" | "set">("add");
  const [amount, setAmount] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!amount || isNaN(parseInt(amount))) {
      toast.error("Please enter a valid amount");
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch("/api/admin/credits", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: user.id,
          action,
          amount: parseInt(amount),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || "Failed to update credits");
        return;
      }

      toast.success(data.message);
      setAmount("");
      setAction("add");
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      console.error("Error:", error);
      toast.error("Failed to update credits");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Coins className="h-5 w-5" />
            Manage Credits
          </DialogTitle>
          <DialogDescription>
            Update credits for {user.email}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">User Email</label>
            <div className="text-sm bg-muted p-2 rounded">
              {user.email}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Current Credits</label>
            <div className="text-sm bg-muted p-2 rounded">
              {user.credits || 0} credits
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Action</label>
            <Select value={action} onValueChange={(val) => setAction(val as "add" | "set")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="add">
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4" />
                    Add Credits
                  </div>
                </SelectItem>
                <SelectItem value="set">
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4" />
                    Set Credits
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Amount</label>
            <Input
              type="number"
              placeholder="Enter amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              min="0"
              required
            />
          </div>

          <div className="text-sm text-muted-foreground">
            {action === "add" ? (
              <p>
                This will add {amount || "0"} credits to the current balance
                ({(user.credits || 0) + (parseInt(amount) || 0)} total)
              </p>
            ) : (
              <p>
                This will set the user's credits to {amount || "0"}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading} className="gap-2">
              {isLoading ? "Updating..." : "Update Credits"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
