"use client"

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Languages, Loader2, Download, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'

const SUPPORTED_LANGUAGES = [
  { code: 'english', name: 'English', nativeName: 'English' },
  { code: 'hindi', name: 'Hindi', nativeName: 'हिंदी' },
  { code: 'spanish', name: 'Spanish', nativeName: 'Español' },
  { code: 'french', name: 'French', nativeName: 'Français' },
  { code: 'german', name: 'German', nativeName: 'Deutsch' },
  { code: 'chinese', name: 'Chinese', nativeName: '中文' },
  { code: 'japanese', name: 'Japanese', nativeName: '日本語' },
  { code: 'korean', name: 'Korean', nativeName: '한국어' },
  { code: 'arabic', name: 'Arabic', nativeName: 'العربية' },
  { code: 'portuguese', name: 'Portuguese', nativeName: 'Português' },
  { code: 'russian', name: 'Russian', nativeName: 'Русский' },
  { code: 'italian', name: 'Italian', nativeName: 'Italiano' },
]

interface TranslateDocumentDialogProps {
  documentId: string
  documentTitle: string
  onTranslationComplete?: (translatedDocId: string) => void
}

export function TranslateDocumentDialog({
  documentId,
  documentTitle,
  onTranslationComplete
}: TranslateDocumentDialogProps) {
  const [open, setOpen] = useState(false)
  const [sourceLang, setSourceLang] = useState('english')
  const [targetLang, setTargetLang] = useState('')
  const [isTranslating, setIsTranslating] = useState(false)
  const [translationResult, setTranslationResult] = useState<{
    success: boolean
    downloadUrl?: string
    translatedDocId?: string
    pdfBase64?: string
  } | null>(null)

  const handleTranslate = async () => {
    if (!targetLang) {
      toast.error('Please select a target language')
      return
    }

    if (sourceLang === targetLang) {
      toast.error('Source and target languages must be different')
      return
    }

    setIsTranslating(true)
    setTranslationResult(null)

    try {
      const response = await fetch(`/api/documents/${documentId}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetLang,
          sourceLang
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Translation failed')
      }

      setTranslationResult({
        success: true,
        downloadUrl: data.downloadUrl,
        translatedDocId: data.translatedDocument?.id,
        pdfBase64: data.pdfBase64
      })

      toast.success(`Document translated to ${targetLang} successfully!`)

      if (onTranslationComplete && data.translatedDocument?.id) {
        onTranslationComplete(data.translatedDocument.id)
      }
    } catch (error) {
      console.error('Translation error:', error)
      toast.error(error instanceof Error ? error.message : 'Translation failed')
      setTranslationResult(null)
    } finally {
      setIsTranslating(false)
    }
  }

  const handleDownload = () => {
    if (translationResult?.pdfBase64) {
      // Create blob from base64
      const byteCharacters = atob(translationResult.pdfBase64)
      const byteNumbers = new Array(byteCharacters.length)
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i)
      }
      const byteArray = new Uint8Array(byteNumbers)
      const blob = new Blob([byteArray], { type: 'application/pdf' })
      
      // Create download link
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${documentTitle}_${targetLang}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } else if (translationResult?.downloadUrl) {
      window.open(translationResult.downloadUrl, '_blank')
    }
  }

  const handleClose = () => {
    setOpen(false)
    setTranslationResult(null)
    setTargetLang('')
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => {
      if (!isOpen) handleClose()
      else setOpen(true)
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Languages className="w-4 h-4" />
          Translate
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Languages className="w-5 h-5" />
            Translate Document
          </DialogTitle>
          <DialogDescription>
            Translate "{documentTitle}" to another language while preserving the formatting.
          </DialogDescription>
        </DialogHeader>

        {translationResult?.success ? (
          <div className="py-6 space-y-4">
            <div className="flex flex-col items-center gap-3 text-center">
              <CheckCircle2 className="w-12 h-12 text-green-500" />
              <p className="font-medium">Translation Complete!</p>
              <p className="text-sm text-muted-foreground">
                Your document has been translated to {SUPPORTED_LANGUAGES.find(l => l.code === targetLang)?.name}.
              </p>
            </div>
            <Button onClick={handleDownload} className="w-full gap-2">
              <Download className="w-4 h-4" />
              Download Translated PDF
            </Button>
          </div>
        ) : (
          <>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="source-lang">Source Language</Label>
                <Select value={sourceLang} onValueChange={setSourceLang} disabled={isTranslating}>
                  <SelectTrigger id="source-lang">
                    <SelectValue placeholder="Select source language" />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <SelectItem key={lang.code} value={lang.code}>
                        <span className="flex items-center gap-2">
                          {lang.name}
                          <span className="text-muted-foreground">({lang.nativeName})</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="target-lang">Target Language</Label>
                <Select value={targetLang} onValueChange={setTargetLang} disabled={isTranslating}>
                  <SelectTrigger id="target-lang">
                    <SelectValue placeholder="Select target language" />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_LANGUAGES.filter(l => l.code !== sourceLang).map((lang) => (
                      <SelectItem key={lang.code} value={lang.code}>
                        <span className="flex items-center gap-2">
                          {lang.name}
                          <span className="text-muted-foreground">({lang.nativeName})</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={handleClose} disabled={isTranslating}>
                Cancel
              </Button>
              <Button onClick={handleTranslate} disabled={isTranslating || !targetLang}>
                {isTranslating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Translating...
                  </>
                ) : (
                  <>
                    <Languages className="w-4 h-4 mr-2" />
                    Translate
                  </>
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
