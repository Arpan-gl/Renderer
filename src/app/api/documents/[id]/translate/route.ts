import { NextRequest, NextResponse } from 'next/server'
import { getDocument, createDocument } from '@/lib/rag'
import { getCurrentUser } from '@/lib/auth'
import { GoogleGenerativeAI } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '')

const XELATEX_LANGUAGES: Record<string, { compiler: string; preamble: string }> = {
  hindi: {
    compiler: 'lualatex',
    preamble: `\\usepackage{fontspec}
\\setmainfont{Noto Sans Devanagari}`
  },
  chinese: {
    compiler: 'xelatex',
    preamble: `\\usepackage{fontspec}
\\usepackage{xeCJK}
\\setmainfont{FreeSerif}
\\setCJKmainfont{Noto Sans CJK SC}`
  },
  japanese: {
    compiler: 'xelatex',
    preamble: `\\usepackage{fontspec}
\\usepackage{xeCJK}
\\setmainfont{FreeSerif}
\\setCJKmainfont{Noto Sans CJK JP}`
  },
  korean: {
    compiler: 'xelatex',
    preamble: `\\usepackage{fontspec}
\\usepackage{xeCJK}
\\setmainfont{FreeSerif}
\\setCJKmainfont{Noto Sans CJK KR}`
  },
  arabic: {
    compiler: 'lualatex',
    preamble: `\\usepackage{fontspec}
\\setmainfont{Noto Sans Arabic}`
  }
}

function cleanHindiLatex(latex: string): string {
  let cleaned = latex
  cleaned = cleaned.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF\u2060-\u206F]/g, '')
  cleaned = cleaned.replace(/[\u0300-\u036F]/g, '')
  cleaned = cleaned.replace(/[□■◆◇○●▪▫►◄▲▼]/g, '')
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
  cleaned = cleaned.replace(/\r\n/g, '\n')
  cleaned = cleaned.replace(/\r/g, '\n')
  return cleaned
}

function generateXeLaTeXDocument(content: string, language: string): string {
  const langConfig = XELATEX_LANGUAGES[language]
  
  // Remove any existing font/language configuration to avoid duplicates
  let cleanContent = content
    .replace(/% Font configuration for \w+\n/g, '')
    .replace(/\\ifdefined\\hindifont[\s\S]*?\\fi\n?/g, '')
    .replace(/\\providecommand\{\\hindifont\}\{\}\n?/g, '')
    .replace(/\\renewcommand\{\\hindifont\}[^\n]*\n?/g, '')
    .replace(/\\newfontfamily\\hindifont[^\n]*\n?/g, '')
    .replace(/\\setTransitionsForDevanagari[^\n]*\n?/g, '')
    .replace(/\\newfontfamily\\arabicfont[^\n]*\n?/g, '')
    .replace(/\\setTransitionsForArabic[^\n]*\n?/g, '')
    .replace(/\\usepackage\{ucharclasses\}\n?/g, '')
    .replace(/\\usepackage\{fontspec\}\n?/g, '')
    .replace(/\\usepackage\{polyglossia\}\n?/g, '')
    .replace(/\\usepackage\[[^\]]*\]\{babel\}\n?/g, '')
    .replace(/\\setmainlanguage\{[^}]+\}\n?/g, '')
    .replace(/\\setmainfont(\[[^\]]*\])?\{[^}]+\}\n?/g, '')
  
  // Check if document already has proper structure
  const hasDocumentClass = cleanContent.includes('\\documentclass')
  const hasBeginDocument = cleanContent.includes('\\begin{document}')
  
  // Check for incompatible document classes (IEEEtran doesn't work well with XeLaTeX)
  const isIEEE = cleanContent.includes('IEEEtran') || cleanContent.includes('\\IEEEauthorblock')
  
  if (isIEEE) {
    // For IEEE documents, we need to convert to a simpler format
    // Extract the body content
    const bodyMatch = cleanContent.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/)
    let body = bodyMatch ? bodyMatch[1].trim() : content
    
    // Remove IEEE-specific commands and replace with simpler alternatives
    body = body.replace(/\\IEEEauthorblockN\{([^}]*)\}/g, '\\textbf{$1}')
    body = body.replace(/\\IEEEauthorblockA\{([^}]*)\}/g, '\\\\ \\textit{$1}')
    body = body.replace(/\\IEEEkeywords\{([^}]*)\}/g, '\\textbf{Keywords:} $1')
    body = body.replace(/\\IEEEpeerreviewmaketitle/g, '')
    body = body.replace(/\\IEEEPARstart\{([^}]*)\}\{([^}]*)\}/g, '$1$2')
    body = body.replace(/\\textsuperscript\{(st|nd|rd|th)\}/g, '$^{\\text{$1}}$')
    body = body.replace(/\\thanks\{[^}]*\}/g, '')
    body = body.replace(/\\IEEEoverridecommandlockouts/g, '')
    body = body.replace(/\\IEEEaftertitletext\{[^}]*\}/g, '')
    
    // Remove any remaining IEEE commands
    body = body.replace(/\\IEEE[a-zA-Z]+(\{[^}]*\})?/g, '')
    
    return `\\documentclass[12pt]{article}
\\usepackage[margin=1in]{geometry}
\\usepackage{graphicx}
\\usepackage{amsmath}
\\usepackage{amssymb}
\\usepackage{hyperref}
${langConfig.preamble}

\\begin{document}
${body}
\\end{document}`
  }
  
  if (hasDocumentClass && hasBeginDocument) {
    // Insert our preamble after documentclass but before begin{document}
    const beginDocIndex = cleanContent.indexOf('\\begin{document}')
    const preamblePart = cleanContent.substring(0, beginDocIndex)
    const documentPart = cleanContent.substring(beginDocIndex)
    
    // Add fontspec and ucharclasses after any existing usepackage statements
    const fontPreamble = `
% Font configuration for ${language}
${langConfig.preamble}
`
    return preamblePart + fontPreamble + documentPart
  }
  
  // Fallback: extract body and create new document
  const bodyMatch = cleanContent.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/)
  const body = bodyMatch ? bodyMatch[1].trim() : cleanContent
  
  return `\\documentclass[12pt]{article}
\\usepackage[margin=1in]{geometry}
${langConfig.preamble}

\\begin{document}
${body}
\\end{document}`
}

