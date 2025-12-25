import { NextRequest, NextResponse } from 'next/server'

const TRANSLATION_SERVICE_URL = process.env.TRANSLATION_SERVICE_URL || 'http://localhost:8000'

// Supported languages for translation
export const SUPPORTED_LANGUAGES = [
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

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const targetLang = formData.get('targetLang') as string
    const sourceLang = formData.get('sourceLang') as string || 'english'

    if (!file) {
      return NextResponse.json(
        { error: 'No PDF file provided' },
        { status: 400 }
      )
    }

    if (!targetLang) {
      return NextResponse.json(
        { error: 'Target language is required' },
        { status: 400 }
      )
    }

    // Create FormData to send to translation service
    const translationFormData = new FormData()
    translationFormData.append('file', file)
    translationFormData.append('targetLang', targetLang)
    translationFormData.append('sourceLang', sourceLang)
    translationFormData.append('model', 'gemini')
    translationFormData.append('apiKey', process.env.GEMINI_API_KEY || '')
    translationFormData.append('parallelPages', 'true')
    translationFormData.append('maxWorkers', '10')

    // Call the translation service
    const response = await fetch(`${TRANSLATION_SERVICE_URL}/translate-pdf`, {
      method: 'POST',
      body: translationFormData,
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('Translation service error:', errorText)
      return NextResponse.json(
        { error: `Translation service error: ${response.status}` },
        { status: response.status }
      )
    }

    // The translation service returns a streaming response
    // We need to read the stream and get the final result
    const reader = response.body?.getReader()
    if (!reader) {
      return NextResponse.json(
        { error: 'Failed to read translation response' },
        { status: 500 }
      )
    }

    let lastResult: any = null
    const decoder = new TextDecoder()

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      
      const chunk = decoder.decode(value, { stream: true })
      const lines = chunk.split('\n').filter(line => line.trim())
      
      for (const line of lines) {
        try {
          const parsed = JSON.parse(line)
          lastResult = parsed
        } catch {
          // Skip non-JSON lines
        }
      }
    }

    if (!lastResult) {
      return NextResponse.json(
        { error: 'No translation result received' },
        { status: 500 }
      )
    }

    // Check if translation was successful
    if (lastResult.downloadUrl) {
      // Return the download URL from the translation service
      return NextResponse.json({
        success: true,
        downloadUrl: `${TRANSLATION_SERVICE_URL}${lastResult.downloadUrl}`,
        status: lastResult.status,
        progress: lastResult.progress
      })
    } else if (lastResult.status === 'error' || lastResult.error) {
      return NextResponse.json(
        { error: lastResult.message || lastResult.error || 'Translation failed' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      result: lastResult
    })

  } catch (error) {
    console.error('Translation API error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Translation failed' },
      { status: 500 }
    )
  }
}

// GET endpoint to check translation service health and get supported languages
export async function GET() {
  try {
    const response = await fetch(`${TRANSLATION_SERVICE_URL}/health`)
    const isHealthy = response.ok

    return NextResponse.json({
      healthy: isHealthy,
      serviceUrl: TRANSLATION_SERVICE_URL,
      supportedLanguages: SUPPORTED_LANGUAGES
    })
  } catch (error) {
    return NextResponse.json({
      healthy: false,
      serviceUrl: TRANSLATION_SERVICE_URL,
      supportedLanguages: SUPPORTED_LANGUAGES,
      error: 'Translation service is not available'
    })
  }
}
