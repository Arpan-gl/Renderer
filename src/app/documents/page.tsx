"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FileText, Download, Edit, Calendar, FileType, Search, MessageSquare, Loader2, AlertCircle } from "lucide-react"
import { motion } from "framer-motion"
import Link from "next/link"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

interface Document {
  id: string
  title: string
  documentType: string
  createdAt: string
  updatedAt: string
}

const documentTypeColors: Record<string, string> = {
  "Research Paper": "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  "Report": "bg-green-500/10 text-green-600 dark:text-green-400",
  "Resume": "bg-purple-500/10 text-purple-600 dark:text-purple-400",
  "Slides": "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  "Custom": "bg-gray-500/10 text-gray-600 dark:text-gray-400",
}

export default function DocumentsPage() {
  const router = useRouter()
  const [searchQuery, setSearchQuery] = useState("")
  const [filterType, setFilterType] = useState<string>("all")
  const [documents, setDocuments] = useState<Document[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchDocuments()
  }, [])

  const fetchDocuments = async () => {
    try {
      setLoading(true)
      setError(null)
      
      const response = await fetch('/api/documents')
      
      if (!response.ok) {
        if (response.status === 401) {
          toast.error("Please sign in to view documents")
          router.push('/auth/signin')
          return
        }
        throw new Error('Failed to fetch documents')
      }

      const data = await response.json()
      setDocuments(data.documents || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents')
      toast.error('Failed to load documents')
    } finally {
      setLoading(false)
    }
  }

  const filteredDocuments = documents.filter((doc) => {
    const matchesSearch = doc.title.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesType = filterType === "all" || doc.documentType === filterType
    return matchesSearch && matchesType
  })

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date)
  }

  const getTypeOptions = () => {
    const types = Array.from(new Set(documents.map((doc) => doc.documentType)))
    return types
  }

  const getTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      'research-paper': 'Research Paper',
      'report': 'Report',
      'resume': 'Resume',
      'slides': 'Slides',
      'custom': 'Custom',
    }
    return labels[type] || type
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20">
      {/* Navigation Header with Logo */}
      <nav className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4">
          <div className="flex h-16 items-center justify-between">
            <Link href="/" className="flex items-center space-x-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
                <MessageSquare className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-xl font-bold">Play DocuChat</span>
            </Link>
            <Button variant="ghost" asChild>
              <Link href="/dashboard">Dashboard</Link>
            </Button>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-8"
        >
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight mb-2">
                Your
                <span className="bg-gradient-to-r from-primary via-primary/80 to-primary/60 bg-clip-text text-transparent">
                  {" "}Documents
                </span>
              </h1>
              <p className="text-xl text-muted-foreground">
                Manage and access all your generated PDFs
              </p>
            </div>
            <Button size="lg" asChild>
              <Link href="/generate">
                <FileText className="w-5 h-5 mr-2" />
                Create New
              </Link>
            </Button>
          </div>

          {/* Search and Filter */}
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <Input
                placeholder="Search documents..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-12"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button
                variant={filterType === "all" ? "default" : "outline"}
                onClick={() => setFilterType("all")}
              >
                All
              </Button>
              {getTypeOptions().map((type) => (
                <Button
                  key={type}
                  variant={filterType === type ? "default" : "outline"}
                  onClick={() => setFilterType(type)}
                >
                  {type}
                </Button>
              ))}
            </div>
          </div>
        </motion.div>

        {/* Loading State */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <span className="ml-2 text-muted-foreground">Loading documents...</span>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center py-16">
            <div className="text-center">
              <AlertCircle className="w-12 h-12 mx-auto mb-4 text-destructive" />
              <h3 className="text-lg font-semibold mb-2">Error loading documents</h3>
              <p className="text-muted-foreground mb-4">{error}</p>
              <Button onClick={fetchDocuments}>Try Again</Button>
            </div>
          </div>
        ) : filteredDocuments.length === 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
            className="text-center py-16"
          >
            <FileText className="w-16 h-16 mx-auto mb-4 text-muted-foreground/50" />
            <h3 className="text-xl font-semibold mb-2">No documents found</h3>
            <p className="text-muted-foreground mb-6">
              {searchQuery || filterType !== "all"
                ? "Try adjusting your search or filters"
                : "Create your first document to get started"}
            </p>
            {!searchQuery && filterType === "all" && (
              <Button size="lg" asChild>
                <Link href="/generate">
                  <FileText className="w-5 h-5 mr-2" />
                  Create Your First Document
                </Link>
              </Button>
            )}
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDocuments.map((doc, index) => (
              <motion.div
                key={doc.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: index * 0.1 }}
              >
                <Card className="h-full hover:shadow-lg transition-all duration-300 hover:-translate-y-1 border-border/50">
                  <CardHeader>
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex-1">
                        <CardTitle className="text-lg mb-2 line-clamp-2">
                          {doc.title}
                        </CardTitle>
                        <Badge
                          className={documentTypeColors[getTypeLabel(doc.documentType)] || documentTypeColors["Custom"]}
                        >
                          <FileType className="w-3 h-3 mr-1" />
                          {getTypeLabel(doc.documentType)}
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center text-sm text-muted-foreground mb-4">
                      <Calendar className="w-4 h-4 mr-2" />
                      Last edited {formatDate(doc.updatedAt)}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        asChild
                      >
                        <Link href={`/view/${doc.id}`}>
                          <FileText className="w-4 h-4 mr-2" />
                          View
                        </Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        asChild
                      >
                        <Link href={`/editor/${doc.id}`}>
                          <Edit className="w-4 h-4 mr-2" />
                          Edit
                        </Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        asChild
                      >
                        <a href={`/view/${doc.id}`} download>
                          <Download className="w-4 h-4" />
                        </a>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}

        {/* Stats */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="mt-12"
        >
          <Card className="bg-muted/30">
            <CardContent className="pt-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                <div>
                  <div className="text-3xl font-bold text-primary mb-1">
                    {documents.length}
                  </div>
                  <div className="text-sm text-muted-foreground">Total Documents</div>
                </div>
                <div>
                  <div className="text-3xl font-bold text-primary mb-1">
                    {documents.filter((d) => d.documentType === "research-paper").length}
                  </div>
                  <div className="text-sm text-muted-foreground">Research Papers</div>
                </div>
                <div>
                  <div className="text-3xl font-bold text-primary mb-1">
                    {documents.filter((d) => d.documentType === "report").length}
                  </div>
                  <div className="text-sm text-muted-foreground">Reports</div>
                </div>
                <div>
                  <div className="text-3xl font-bold text-primary mb-1">
                    {documents.filter((d) => d.documentType === "resume").length}
                  </div>
                  <div className="text-sm text-muted-foreground">Resumes</div>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}