async function translateLatexContent(latexContent: string, targetLanguage: string): Promise<string> {
  // Use gemini-2.0-flash-exp which is available in the Gemini API
  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash-exp' })
  
  const prompt = `You are a LaTeX document translator. Translate the following LaTeX document to ${targetLanguage}.

CRITICAL RULES - FOLLOW EXACTLY:

1. KEEP LaTeX COMMAND SYNTAX UNCHANGED but TRANSLATE TEXT INSIDE:
   - Keep command names like \\section, \\title, \\author, \\textbf, etc.
   - BUT translate the TEXT CONTENT inside the braces
   - Example: \\title{Smart Smog Mitigation} → \\title{स्मार्ट धुंध शमन}
   - Example: \\section{Introduction} → \\section{परिचय}
   - Example: \\textbf{Abstract} → \\textbf{सारांश}

2. DO NOT TRANSLATE (keep exactly as-is):
   - Email addresses (e.g., john@example.com)
   - URLs and web addresses
   - File paths and filenames
   - Author names (e.g., "Alex Rivers" stays as "Alex Rivers")  
   - Institution names
   - Technical abbreviations (AI, ML, CNN, LSTM, PM2.5, TCN, IoT, etc.)
   - Mathematical formulas and symbols
   - Numbers and dates
   - Variable names and code
   - Package names and LaTeX options

3. TRANSLATE TO ${targetLanguage}:
   - Title text (inside \\title{})
   - Section headings (inside \\section{}, \\subsection{}, etc.)
   - Paragraph content
   - Abstract text
   - All descriptive/narrative text
   - Figure captions
   - Table captions

4. LANGUAGE FORMAT:
   - For Hindi: Use ONLY Devanagari script (हिंदी), NOT romanized Hindi
   - For Chinese: Use simplified Chinese characters  
   - For Arabic: Use Arabic script (right-to-left)
   - For Japanese: Use appropriate Kanji/Hiragana/Katakana

5. DO NOT:
   - Add any new packages
   - Change document structure
   - Add comments
   - Wrap output in code blocks

Return ONLY the translated LaTeX document:
${latexContent}`

  const result = await model.generateContent(prompt)
  const response = await result.response
  let translatedContent = response.text()
  
  translatedContent = translatedContent.replace(/^```latex\n?/i, '')
  translatedContent = translatedContent.replace(/^```\n?/i, '')
  translatedContent = translatedContent.replace(/\n?```$/i, '')
  
  return translatedContent.trim()
}

async function compileWithLocalService(latex: string, compiler: string = 'xelatex'): Promise<{ success: boolean; pdf?: Buffer; error?: string }> {
  try {
    console.log(`[Translation] Compiling with local service on port 8080 using ${compiler}`)
    
    // The local service at port 8080 uses 'latex' key and auto-detects the compiler
    // It returns the PDF directly as application/pdf
    const response = await fetch('http://localhost:8080/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        latex: latex,
        compiler: compiler,
        images: [] // No images for translation
      }),
    })
    
    const contentType = response.headers.get('content-type')
    
    if (response.ok && contentType && contentType.includes('application/pdf')) {
      const arrayBuffer = await response.arrayBuffer()
      const pdfBuffer = Buffer.from(arrayBuffer)
      console.log('[Translation] Compilation successful, PDF size:', pdfBuffer.length)
      return { success: true, pdf: pdfBuffer }
    }
    
    // If not PDF, it's an error response in JSON
    let errorDetails = 'Unknown compilation error'
    try {
      const errorData = await response.json()
      errorDetails = errorData.details || errorData.error || JSON.stringify(errorData)
    } catch {
      errorDetails = await response.text()
    }
    
    console.error('[Translation] Compilation failed:', errorDetails.substring(0, 500))
    return { success: false, error: errorDetails }
    
  } catch (error) {
    console.error('[Translation] Local service error:', error)
    return { success: false, error: `Local service unavailable: ${String(error)}` }
  }
}

async function compileWithExternalService(latex: string): Promise<{ success: boolean; pdf?: Buffer; error?: string }> {
  try {
    const response = await fetch('https://latex.ytotech.com/builds/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        compiler: 'pdflatex',
        resources: [{ main: true, content: latex }]
      }),
    })
    
    if (response.ok) {
      const contentType = response.headers.get('content-type')
      if (contentType && contentType.includes('application/pdf')) {
        const arrayBuffer = await response.arrayBuffer()
        return { success: true, pdf: Buffer.from(arrayBuffer) }
      }
    }
    
    return { success: false, error: await response.text() }
  } catch (error) {
    return { success: false, error: String(error) }
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    const body = await request.json()
    // Accept both targetLanguage and targetLang for compatibility
    const targetLanguage = body.targetLanguage || body.targetLang

    if (!targetLanguage) {
      return NextResponse.json({ error: 'Target language is required' }, { status: 400 })
    }

    console.log('[Translation] Starting translation to', targetLanguage)

    const document = await getDocument(id)
    if (!document) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    const latexContent = document.latexContent
    if (!latexContent) {
      return NextResponse.json({ error: 'Document has no content' }, { status: 400 })
    }

    if (!user.dbUser) {
      return NextResponse.json({ error: 'User not found in database' }, { status: 401 })
    }

    console.log('[Translation] Translating with Gemini...')
    let translatedLatex: string
    try {
      translatedLatex = await translateLatexContent(latexContent, targetLanguage)
    } catch (geminiError) {
      console.error('[Translation] Gemini API error:', geminiError)
      return NextResponse.json(
        { error: 'Translation failed - AI service error', details: String(geminiError) },
        { status: 500 }
      )
    }
    
    const langLower = targetLanguage.toLowerCase()
    const langConfig = XELATEX_LANGUAGES[langLower]
    
    let finalLatex: string
    let compiler: string
    
    if (langConfig) {
      compiler = langConfig.compiler
      if (langLower === 'hindi') {
        translatedLatex = cleanHindiLatex(translatedLatex)
      }
      finalLatex = generateXeLaTeXDocument(translatedLatex, langLower)
    } else {
      compiler = 'pdflatex'
      finalLatex = translatedLatex
    }

    console.log('[Translation] Final LaTeX preview:', finalLatex.substring(0, 500))

    // Try to compile PDF, but don't fail if compilation doesn't work
    // The editor will compile the PDF when the document is opened
    let pdfBase64: string | undefined
    
    let compilationResult = await compileWithLocalService(finalLatex, compiler)
    
    if (!compilationResult.success && !langConfig) {
      console.log('[Translation] Trying external service...')
      compilationResult = await compileWithExternalService(finalLatex)
    }
    
    if (compilationResult.success && compilationResult.pdf) {
      pdfBase64 = Buffer.from(compilationResult.pdf).toString('base64')
      console.log('[Translation] PDF compiled successfully')
    } else {
      console.log('[Translation] PDF compilation failed, document will be created without pre-compiled PDF')
      console.log('[Translation] Compilation error:', compilationResult.error?.substring(0, 200))
    }
    
    const newDocument = await createDocument({
      title: `${document.title} (${targetLanguage})`,
      latexContent: finalLatex,
      documentType: 'translated-document',
      prompt: `Translated from document ${id} to ${targetLanguage}`,
      userId: user.dbUser.id,
      metadata: {
        ...(pdfBase64 && { pdfData: pdfBase64 }),
        sourceDocumentId: id,
        targetLanguage: targetLanguage,
      },
    })

    console.log('[Translation] Created translated document:', newDocument.id)

    return NextResponse.json({
      success: true,
      documentId: newDocument.id,
      translatedDocument: { id: newDocument.id },
      ...(pdfBase64 && { pdfBase64: pdfBase64 }),
      message: `Document translated to ${targetLanguage}`,
    })
    
  } catch (error) {
    console.error('[Translation] Error:', error)
    return NextResponse.json(
      { error: 'Translation failed', details: String(error) },
      { status: 500 }
    )
  }
}
