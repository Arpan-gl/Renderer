"use client"

import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { FileText, Download, RefreshCw, Code, Send, Loader2, MessageSquare, ArrowLeft, Eye, Languages, ChevronDown, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from "lucide-react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import Link from "next/link"
import { toast } from "sonner"
import { PDFViewerWithLogo } from "@/components/editor/pdf-logo-viewer"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useRouter } from "next/navigation"

// Supported languages for translation
const SUPPORTED_LANGUAGES = [
  { code: 'english', label: 'English' },
  { code: 'hindi', label: 'हिंदी (Hindi)' },
  { code: 'spanish', label: 'Español (Spanish)' },
  { code: 'french', label: 'Français (French)' },
  { code: 'german', label: 'Deutsch (German)' },
  { code: 'chinese', label: '中文 (Chinese)' },
  { code: 'japanese', label: '日本語 (Japanese)' },
  { code: 'korean', label: '한국어 (Korean)' },
  { code: 'arabic', label: 'العربية (Arabic)' },
  { code: 'portuguese', label: 'Português (Portuguese)' },
  { code: 'russian', label: 'Русский (Russian)' },
  { code: 'italian', label: 'Italiano (Italian)' },
] as const

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

interface Document {
  id: string
  title: string
  documentType: string
  latexContent: string
  createdAt: string | Date
  updatedAt: string | Date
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

interface ParsedDocument {
  title: string
  author?: string
  abstract?: string
  sections: Array<{
    level: number
    title: string
    content: string
  }>
}

interface EditorContentProps {
  document: Document
  onRecompile: () => Promise<void>
  onDownload: () => Promise<void>
  isRecompiling: boolean
  isDownloading: boolean
}

export function EditorContent({
  document: initialDocument,
  onRecompile,
  onDownload,
  isRecompiling,
  isDownloading
}: EditorContentProps) {
  const router = useRouter()
  const [document, setDocument] = useState<Document>(initialDocument)
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview')
  const [showLatex, setShowLatex] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [parsed, setParsed] = useState<ParsedDocument | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [isTranslating, setIsTranslating] = useState(false)
  const [pdfScale, setPdfScale] = useState(1.0)
  const chatContainerRef = useRef<HTMLDivElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Keep document state in sync with prop changes
  useEffect(() => {
    setDocument(initialDocument)
  }, [initialDocument])

  const examplePrompts = [
    "Make this document more concise",
    "Add more technical details",
    "Simplify the language",
    "Add a summary section",
  ]

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Translation handler - creates a new document with translated content
  const handleTranslate = async (targetLanguage: string) => {
    if (!document?.id || !document?.latexContent) {
      toast.error("No document to translate")
      return
    }

    setIsTranslating(true)
    const toastId = toast.loading(`Translating to ${targetLanguage}...`)

    try {
      const response = await fetch(`/api/documents/${document.id}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetLanguage })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Translation failed')
      }

      const data = await response.json()

      toast.dismiss(toastId)
      toast.success(`Document translated to ${targetLanguage}! Opening new document...`)

      // Navigate to the new translated document
      if (data.documentId) {
        router.push(`/editor/${data.documentId}`)
      }
    } catch (error) {
      toast.dismiss(toastId)
      const message = error instanceof Error ? error.message : 'Translation failed'
      toast.error(message)
      console.error('[Translation] Error:', error)
    } finally {
      setIsTranslating(false)
    }
  }

  const parseLatex = (content: string) => {
    try {
      const titleMatch = content.match(/\\title\{([^}]+)\}/)
      // Use a more robust regex for author that handles nested braces
      const authorMatch = content.match(/\\author\{((?:[^{}]|\{[^{}]*\})*)\}/)
      const abstractMatch = content.match(/\\begin\{abstract\}([\s\S]*?)\end\{abstract\}/)

      // Clean up LaTeX commands from extracted text
      const cleanLatex = (text: string | undefined) => {
        if (!text) return text
        let cleaned = text
        // Recursively remove LaTeX commands with braces
        let prev = ''
        while (prev !== cleaned) {
          prev = cleaned
          cleaned = cleaned
            .replace(/\\textbf\{([^{}]*)\}/g, '$1')
            .replace(/\\textit\{([^{}]*)\}/g, '$1')
            .replace(/\\emph\{([^{}]*)\}/g, '$1')
            .replace(/\\text\{([^{}]*)\}/g, '$1')
            .replace(/\\IEEEauthorblockN\{([^{}]*)\}/g, '$1')
            .replace(/\\IEEEauthorblockA\{([^{}]*)\}/g, '$1')
        }
        return cleaned
          .replace(/\\\\|\\newline/g, ', ')
          .replace(/\s+/g, ' ')
          .trim()
      }

      const title = cleanLatex(titleMatch?.[1]) || 'Untitled'
      const author = cleanLatex(authorMatch?.[1])
      const abstract = cleanLatex(abstractMatch?.[1])

      const sections: ParsedDocument['sections'] = []
      const sectionRegex = /\\section\{([^}]+)\}|\\subsection\{([^}]+)\}/g
      let match

      while ((match = sectionRegex.exec(content)) !== null) {
        sections.push({
          level: match[2] ? 2 : 1,
          title: match[1] || match[2] || '',
          content: ''
        })
      }

      setParsed({ title, author, abstract, sections })
    } catch (error) {
      console.error('Error parsing LaTeX:', error)
    }
  }

  const generatePDF = async () => {
    if (!document?.latexContent) {
      console.error("No LaTeX content to generate PDF")
      return
    }

    setPdfLoading(true)
    try {
      console.log("Generating PDF from LaTeX...")
      const controller = new AbortController()
      const timeoutId = setTimeout(() => {
        controller.abort()
        console.error("PDF generation timed out after 120 seconds")
      }, 120000) // 120s timeout for complex Hindi/CJK documents

      // Construct the payload for our local service, ensuring images are included
      // Only include images that have valid base64 data
      console.log(`[editor-debug] document.metadata:`, JSON.stringify({
        hasMetadata: !!document.metadata,
        hasVisualElements: !!document.metadata?.visualElements,
        visualElementsCount: document.metadata?.visualElements?.length || 0,
        hasEmbeddedImages: document.metadata?.hasEmbeddedImages,
        firstElementHasBase64: (document.metadata?.visualElements?.[0]?.base64?.length ?? 0) > 0 ? 'yes' : 'no'
      }));
      
      const validImages = (document.metadata?.visualElements || [])
        .filter(el => el.base64 && el.base64.length > 0)
        .map(el => ({
          filename: `element_${el.index}.png`,
          base64: el.base64,
          mimeType: el.mimeType || 'image/png'
        }));
      
      console.log(`[editor] Sending ${validImages.length} valid images to compiler`);
      
      // Clean up LaTeX if there are no images but the LaTeX references them
      let latexToCompile = document.latexContent;
      if (validImages.length === 0) {
        // Remove \includegraphics commands for element_N.png files
        latexToCompile = latexToCompile.replace(/\\includegraphics\[[^\]]*\]\{element_\d+\.png\}/g, '% [Image removed - no source data]');
        // Remove textblock environments that contain includegraphics
        latexToCompile = latexToCompile.replace(/\\begin\{textblock\*?\}[^]*?\\includegraphics[^]*?\\end\{textblock\*?\}/g, '');
        // Clean up multiple empty lines
        latexToCompile = latexToCompile.replace(/\n\s*\n\s*\n/g, '\n\n');
        console.log('[editor] Cleaned up image references from LaTeX (no valid images)');
      }
      
      const payload = {
        latex: latexToCompile,
        images: validImages
      };

      const response = await fetch("http://localhost:8080/compile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);

      console.log("PDF Response status:", response.status)
      
      if (!response.ok) {
        // Try to parse the JSON error response from our local service
        let errorDetails = "Unknown error"
        try {
          const errorJson = await response.json()
          errorDetails = errorJson.details || errorJson.error || JSON.stringify(errorJson)
        } catch (e) {
          errorDetails = await response.text()
        }
        
        console.error("PDF compilation error:", errorDetails)
        // Use a more descriptive error from our backend
        toast.error(`PDF Compilation Failed: ${errorDetails.split('\\n')[0]}`)
        throw new Error(`PDF compilation failed: ${response.status}`)
      }

      const blob = await response.blob()
      console.log("PDF blob received:", blob.size, "bytes, type:", blob.type)
      
      if (blob.size === 0) {
        throw new Error("Generated PDF is empty")
      }

      const pdfBlobUrl = URL.createObjectURL(blob)
      console.log("PDF URL created:", pdfBlobUrl)
      setPdfUrl(pdfBlobUrl)
      toast.success("PDF generated successfully!")
    } catch (error) {
      console.error("Error generating PDF:", error)
      let message = "Unknown error"
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          message = "PDF generation timed out. The document may be too complex. Try clicking Recompile."
        } else {
          message = error.message
        }
      }
      toast.error(`Failed to generate PDF: ${message}`)
      setPdfUrl(null)
    } finally {
      setPdfLoading(false)
    }
  }

  useEffect(() => {
    if (document?.latexContent) {
      parseLatex(document.latexContent)
      generatePDF()
    }
  }, [document])

  const handleSend = async () => {
    if (!input.trim() || !document?.id) return

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      timestamp: new Date()
    }

    setMessages(prev => [...prev, userMessage])
    const instruction = input
    setInput("")
    setIsProcessing(true)

    try {
      // Call the edit API to actually modify the document
      const response = await fetch(`/api/documents/${document.id}/edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: instruction,
          chatHistory: messages.map(m => ({ role: m.role, content: m.content }))
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        
        // Handle specific error codes
        if (errorData.code === 'INSUFFICIENT_CREDITS') {
          throw new Error(`Insufficient credits. You have ${errorData.credits} credits, but editing requires 2.`)
        }
        
        throw new Error(errorData.error || 'Failed to edit document')
      }

      const data = await response.json()

      if (data.success && data.document) {
        // Update local document state - this triggers PDF regeneration via useEffect
        setDocument(data.document)
        
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: `✅ Document updated successfully!\n\n${data.message || 'Your changes have been applied.'}\n\nRemaining credits: ${data.credits}`,
          timestamp: new Date()
        }
        setMessages(prev => [...prev, assistantMessage])
        toast.success('Document updated!')
      } else if (data.message) {
        // AI couldn't make the edit but provided feedback
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: data.message,
          timestamp: new Date()
        }
        setMessages(prev => [...prev, assistantMessage])
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to edit document'
      toast.error(errorMessage)
      console.error('Error:', error)
      
      // Add error message to chat
      const errorAssistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `❌ ${errorMessage}`,
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorAssistantMessage])
    } finally {
      setIsProcessing(false)
    }
  }

  const handleExampleClick = (prompt: string) => {
    setInput(prompt)
  }

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <div className="border-b bg-card/50 backdrop-blur-sm z-10">
        <div className="max-w-full mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" asChild>
                <Link href="/documents">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back
                </Link>
              </Button>
              <FileText className="w-6 h-6 text-primary" />
              <div>
                <h1 className="text-xl font-bold">{document?.title || 'PDF Editor'}</h1>
                <p className="text-sm text-muted-foreground">
                  {document?.documentType || 'Loading...'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {/* Translation Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isTranslating}
                    title="Translate document (creates new document)"
                  >
                    {isTranslating ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Languages className="w-4 h-4 mr-2" />
                    )}
                    Translate
                    <ChevronDown className="w-3 h-3 ml-1" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[400px] overflow-y-auto">
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <DropdownMenuItem
                      key={lang.code}
                      onClick={() => handleTranslate(lang.code)}
                      disabled={isTranslating}
                    >
                      {lang.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <div className="flex gap-1 bg-muted rounded-lg p-0.5">
                <Button
                  variant={viewMode === 'preview' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('preview')}
                  className="h-7 px-2"
                >
                  <Eye className="w-3 h-3 mr-1" />
                  Preview
                </Button>
                <Button
                  variant={viewMode === 'source' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('source')}
                  className="h-7 px-2"
                >
                  <Code className="w-3 h-3 mr-1" />
                  Source
                </Button>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={onRecompile}
                disabled={isRecompiling}
              >
                {isRecompiling ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4 mr-2" />
                )}
                Recompile
              </Button>
              <Button variant="outline" size="sm" onClick={onDownload} disabled={isDownloading}>
                {isDownloading ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <Download className="w-4 h-4 mr-2" />
                )}
                {isDownloading ? 'Compiling...' : 'Download PDF'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content - Split View */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel - Document Preview/PDF Viewer */}
        <div className="flex-1 border-r overflow-hidden">
          {viewMode === 'preview' ? (
            <div className="h-full overflow-auto bg-muted/20 p-6">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3 }}
                className="bg-white dark:bg-gray-900 rounded-lg shadow-2xl p-8 min-h-full"
              >
                <div className="max-w-4xl mx-auto">
                  {showLatex ? (
                    <pre className="text-xs overflow-x-auto whitespace-pre-wrap font-mono bg-muted p-4 rounded-lg">
                      {document.latexContent}
                    </pre>
                  ) : parsed ? (
                    <div className="space-y-6 prose prose-sm max-w-none dark:prose-invert">
                      <div className="text-center border-b pb-6 mb-6">
                        <h1 className="text-3xl font-bold mb-2">{parsed.title}</h1>
                        {parsed.author && (
                          <p className="text-muted-foreground">{parsed.author}</p>
                        )}
                      </div>

                      {parsed.abstract && (
                        <div>
                          <h2 className="text-xl font-semibold mb-3">Abstract</h2>
                          <p className="text-base leading-relaxed">{parsed.abstract}</p>
                        </div>
                      )}

                      {parsed.sections.map((section, index) => (
                        <div key={index}>
                          <h2 className={cn(
                            "font-semibold mb-3",
                            section.level === 1 ? "text-xl" : section.level === 2 ? "text-lg" : "text-base"
                          )}>
                            {section.title}
                          </h2>
                          <p className="text-base leading-relaxed whitespace-pre-wrap">
                            {section.content}
                          </p>
                        </div>
                      ))}

                      {parsed.sections.length === 0 && !parsed.abstract && document.latexContent && (
                        <div className="prose prose-sm max-w-none">
                          <h2 className="text-xl font-semibold mb-4">Document Content</h2>
                          <pre className="whitespace-pre-wrap text-sm bg-muted/50 p-4 rounded-lg overflow-x-auto">
                            {document.latexContent.substring(0, 5000)}
                            {document.latexContent.length > 5000 && '...'}
                          </pre>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              </motion.div>
            </div>
          ) : (
            <div className="h-full overflow-auto bg-muted/20 flex flex-col">
              {/* PDF Zoom Controls */}
              {pdfUrl && !pdfLoading && (
                <div className="flex items-center justify-center gap-2 p-2 bg-card/50 backdrop-blur-sm border-b">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPdfScale(s => Math.max(0.5, s - 0.1))}
                    disabled={pdfScale <= 0.5}
                    title="Zoom out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </Button>
                  <span className="text-sm font-medium min-w-[60px] text-center">
                    {Math.round(pdfScale * 100)}%
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPdfScale(s => Math.min(2.0, s + 0.1))}
                    disabled={pdfScale >= 2.0}
                    title="Zoom in"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPdfScale(1.0)}
                    className="ml-2"
                    title="Reset zoom"
                  >
                    Reset
                  </Button>
                </div>
              )}
              {pdfLoading ? (
                <div className="flex flex-col items-center justify-center h-full gap-3">
                  <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                  <p className="text-muted-foreground text-sm">Compiling PDF from LaTeX...</p>
                </div>
              ) : pdfUrl && document ? (
                <div className="flex-1 overflow-auto" style={{ transform: `scale(${pdfScale})`, transformOrigin: 'top center' }}>
                  <PDFViewerWithLogo
                    pdfUrl={pdfUrl}
                    documentTitle={document.title}
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
                  <p>No PDF preview available</p>
                  <p className="text-xs text-muted-foreground/60">Check the console for detailed error messages</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Panel - Chat Interface */}
        <div className="w-full md:w-[450px] lg:w-[500px] flex flex-col bg-card border-l">
          <CardHeader className="border-b">
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              AI Editor
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Describe changes and they&apos;ll be applied automatically
            </p>
          </CardHeader>

          {/* Messages */}
          <div
            ref={chatContainerRef}
            className="flex-1 overflow-y-auto p-4 space-y-4"
          >
            {messages.length === 0 && (
              <div className="space-y-4">
                <div className="text-center text-sm text-muted-foreground mb-6">
                  <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-50" />
                  <p className="font-medium mb-2">AI-Powered Document Editing</p>
                  <p>Your instructions will be applied directly to the document:</p>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {examplePrompts.map((prompt, index) => (
                    <motion.button
                      key={index}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.05 }}
                      onClick={() => handleExampleClick(prompt)}
                      className="text-left p-3 rounded-lg border bg-muted/30 hover:bg-muted/50 transition-colors text-sm"
                    >
                      {prompt}
                    </motion.button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn(
                  "flex",
                  message.role === 'user' ? 'justify-end' : 'justify-start'
                )}
              >
                <div
                  className={cn(
                    "max-w-[80%] rounded-lg p-3 text-sm",
                    message.role === 'user'
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  )}
                >
                  {message.content}
                </div>
              </motion.div>
            ))}

            {isProcessing && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-lg p-3 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="border-t p-4 bg-card">
            <div className="flex gap-2">
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    handleSend()
                  }
                }}
                placeholder="Describe your edit (e.g., 'Add a conclusion section')..."
                className="min-h-[80px] resize-none"
              />
              <Button
                onClick={handleSend}
                disabled={!input.trim() || isProcessing}
                size="icon"
                className="h-[80px] w-[80px] shrink-0"
              >
                {isProcessing ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Press Enter to send, Shift+Enter for new line
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
