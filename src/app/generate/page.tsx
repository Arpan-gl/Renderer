"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { FileText, Download, Edit, Sparkles, Loader2, MessageSquare, AlertCircle, Mic, MicOff, Square } from "lucide-react"
import { motion } from "framer-motion"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder"

const documentTypes = [
  { value: "research-paper", label: "Research Paper" },
  { value: "report", label: "Report" },
  { value: "resume", label: "Resume" },
  { value: "slides", label: "Slides" },
  { value: "custom", label: "Custom" },
]

export default function GeneratePage() {
  const router = useRouter()
  const [description, setDescription] = useState("")
  const [documentType, setDocumentType] = useState("research-paper")
  const [isGenerating, setIsGenerating] = useState(false)
  const [generated, setGenerated] = useState(false)
  const [documentId, setDocumentId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creditsRemaining, setCreditsRemaining] = useState<number | null>(null)

  // Voice recording hook
  const {
    isRecording,
    isProcessing,
    startRecording,
    stopRecording,
    cancelRecording,
    recordingDuration,
    error: voiceError,
  } = useVoiceRecorder({
    maxDurationMs: 120000, // 2 minutes max
    onTranscription: (text) => {
      // Append transcribed text to description
      setDescription((prev) => {
        const separator = prev.trim() ? ' ' : '';
        return prev + separator + text;
      });
      toast.success("Voice transcribed successfully!");
    },
    onError: (errorMessage) => {
      toast.error(errorMessage);
    },
  });

  // Format recording duration as MM:SS
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleGenerate = async () => {
    if (!description.trim()) {
      toast.error("Please enter a description for your document")
      return
    }

    setIsGenerating(true)
    setError(null)

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: description,
          documentType,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        if (response.status === 401) {
          toast.error("Please sign in to generate documents")
          router.push('/auth/signin')
          return
        }
        if (response.status === 402) {
          toast.error(`Insufficient credits. You need ${data.required} credits but only have ${data.current}`)
          setError(`Insufficient credits. You need ${data.required} credits but only have ${data.current}.`)
          setIsGenerating(false)
          return
        }
        throw new Error(data.error || 'Failed to generate document')
      }

      setDocumentId(data.documentId)
      setCreditsRemaining(data.creditsRemaining)
      setGenerated(true)
      toast.success("Document generated successfully!")
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to generate document'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="text-center mb-12"
        >
          <h1 className="text-4xl font-bold mb-4">Generate PDF Document</h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Describe what you want to create and our AI will generate a professional PDF document for you.
          </p>
        </motion.div>

        {!generated ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="max-w-2xl mx-auto"
          >
            <Card className="border-2 shadow-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-primary" />
                  Create New Document
                </CardTitle>
                <CardDescription>
                  Tell us what kind of document you need and we'll generate it for you.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Document Type Selection */}
                <div className="space-y-2">
                  <Label htmlFor="type">Document Type</Label>
                  <Select value={documentType} onValueChange={setDocumentType}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select document type" />
                    </SelectTrigger>
                    <SelectContent>
                      {documentTypes.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Description */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="description">Description</Label>
                    <div className="flex items-center gap-2">
                      {isRecording && (
                        <span className="text-sm text-red-500 font-medium animate-pulse">
                          ● Recording {formatDuration(recordingDuration)}
                        </span>
                      )}
                      {isProcessing && (
                        <span className="text-sm text-muted-foreground flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Transcribing...
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="relative">
                    <Textarea
                      id="description"
                      placeholder="Example: Create a research paper on water pollution using IoT and AI. Include abstract, introduction, methodology, results, and conclusion sections."
                      className="min-h-[150px] resize-none pr-14"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      disabled={isRecording || isProcessing}
                    />
                    <div className="absolute right-2 bottom-2 flex flex-col gap-1">
                      {!isRecording ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-9 w-9 rounded-full hover:bg-primary/10"
                          onClick={startRecording}
                          disabled={isProcessing || isGenerating}
                          title="Start voice recording (Free for <5s, 2 credits for 5-30s, 5 credits for >30s)"
                        >
                          {isProcessing ? (
                            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                          ) : (
                            <Mic className="w-5 h-5 text-primary" />
                          )}
                        </Button>
                      ) : (
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="destructive"
                            className="h-9 w-9 rounded-full"
                            onClick={stopRecording}
                            title="Stop recording and transcribe"
                          >
                            <Square className="w-4 h-4 fill-current" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-9 w-9 rounded-full hover:bg-destructive/10"
                            onClick={cancelRecording}
                            title="Cancel recording"
                          >
                            <MicOff className="w-4 h-4 text-destructive" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    💡 Click the microphone to dictate your description. Free for recordings under 5 seconds.
                  </p>
                </div>

                {error && (
                  <div className="flex items-center gap-2 p-4 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive">
                    <AlertCircle className="w-5 h-5" />
                    <p className="text-sm">{error}</p>
                  </div>
                )}

                <Button
                  onClick={handleGenerate}
                  disabled={!description.trim() || isGenerating}
                  size="lg"
                  className="w-full h-12 text-base font-medium"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                      Generating PDF...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5 mr-2" />
                      Generate PDF
                    </>
                  )}
                </Button>

                {creditsRemaining !== null && (
                  <p className="text-sm text-muted-foreground text-center">
                    Credits remaining: {creditsRemaining}
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Example prompts */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.4 }}
              className="mt-8"
            >
              <Card className="bg-muted/30 border-dashed">
                <CardHeader>
                  <CardTitle className="text-lg">💡 Example Prompts</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 bg-background rounded-lg border">
                      <p className="text-sm font-medium mb-2">Research Paper</p>
                      <p className="text-sm text-muted-foreground">
                        "Create a research paper on machine learning applications in healthcare with IEEE format, including abstract, introduction, related work, methodology, results, and conclusion."
                      </p>
                    </div>
                    <div className="p-4 bg-background rounded-lg border">
                      <p className="text-sm font-medium mb-2">Report</p>
                      <p className="text-sm text-muted-foreground">
                        "Generate a quarterly business report with executive summary, key metrics, challenges, and recommendations."
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
            className="max-w-6xl mx-auto"
          >
            <Card className="border-2 shadow-xl">
              <CardHeader>
                <CardTitle className="text-2xl flex items-center gap-2">
                  <FileText className="w-6 h-6 text-primary" />
                  PDF Generated Successfully!
                </CardTitle>
                <CardDescription>
                  Your document is ready. You can download it or edit it using our chat interface.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* PDF Preview Placeholder */}
                <div className="border-2 border-dashed border-muted-foreground/30 rounded-lg bg-muted/20 p-12 text-center">
                  <FileText className="w-16 h-16 mx-auto mb-4 text-muted-foreground/50" />
                  <p className="text-lg font-medium mb-2">PDF Preview</p>
                  <p className="text-sm text-muted-foreground">
                    Your generated PDF will appear here
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-4">
                  <Button
                    size="lg"
                    variant="outline"
                    className="flex-1 h-12"
                    asChild
                  >
                    <Link href={`/view/${documentId}`}>
                      <Download className="w-5 h-5 mr-2" />
                      Download PDF
                    </Link>
                  </Button>
                  <Button
                    size="lg"
                    className="flex-1 h-12"
                    asChild
                  >
                    <Link href={`/editor/${documentId}`}>
                      <Edit className="w-5 h-5 mr-2" />
                      Edit PDF
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </div>
    </div>
  )
}

