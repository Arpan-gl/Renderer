"use client"

import { useState, useRef, useEffect } from "react"
import { Upload, Download, Check, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"

interface LogoPosition {
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

interface PDFViewerWithLogoProps {
  pdfUrl: string
  onLogoPositionChange?: (position: LogoPosition) => void
  initialLogoPosition?: LogoPosition
  documentTitle: string
}

export function PDFViewerWithLogo({
  pdfUrl,
  onLogoPositionChange,
  initialLogoPosition,
  documentTitle,
}: PDFViewerWithLogoProps) {
  const [logoImage, setLogoImage] = useState<string | null>(null)
  const [logoPosition, setLogoPosition] = useState<LogoPosition>(
    initialLogoPosition || {
      x: 100,
      y: 100,
      width: 120,
      height: 120,
      rotation: 0,
    }
  )
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const [isResizing, setIsResizing] = useState(false)
  const [isEmbedding, setIsEmbedding] = useState(false)
  const [embeddedPdfUrl, setEmbeddedPdfUrl] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleLogoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      const result = e.target?.result as string
      setLogoImage(result)
      setEmbeddedPdfUrl(null)
      toast.success("Logo uploaded! Position and click 'Embed in PDF'")
    }
    reader.readAsDataURL(file)
  }

  const handleUploadClick = () => {
    fileInputRef.current?.click()
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!logoImage || !containerRef.current) return
    e.preventDefault()

    const target = e.target as HTMLElement
    if (target.classList.contains("resize-handle")) {
      setIsResizing(true)
      setDragStart({ x: e.clientX, y: e.clientY })
    } else {
      setIsDragging(true)
      setDragStart({
        x: e.clientX - logoPosition.x,
        y: e.clientY - logoPosition.y,
      })
    }
  }

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()

      if (isDragging) {
        const newX = e.clientX - rect.left - dragStart.x
        const newY = e.clientY - rect.top - dragStart.y

        setLogoPosition((prev) => ({
          ...prev,
          x: Math.max(0, Math.min(newX, rect.width - prev.width)),
          y: Math.max(0, Math.min(newY, rect.height - prev.height)),
        }))
      } else if (isResizing) {
        const deltaX = e.clientX - dragStart.x
        const deltaY = e.clientY - dragStart.y

        setLogoPosition((prev) => ({
          ...prev,
          width: Math.max(50, prev.width + deltaX),
          height: Math.max(50, prev.height + deltaY),
        }))
        setDragStart({ x: e.clientX, y: e.clientY })
      }
    }

    const handleMouseUp = () => {
      setIsDragging(false)
      setIsResizing(false)
    }

    if (isDragging || isResizing) {
      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)
      return () => {
        document.removeEventListener("mousemove", handleMouseMove)
        document.removeEventListener("mouseup", handleMouseUp)
      }
    }
  }, [isDragging, isResizing, dragStart])

  const handleEmbedLogoInPDF = async () => {
    if (!pdfUrl || !logoImage) {
      toast.error("Both PDF and logo are required")
      return
    }

    setIsEmbedding(true)
    try {
      toast.info("Embedding logo into PDF...")

      // Fetch the current PDF (original or already-embedded)
      const pdfResponse = await fetch(embeddedPdfUrl || pdfUrl)
      const pdfBlob = await pdfResponse.blob()
      const pdfBase64 = await new Promise<string>((resolve) => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = reader.result as string
          const base64 = result.includes(",") ? result.split(",")[1] : result
          resolve(base64)
        }
        reader.readAsDataURL(pdfBlob)
      })

      // Call backend to embed logo into PDF
      const response = await fetch("/api/pdf/overlay-logo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pdfBase64,
          logoImage,
          logoPosition,
          documentTitle,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || "Failed to embed logo")
      }

      const resultBlob = await response.blob()
      const newUrl = URL.createObjectURL(resultBlob)
      setEmbeddedPdfUrl(newUrl)
      toast.success("✓ Logo embedded into PDF!")
    } catch (error) {
      console.error("Error:", error)
      toast.error(
        `Failed to embed: ${error instanceof Error ? error.message : "Unknown error"}`
      )
    } finally {
      setIsEmbedding(false)
    }
  }

  const handleDownload = async () => {
    const url = embeddedPdfUrl || pdfUrl
    if (!url) {
      toast.error("No PDF to download")
      return
    }

    try {
      const response = await fetch(url)
      const blob = await response.blob()
      const link = document.createElement("a")
      link.href = URL.createObjectURL(blob)
      link.download = `${documentTitle}.pdf`
      link.click()
      URL.revokeObjectURL(link.href)
      toast.success("PDF downloaded!")
    } catch (error) {
      toast.error("Failed to download PDF")
    }
  }

  return (
    <div className="w-full h-full flex flex-col gap-4 p-4 bg-gray-900 rounded-lg">
      {/* Toolbar */}
      <div className="flex gap-3 items-center justify-between bg-gray-800 p-3 rounded">
        <div className="flex gap-3 items-center flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleLogoUpload}
            className="hidden"
          />
          <Button 
            variant="outline" 
            onClick={handleUploadClick}
            type="button"
          >
            <Upload className="w-4 h-4 mr-2" />
            Upload Logo
          </Button>

          {logoImage && !embeddedPdfUrl && (
            <Button
              onClick={handleEmbedLogoInPDF}
              disabled={isEmbedding}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {isEmbedding ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Embedding...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 mr-2" />
                  Embed in PDF
                </>
              )}
            </Button>
          )}

          {embeddedPdfUrl && (
            <span className="text-sm text-green-400 flex items-center gap-2">
              <Check className="w-4 h-4" />
              Logo embedded!
            </span>
          )}
        </div>

        {embeddedPdfUrl && (
          <Button
            onClick={handleDownload}
            className="bg-green-600 hover:bg-green-700"
          >
            <Download className="w-4 h-4 mr-2" />
            Download
          </Button>
        )}
      </div>

      {/* PDF Preview Container */}
      <div
        ref={containerRef}
        className="relative flex-1 bg-gray-800 rounded border border-gray-700 overflow-hidden"
      >
        {pdfUrl ? (
          <>
            {/* PDF Iframe - Shows actual PDF */}
            <iframe
              ref={iframeRef}
              src={embeddedPdfUrl || pdfUrl}
              className="w-full h-full"
              title={documentTitle}
            />

            {/* Logo Preview Overlay (only when positioning, not embedded yet) */}
            {logoImage && !embeddedPdfUrl && (
              <div
                className="absolute border-2 border-blue-500 cursor-move bg-blue-100 bg-opacity-10"
                style={{
                  left: `${logoPosition.x}px`,
                  top: `${logoPosition.y}px`,
                  width: `${logoPosition.width}px`,
                  height: `${logoPosition.height}px`,
                  transform: `rotate(${logoPosition.rotation}deg)`,
                  backgroundImage: `url(${logoImage})`,
                  backgroundSize: "contain",
                  backgroundRepeat: "no-repeat",
                  backgroundPosition: "center",
                  pointerEvents: "auto",
                  zIndex: 50,
                  boxShadow: "0 0 10px rgba(59, 130, 246, 0.7), inset 0 0 0 1px rgba(59, 130, 246, 0.3)",
                }}
                onMouseDown={handleMouseDown}
              >
                {/* Resize Handle */}
                <div
                  className="resize-handle absolute bottom-0 right-0 w-5 h-5 bg-blue-500 cursor-se-resize rounded-full hover:bg-blue-400 transition-colors"
                  style={{
                    transform: "translate(50%, 50%)",
                  }}
                  title="Drag to resize"
                />
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-center h-full text-gray-400">
            <p>No PDF to display</p>
          </div>
        )}
      </div>

      {/* Instructions */}
      {logoImage && !embeddedPdfUrl && (
        <div className="text-xs text-gray-400 bg-gray-800 p-2 rounded">
          📍 Position logo by dragging. Resize from the blue corner. Click "Embed in PDF" when ready.
        </div>
      )}
    </div>
  )
}
