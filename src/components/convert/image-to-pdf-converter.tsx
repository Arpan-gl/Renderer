'use client'

import { useState, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Image as ImageIcon, Upload, Loader2, AlertCircle, CheckCircle2, ArrowRight, Sparkles, Zap } from 'lucide-react'
import { motion } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
<<<<<<< Updated upstream
=======

type QualityMode = 'quality' | 'fast'
>>>>>>> Stashed changes

interface ImagePreview {
  url: string
  name: string
  size: number
}

export function ImageToPdfConverter() {
  const [selectedImage, setSelectedImage] = useState<ImagePreview | null>(null)
  const [title, setTitle] = useState('')
  const [isConverting, setIsConverting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [qualityMode, setQualityMode] = useState<QualityMode>('quality')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // Validate file type
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (!allowedTypes.includes(file.type)) {
      setError('Invalid image type. Supported: JPEG, PNG, WebP, GIF')
      toast.error('Invalid image type')
      return
    }

    // Validate file size (5MB)
    if (file.size > 5 * 1024 * 1024) {
      setError('Image file too large. Maximum 5MB allowed.')
      toast.error('File too large')
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      setSelectedImage({
        url: event.target?.result as string,
        name: file.name,
        size: file.size,
      })
      setError(null)
    }
    reader.readAsDataURL(file)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    
    const files = e.dataTransfer.files
    if (files.length > 0) {
      const file = files[0]
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(file)
      
      if (fileInputRef.current) {
        fileInputRef.current.files = dataTransfer.files
        const event = new Event('change', { bubbles: true })
        fileInputRef.current.dispatchEvent(event)
      }
    }
  }

  const handleConvert = async () => {
    if (!selectedImage) {
      setError('Please select an image first')
      return
    }

    if (!title.trim()) {
      setError('Please enter a document title')
      return
    }

    setIsConverting(true)
    setError(null)

    try {
      // Get the file from input
      if (!fileInputRef.current?.files?.[0]) {
        throw new Error('File not found')
      }

      const formData = new FormData()
      formData.append('image', fileInputRef.current.files[0])
      formData.append('title', title)
      formData.append('quality', qualityMode)

      const response = await fetch('/api/convert/image-to-pdf', {
        method: 'POST',
        body: formData,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Conversion failed')
      }

      toast.success('Image converted successfully!')
      
      // Redirect to editor
      router.push(`/editor/${data.documentId}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      setError(message)
      toast.error(message)
    } finally {
      setIsConverting(false)
    }
  }

  const handleRemoveImage = () => {
    setSelectedImage(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-12"
        >
          <div className="flex items-center justify-center gap-3 mb-4">
            <ImageIcon className="h-8 w-8 text-blue-500" />
            <h1 className="text-4xl font-bold text-white">Image to PDF</h1>
          </div>
          <p className="text-slate-400 text-lg">
            Convert any image to a formatted PDF document. Our AI will analyze the image and preserve all formatting.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Image Upload Section */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 }}
          >
            <Card className="h-full border-slate-700 bg-slate-800/50">
              <CardHeader>
                <CardTitle>1. Upload Image</CardTitle>
                <CardDescription>
                  Select a document image to convert
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Upload Area */}
                <div
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
                    selectedImage
                      ? 'border-green-500/50 bg-green-500/10'
                      : 'border-slate-600 bg-slate-900/50 hover:border-slate-500 hover:bg-slate-900'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    className="hidden"
                  />

                  {selectedImage ? (
                    <div className="space-y-2">
                      <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto" />
                      <p className="text-white font-medium">Image selected</p>
                      <p className="text-slate-400 text-sm">{selectedImage.name}</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Upload className="h-12 w-12 text-slate-500 mx-auto" />
                      <p className="text-white font-medium">Drag and drop your image</p>
                      <p className="text-slate-400 text-sm">or click to select from your device</p>
                      <p className="text-slate-500 text-xs mt-2">Supported: JPEG, PNG, WebP, GIF (Max 5MB)</p>
                    </div>
                  )}
                </div>

                {/* Image Preview */}
                {selectedImage && (
                  <div className="space-y-3">
                    <div className="relative aspect-square bg-slate-700 rounded-lg overflow-hidden">
                      <img
                        src={selectedImage.url}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRemoveImage}
                      className="w-full text-slate-300 border-slate-600 hover:bg-slate-700"
                    >
                      Remove Image
                    </Button>
                  </div>
                )}

                {error && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex gap-2 p-3 bg-red-500/10 border border-red-500/30 rounded-lg"
                  >
                    <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
                    <p className="text-red-400 text-sm">{error}</p>
                  </motion.div>
                )}
              </CardContent>
            </Card>
          </motion.div>

          {/* Title & Convert Section */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 }}
            className="space-y-6"
          >
            {/* Title Input */}
            <Card className="border-slate-700 bg-slate-800/50">
              <CardHeader>
                <CardTitle>2. Document Title</CardTitle>
                <CardDescription>
                  Name for your converted document
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="title" className="text-slate-200">
                    Title
                  </Label>
                  <Input
                    id="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Meeting Notes, Contract, Invoice"
                    className="bg-slate-900 border-slate-600 text-white placeholder:text-slate-500"
                  />
                </div>
                <p className="text-slate-400 text-sm">
                  If left empty, the title will be extracted from the document.
                </p>
              </CardContent>
            </Card>

            {/* Quality Mode Toggle */}
            <Card className="border-slate-700 bg-slate-800/50">
              <CardHeader>
                <CardTitle>3. Processing Mode</CardTitle>
                <CardDescription>
                  Choose between quality and speed
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setQualityMode('quality')}
                    className={`p-4 rounded-lg border-2 transition-all ${
                      qualityMode === 'quality'
                        ? 'border-blue-500 bg-blue-500/20 text-white'
                        : 'border-slate-600 bg-slate-900/50 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <Sparkles className={`h-6 w-6 mx-auto mb-2 ${qualityMode === 'quality' ? 'text-blue-400' : 'text-slate-500'}`} />
                    <div className="font-medium">Quality</div>
                    <div className="text-xs mt-1 opacity-70">Best accuracy</div>
                    <div className="text-xs mt-1 text-amber-400">5 credits</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQualityMode('fast')}
                    className={`p-4 rounded-lg border-2 transition-all ${
                      qualityMode === 'fast'
                        ? 'border-green-500 bg-green-500/20 text-white'
                        : 'border-slate-600 bg-slate-900/50 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <Zap className={`h-6 w-6 mx-auto mb-2 ${qualityMode === 'fast' ? 'text-green-400' : 'text-slate-500'}`} />
                    <div className="font-medium">Fast</div>
                    <div className="text-xs mt-1 opacity-70">Quick processing</div>
                    <div className="text-xs mt-1 text-green-400">3 credits</div>
                  </button>
                </div>
                <p className="text-slate-400 text-xs">
                  {qualityMode === 'quality' 
                    ? 'Uses Gemini 3 Pro + Document AI for best accuracy with logos, signatures, and complex layouts.'
                    : 'Uses Gemini 3 Flash for faster processing. Good for simple documents.'}
                </p>
              </CardContent>
            </Card>

            {/* How It Works */}
            <Card className="border-slate-700 bg-slate-800/50">
              <CardHeader>
                <CardTitle className="text-base">How It Works</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm text-slate-300">
                  <li className="flex gap-2">
                    <span className="text-blue-400 font-bold">1.</span>
                    <span>AI analyzes your image using vision capabilities</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-blue-400 font-bold">2.</span>
                    <span>Extracts text, logos, signatures with precise positions</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-blue-400 font-bold">3.</span>
                    <span>Generates formatted LaTeX with image placeholders</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-blue-400 font-bold">4.</span>
                    <span>Compiles PDF and overlays images at exact positions</span>
                  </li>
                </ul>
              </CardContent>
            </Card>

            {/* Convert Button */}
            <Button
              onClick={handleConvert}
              disabled={!selectedImage || !title.trim() || isConverting}
              size="lg"
              className="w-full bg-blue-600 hover:bg-blue-700 text-white"
            >
              {isConverting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Converting...
                </>
              ) : (
                <>
                  Convert to PDF
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </motion.div>
        </div>

        {/* Features */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mt-12 grid md:grid-cols-3 gap-6"
        >
          <Card className="border-slate-700 bg-slate-800/50">
            <CardHeader>
              <CardTitle className="text-base">Logo & Signature Preservation</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-slate-400">
              Detects and preserves logos, signatures, stamps, and images at their exact positions
            </CardContent>
          </Card>

          <Card className="border-slate-700 bg-slate-800/50">
            <CardHeader>
              <CardTitle className="text-base">Precise Layout Matching</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-slate-400">
              Uses Document AI bounding boxes for pixel-perfect positioning of all elements
            </CardContent>
          </Card>

          <Card className="border-slate-700 bg-slate-800/50">
            <CardHeader>
              <CardTitle className="text-base">Editable Output</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-slate-400">
              Generated document is fully editable, modify content or formatting as needed
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}
