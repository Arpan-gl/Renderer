"use client"

import { useState, useEffect, use } from "react"
import { Button } from "@/components/ui/button"
import { FileText, ArrowLeft, Loader2, RefreshCw } from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import { EditorContent } from "@/components/editor/editor-content"
import { PDFViewerWithLogo } from "@/components/editor/pdf-viewer-with-logo"

interface Document {
  id: string
  title: string
  documentType: string
  latexContent: string
  prompt: string
  createdAt: string
  updatedAt: string
  metadata?: {
    visualElements?: Array<{
      index: number
      type: string
      boundingBox: { x: number; y: number; width: number; height: number }
      base64: string
      mimeType: string
      width: number
      height: number
    }>
    sourceImageWidth?: number
    sourceImageHeight?: number
    hasEmbeddedImages?: boolean
  }
}

export default function EditorPage({ params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = use(params)
  
  const [document, setDocument] = useState<Document | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isRecompiling, setIsRecompiling] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)

  const fetchDocument = async () => {
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`/api/documents/${documentId}`)
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        setError(errorData.error || "Failed to load document")
        setLoading(false)
        return
      }
      
      const data = await response.json()
      if (!data.document || !data.document.latexContent) {
        setError("Document is empty")
        setLoading(false)
        return
      }
      
      setDocument(data.document);
      setLoading(false);
    } catch (err) {
      setError("Network error");
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDocument()
  }, [documentId])

  const handleRecompile = async () => {
    setIsRecompiling(true)
    await new Promise(resolve => setTimeout(resolve, 2000))
    setIsRecompiling(false)
  }

  const handleDownload = async () => {
    if (!document || isDownloading) return
    setIsDownloading(true)
    toast.info("Compiling PDF...")
    
    try {
      // Check if document has embedded visual elements (from image-to-PDF conversion)
      const hasVisualElements = document.metadata?.hasEmbeddedImages && 
        document.metadata?.visualElements && 
        document.metadata.visualElements.length > 0;
      
      let response;
      
      if (hasVisualElements) {
        // Use our compile-with-images API for documents with visual elements
        response = await fetch("/api/compile-with-images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            latex: document.latexContent,
            documentId: document.id,
            visualElements: document.metadata?.visualElements,
            sourceImageWidth: document.metadata?.sourceImageWidth,
            sourceImageHeight: document.metadata?.sourceImageHeight,
            useLocalCompiler: true,
          })
        })
      } else {
        // Use our local LaTeX compilation service for all documents
        console.log('Using local LaTeX compiler for download...');

        const payload = {
          latex: document.latexContent,
          images: document.metadata?.visualElements?.map(el => ({
            filename: `element_${el.index}.png`,
            base64: el.base64
          })) || []
        };

        response = await fetch("http://localhost:8080/compile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
      }
      
      if (!response.ok) {
        let errorDetails = "Unknown compilation error";
        try {
          const errorJson = await response.json();
          errorDetails = errorJson.details || errorJson.error || JSON.stringify(errorJson);
        } catch(e) {
          errorDetails = await response.text();
        }
        throw new Error(errorDetails);
      }
      
      const blob = await response.blob()
      console.log('PDF blob received:', blob.size, 'bytes, type:', blob.type);
      
      // Verify it's a valid PDF
      if (blob.type === "application/pdf" || blob.size > 1000) {
        const url = URL.createObjectURL(blob)
        const link = globalThis.document.createElement("a")
        link.href = url
        link.download = `${document.title}.pdf`
        link.click()
        URL.revokeObjectURL(url)
        toast.success("PDF downloaded successfully!")
      } else {
        throw new Error('Invalid PDF response received')
      }
    } catch (err) {
      console.error('Download error:', err)
      const errorMessage = err instanceof Error ? err.message : 'Unknown error occurred'
      toast.error(`Failed to compile PDF: ${errorMessage}`)
    } finally {
      setIsDownloading(false)
    }
  }

  if (error) return (
    <div className="h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <p className="mb-4">{error}</p>
        <Button asChild><Link href="/documents">Back</Link></Button>
      </div>
    </div>
  )

  if (loading) return (
    <div className="h-screen flex items-center justify-center bg-background">
      <Loader2 className="w-8 h-8 animate-spin" />
    </div>
  )

  if (!document) return (
    <div className="h-screen flex items-center justify-center bg-background">
      <p className="text-muted-foreground">No document</p>
    </div>
  )

  return (
    <EditorContent
      document={document}
      onRecompile={handleRecompile}
      onDownload={handleDownload}
      isRecompiling={isRecompiling}
      isDownloading={isDownloading}
    />
  )
}
