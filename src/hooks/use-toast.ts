// Simple toast implementation for admin dashboard
// Uses sonner toast library or falls back to alert

type ToastProps = {
  title?: string
  description?: string
  variant?: "default" | "destructive"
}

function toast({ title, description, variant }: ToastProps) {
  // For destructive/error messages, show an alert
  if (variant === "destructive") {
    alert(`Error: ${title}\n${description}`);
  }

  return {
    id: Date.now().toString(),
    dismiss: () => {},
    update: () => {},
  }
}

function useToast() {
  return {
    toast,
    dismiss: () => {},
    toasts: [],
  }
}

export { useToast, toast }
