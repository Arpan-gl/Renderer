"use client"

import { useState, useEffect, use, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FileText, Download, Share2, Edit, ArrowLeft, Loader2, RefreshCw, AlertCircle } from "lucide-react"
import { motion } from "framer-motion"
import Link from "next/link"

interface Document {
  id: string
  title: string
  documentType: string
  latexContent: string
  prompt: string
  createdAt: string
  updatedAt: string
}

export default function ViewPage({ params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = use(params)
  const [copied, setCopied] = useState(false)
  const [document, setDocument] = useState<Document | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchDocument = useCallback(async () => {
    setLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`/api/documents/${documentId}`)
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        if (response.status === 404) {
          setError("Document not found. It may have been deleted.")
        } else if (response.status === 401) {
          setError("Please sign in to view this document.")
        } else if (response.status === 403) {
          setError("You don't have permission to view this document.")
        } else {
          setError(errorData.error || "Failed to load document. Please try again.")
        }
        return
      }
      
      const data = await response.json()
      
      if (!data.document) {
        setError("Document data is empty or invalid.")
        return
      }
      
      if (!data.document.latexContent) {
        setError("Document content is empty.")
        return
      }
      
      setDocument(data.document)
    } catch (err) {
      setError("Network error. Please check your connection and try again.")
    } finally {
      setLoading(false)
    }
  }, [documentId])

  useEffect(() => {
    fetchDocument()
  }, [documentId, fetchDocument])

  const handleShare = async () => {
    const url = window.location.href
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API not available
    }
  }

  // Parse LaTeX content to extract readable text
  const parseLatexContent = (latex: string) => {
    if (!latex) return { title: "Untitled", sections: [] }
    
    // Extract title
    const titleMatch = latex.match(/\\title\{([^}]+)\}/)
    const title = titleMatch ? titleMatch[1] : "Untitled Document"
    
    // Extract author - handle nested braces like \textbf{...}
    const authorMatch = latex.match(/\\author\{((?:[^{}]|\{[^{}]*\})*)\}/)
    let author = authorMatch ? authorMatch[1] : null
    // Clean up LaTeX commands from author (handle nested braces)
    if (author) {
      let prev = ''
      while (prev !== author) {
        prev = author
        author = author
          .replace(/\\textbf\{([^{}]*)\}/g, '$1')
          .replace(/\\textit\{([^{}]*)\}/g, '$1')
          .replace(/\\emph\{([^{}]*)\}/g, '$1')
          .replace(/\\text\{([^{}]*)\}/g, '$1')
          .replace(/\\IEEEauthorblockN\{([^{}]*)\}/g, '$1')
          .replace(/\\IEEEauthorblockA\{([^{}]*)\}/g, '$1')
      }
      author = author
        .replace(/\\\\|\\newline/g, ', ')
        .replace(/\s+/g, ' ')
        .trim()
    }
    
    // Extract date
    const dateMatch = latex.match(/\\date\{([^}]+)\}/)
    const date = dateMatch ? dateMatch[1] : null
    
    // Extract abstract
    const abstractMatch = latex.match(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/)
    const abstract = abstractMatch ? abstractMatch[1].trim() : null
    
    // Extract sections
    const sections: { level: number; title: string; content: string }[] = []
    const sectionRegex = /\\(section|subsection|subsubsection)\{([^}]+)\}([\s\S]*?)(?=\\(?:section|subsection|subsubsection)\{|\\end\{document\}|$)/g
    
    let match
    while ((match = sectionRegex.exec(latex)) !== null) {
      const level = match[1] === 'section' ? 1 : match[1] === 'subsection' ? 2 : 3
      const sectionTitle = match[2]
      let content = match[3].trim()
      
      // Clean up LaTeX commands for display
      content = content
        .replace(/\\textbf\{([^}]+)\}/g, '$1')
        .replace(/\\textit\{([^}]+)\}/g, '$1')
        .replace(/\\emph\{([^}]+)\}/g, '$1')
        .replace(/\\cite\{[^}]+\}/g, '[citation]')
        .replace(/\\ref\{[^}]+\}/g, '[ref]')
        .replace(/\\label\{[^}]+\}/g, '')
        .replace(/\\begin\{itemize\}/g, '')
        .replace(/\\end\{itemize\}/g, '')
        .replace(/\\begin\{enumerate\}/g, '')
        .replace(/\\end\{enumerate\}/g, '')
        .replace(/\\item\s*/g, '• ')
        .replace(/\\\\/g, '\n')
        .replace(/\\[a-zA-Z]+\{[^}]*\}/g, '')
        .replace(/\\[a-zA-Z]+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      
      if (sectionTitle && content) {
        sections.push({ level, title: sectionTitle, content })
      }
    }
    
    return { title, author, date, abstract, sections }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading document...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20">
        <Card className="max-w-md mx-4">
          <CardHeader className="text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-destructive/10 flex items-center justify-center">
              <AlertCircle className="w-8 h-8 text-destructive" />
            </div>
            <CardTitle>Failed to Load Document</CardTitle>
            <CardDescription className="mt-2">{error}</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3 justify-center">
            <Button variant="outline" asChild>
              <Link href="/documents">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Documents
              </Link>
            </Button>
            <Button onClick={fetchDocument}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!document) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20">
        <Card className="max-w-md mx-4">
          <CardHeader className="text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-destructive/10 flex items-center justify-center">
              <FileText className="w-8 h-8 text-destructive" />
            </div>
            <CardTitle>Document Not Found</CardTitle>
            <CardDescription className="mt-2">
              The document could not be loaded. It may have been deleted or you may not have permission to view it.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3 justify-center">
            <Button variant="outline" asChild>
              <Link href="/documents">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Documents
              </Link>
            </Button>
            <Button onClick={fetchDocument}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const parsed = parseLatexContent(document.latexContent)

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Button variant="ghost" size="sm" asChild>
                <Link href="/documents">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back to Documents
                </Link>
              </Button>
              <div>
                <h1 className="text-3xl font-bold">{document.title}</h1>
                <p className="text-muted-foreground">
                  {document.documentType} • Created {new Date(document.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleShare}
              >
                <Share2 className="w-4 h-4 mr-2" />
                {copied ? "Copied!" : "Share"}
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/editor/${documentId}`}>
                  <Edit className="w-4 h-4 mr-2" />
                  Edit
                </Link>
              </Button>
              <Button size="sm" asChild>
                <a href={`/api/documents/${documentId}/pdf`} download={`${document.title}.pdf`}>
                  <Download className="w-4 h-4 mr-2" />
                  Download PDF
                </a>
              </Button>
            </div>
          </div>
        </motion.div>

        {/* Document Content */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
        >
          <Card className="border-2 shadow-xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="w-6 h-6 text-primary" />
                Document Preview
              </CardTitle>
              <CardDescription>
                Click "Edit" to make changes using our chat interface.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {/* Document Preview */}
              <div className="bg-white dark:bg-gray-900 rounded-lg shadow-inner border-2 border-muted-foreground/20 p-12 min-h-[800px]">
                <div className="max-w-4xl mx-auto">
                  <div className="space-y-8 prose prose-sm max-w-none dark:prose-invert">
                    {/* Title Section */}
                    <div className="text-center border-b pb-8 mb-8">
                      <h1 className="text-4xl font-bold mb-4">{parsed.title}</h1>
                      {parsed.author && (
                        <p className="text-lg text-muted-foreground">{parsed.author}</p>
                      )}
                      {parsed.date && (
                        <p className="text-sm text-muted-foreground mt-2">{parsed.date}</p>
                      )}
                    </div>

                    {/* Abstract */}
                    {parsed.abstract && (
                      <section>
                        <h2 className="text-2xl font-semibold mb-4">Abstract</h2>
                        <p className="text-base leading-relaxed">{parsed.abstract}</p>
                      </section>
                    )}

                    {/* Sections */}
                    {parsed.sections.map((section, index) => (
                      <section key={index}>
                        <h2 
                          className={`font-semibold mb-4 ${
                            section.level === 1 ? 'text-2xl' : 
                            section.level === 2 ? 'text-xl' : 'text-lg'
                          }`}
                        >
                          {section.title}
                        </h2>
                        <p className="text-base leading-relaxed whitespace-pre-wrap">
                          {section.content}
                        </p>
                      </section>
                    ))}

                    {/* If no sections found, show raw LaTeX content */}
                    {parsed.sections.length === 0 && !parsed.abstract && document.latexContent && (
                      <div className="prose prose-sm max-w-none">
                        <h2 className="text-xl font-semibold mb-4">Document Content</h2>
                        <pre className="whitespace-pre-wrap text-sm bg-muted/50 p-4 rounded-lg overflow-x-auto">
                          {document.latexContent.substring(0, 5000)}
                          {document.latexContent.length > 5000 && '...'}
                        </pre>
                      </div>
                    )}
                    
                    {/* If no content at all */}
                    {parsed.sections.length === 0 && !parsed.abstract && !document.latexContent && (
                      <div className="text-center text-muted-foreground py-12">
                        <p>No document content available.</p>
                        <p className="text-sm mt-2">Click "Edit" to add content.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Raw LaTeX Toggle */}
              <details className="mt-6">
                <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                  View Raw LaTeX Source
                </summary>
                <pre className="mt-4 p-4 bg-muted rounded-lg overflow-x-auto text-xs">
                  <code>{document.latexContent}</code>
                </pre>
              </details>

              {/* Info Banner */}
              <div className="mt-6 p-4 bg-muted/50 rounded-lg border border-border">
                <div className="flex items-start gap-3">
                  <FileText className="w-5 h-5 text-primary mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-medium mb-1">Document Info</p>
                    <p className="text-sm text-muted-foreground">
                      Type: {document.documentType} • 
                      Last updated: {new Date(document.updatedAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}

