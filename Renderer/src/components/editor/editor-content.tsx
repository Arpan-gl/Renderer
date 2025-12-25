"use client"

import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { FileText, Download, RefreshCw, Code, Send, Loader2, MessageSquare, ArrowLeft, Eye } from "lucide-react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import Link from "next/link"
import { toast } from "sonner"
import { PDFViewerWithLogo } from "@/components/editor/pdf-logo-viewer"
import { TranslateDocumentDialog } from "@/components/translate/translate-document-dialog"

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
  createdAt: Date
  updatedAt: Date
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
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview')
  const [showLatex, setShowLatex] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)
  const [parsed, setParsed] = useState<ParsedDocument | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [currentDocument, setCurrentDocument] = useState<Document>(initialDocument)
  const chatContainerRef = useRef<HTMLDivElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const examplePrompts = [
    "Make this document more concise",
    "Add more technical details",
    "Simplify the language",
    "Add a summary section",
  ]

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const parseLatex = (content: string) => {
    try {
      const titleMatch = content.match(/\\title\{([^}]+)\}/)
      const authorMatch = content.match(/\\author\{([^}]+)\}/)
      const abstractMatch = content.match(/\\begin\{abstract\}([\s\S]*?)\end\{abstract\}/)

      const title = titleMatch?.[1] || 'Untitled'
      const author = authorMatch?.[1]
      const abstract = abstractMatch?.[1]?.trim()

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
      console.error('Error parsing content:', error)
    }
  }

  const generatePDF = async () => {
    if (!currentDocument?.latexContent) {
      console.error("No content to generate PDF")
      return
    }

    setPdfLoading(true)
    try {
      console.log("Generating PDF...")
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30000)
      
      const response = await fetch("https://latex.ytotech.com/builds/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          compiler: "pdflatex",
          resources: [{ main: true, content: currentDocument.latexContent }]
        }),
        signal: controller.signal
      })
      
      clearTimeout(timeoutId)

      console.log("PDF Response status:", response.status)
      
      if (!response.ok) {
        const errorText = await response.text()
        console.error("PDF compilation error:", errorText)
        throw new Error(`PDF compilation failed: ${response.status}`)
      }

      const blob = await response.blob()
      console.log("PDF blob received:", blob.size, "bytes, type:", blob.type)
      
      if (blob.size === 0) {
        throw new Error("Generated PDF is empty")
      }

      const url = URL.createObjectURL(blob)
      console.log("PDF URL created:", url)
      setPdfUrl(url)
      toast.success("PDF generated successfully!")
    } catch (error) {
      console.error("Error generating PDF:", error)
      const message = error instanceof Error ? error.message : "Unknown error"
      toast.error(`Failed to generate PDF: ${message}`)
      setPdfUrl(null)
    } finally {
      setPdfLoading(false)
    }
  }

  useEffect(() => {
    if (currentDocument?.latexContent) {
      parseLatex(currentDocument.latexContent)
      generatePDF()
    }
  }, [currentDocument])

  const handleSend = async () => {
    if (!input.trim()) return

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      timestamp: new Date()
    }

    setMessages(prev => [...prev, userMessage])
    setInput("")
    setIsProcessing(true)

    try {
      // Call the document edit API to modify the document
      const response = await fetch(`/api/documents/${currentDocument.id}/edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: input,
          chatHistory: messages.map(m => ({ role: m.role, content: m.content }))
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to edit document');
      }

      let assistantContent = '';
      
      if (data.success && data.document) {
        // Document was updated - update local state
        assistantContent = data.message || 'Document updated successfully! The changes have been applied.';
        
        // Update the document state with new content
        if (data.document.latexContent) {
          // Update local document state properly using setState
          setCurrentDocument(prev => ({
            ...prev,
            latexContent: data.document.latexContent,
            title: data.document.title || prev.title,
            updatedAt: new Date()
          }));
          
          // Re-parse the new content
          parseLatex(data.document.latexContent);
          
          // Regenerate PDF with new content
          setPdfLoading(true);
          try {
            const pdfResponse = await fetch("https://latex.ytotech.com/builds/sync", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                compiler: "pdflatex",
                resources: [{ main: true, content: data.document.latexContent }]
              })
            });
            
            if (pdfResponse.ok) {
              const blob = await pdfResponse.blob();
              if (blob.size > 0) {
                const url = URL.createObjectURL(blob);
                setPdfUrl(url);
                toast.success('Document updated and PDF regenerated!');
              }
            }
          } catch (pdfError) {
            console.error('PDF regeneration error:', pdfError);
          } finally {
            setPdfLoading(false);
          }
        }
      } else {
        // AI returned a message but didn't edit (e.g., clarification needed)
        assistantContent = data.message || 'I understand your request. Could you provide more details?';
      }

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: assistantContent,
        timestamp: new Date()
      }

      setMessages(prev => [...prev, assistantMessage])
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to edit document';
      toast.error(errorMessage)
      console.error('Error:', error)
      
      // Add error message to chat
      const errorMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `Sorry, I couldn't apply the changes: ${errorMessage}`,
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorMsg])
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
                <h1 className="text-xl font-bold">{currentDocument?.title || 'PDF Editor'}</h1>
                <p className="text-sm text-muted-foreground">
                  {currentDocument?.documentType || 'Loading...'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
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
              <TranslateDocumentDialog
                documentId={currentDocument?.id || ''}
                documentTitle={currentDocument?.title || 'Document'}
              />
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
                      {currentDocument.latexContent}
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

                      {parsed.sections.length === 0 && !parsed.abstract && currentDocument.latexContent && (
                        <div className="prose prose-sm max-w-none">
                          <h2 className="text-xl font-semibold mb-4">Document Content</h2>
                          <pre className="whitespace-pre-wrap text-sm bg-muted/50 p-4 rounded-lg overflow-x-auto">
                            {currentDocument.latexContent.substring(0, 5000)}
                            {currentDocument.latexContent.length > 5000 && '...'}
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
              {pdfLoading ? (
                <div className="flex flex-col items-center justify-center h-full gap-3">
                  <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                  <p className="text-muted-foreground text-sm">Generating PDF...</p>
                </div>
              ) : pdfUrl && document ? (
                <PDFViewerWithLogo
                  pdfUrl={pdfUrl}
                  documentTitle={currentDocument.title}
                />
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
              Chat Editor
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Describe the changes you want to make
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
                  <p className="font-medium mb-2">Start editing by chatting</p>
                  <p>Try one of these example prompts:</p>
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
                placeholder="Describe the changes you want to make..."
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
