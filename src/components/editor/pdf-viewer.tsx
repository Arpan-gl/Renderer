"use client"

import { useState, useEffect, useRef } from "react"
import { Loader2, AlertCircle } from "lucide-react"
import { cn } from "@/lib/utils"

interface PDFViewerProps {
  documentId: string
  latexContent: string
  title: string
  isCompiling?: boolean
  onCompileStart?: () => void
  onCompileEnd?: () => void
}

export function PDFViewer({
  documentId,
  latexContent,
  title,
  isCompiling = false,
  onCompileStart,
  onCompileEnd
}: PDFViewerProps) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [compilationAttempt, setCompilationAttempt] = useState(0)
  const compileTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const lastContentRef = useRef(latexContent)

  // Auto-compile PDF when LaTeX content changes
  useEffect(() => {
    if (latexContent === lastContentRef.current) {
      return // Content hasn't changed
    }

    lastContentRef.current = latexContent

    // Debounce the compilation
    if (compileTimeoutRef.current) {
      clearTimeout(compileTimeoutRef.current)
    }

    compileTimeoutRef.current = setTimeout(() => {
      compilePdf()
    }, 1000) // Wait 1 second after last change before compiling

    return () => {
      if (compileTimeoutRef.current) {
        clearTimeout(compileTimeoutRef.current)
      }
    }
  }, [latexContent, compilationAttempt])

  const compilePdf = async () => {
    setIsLoading(true)
    setError(null)
    onCompileStart?.()

    try {
      const response = await fetch(`/api/documents/${documentId}/pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          latexContent: latexContent,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
        throw new Error(errorData.error || `Compilation failed with status ${response.status}`)
      }

      // Get the PDF URL
      const pdfUrl = `/api/documents/${documentId}/pdf?t=${Date.now()}`
      setPdfUrl(pdfUrl)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to compile PDF'
      setError(message)
      console.error('PDF compilation error:', err)
    } finally {
      setIsLoading(false)
      onCompileEnd?.()
    }
  }

  const handleRetry = () => {
    setCompilationAttempt(prev => prev + 1)
  }

  return (
    <div className={cn(
      "relative w-full h-full flex flex-col bg-gray-100 dark:bg-gray-900 rounded-lg overflow-hidden",
      isCompiling && "opacity-75"
    )}>
      {/* Compilation Status Indicator */}
      {isCompiling && (
        <div className="absolute top-0 left-0 right-0 z-20 bg-blue-500/90 text-white py-2 px-4 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span className="text-sm font-medium">Compiling PDF...</span>
        </div>
      )}

      {/* Error State */}
      {error && !isLoading && (
        <div className="absolute top-0 left-0 right-0 z-20 bg-red-500/90 text-white py-2 px-4 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" />
          <span className="text-sm font-medium flex-1">{error}</span>
          <button
            onClick={handleRetry}
            className="text-sm font-medium underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* PDF Content */}
      <div className="flex-1 overflow-auto relative">
        {isLoading && !pdfUrl && (
          <div className="absolute inset-0 flex items-center justify-center bg-white dark:bg-gray-800">
            <div className="text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">Compiling your PDF...</p>
            </div>
          </div>
        )}

        {pdfUrl && (
          <iframe
            key={pdfUrl} // Force reload on URL change
            src={pdfUrl}
            className="w-full h-full border-0"
            title={`PDF: ${title}`}
          />
        )}

        {!pdfUrl && !isLoading && error && (
          <div className="h-full flex items-center justify-center p-6">
            <div className="text-center max-w-md">
              <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-3" />
              <h3 className="font-semibold mb-2">PDF Compilation Failed</h3>
              <p className="text-sm text-muted-foreground mb-4">{error}</p>
              <button
                onClick={handleRetry}
                className="text-sm font-medium text-primary hover:underline"
              >
                Try Again
              </button>
            </div>
          </div>
        )}

        {!pdfUrl && !isLoading && !error && (
          <div className="h-full flex items-center justify-center p-6">
            <div className="text-center">
              <p className="text-sm text-muted-foreground">No PDF yet. Start editing to compile.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
