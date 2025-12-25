import { NextRequest, NextResponse } from 'next/server'
import { PDFDocument } from 'pdf-lib'

interface LogoPosition {
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export async function POST(request: NextRequest) {
  try {
    const { pdfBase64, logoImage, logoPosition, documentTitle } = await request.json()

    if (!pdfBase64 || !logoImage || !logoPosition) {
      return NextResponse.json(
        { error: 'Missing required parameters: pdfBase64, logoImage, logoPosition' },
        { status: 400 }
      )
    }

    // Convert base64 PDF to bytes
    const pdfBytes = Buffer.from(pdfBase64, 'base64')
    const pdfDoc = await PDFDocument.load(pdfBytes)

    // Convert base64 logo to image
    const logoBase64 = logoImage.includes(',') ? logoImage.split(',')[1] : logoImage
    const logoBytes = Buffer.from(logoBase64, 'base64')

    // Determine image type and embed
    let embeddedImage
    try {
      // Try PNG first
      embeddedImage = await pdfDoc.embedPng(logoBytes)
    } catch {
      try {
        // Fallback to JPG
        embeddedImage = await pdfDoc.embedJpg(logoBytes)
      } catch (error) {
        console.error('Failed to embed image as PNG or JPG:', error)
        return NextResponse.json(
          { error: 'Invalid image format. Please use PNG or JPG.' },
          { status: 400 }
        )
      }
    }

    // Get all pages
    const pages = pdfDoc.getPages()

    // Overlay logo on each page
    for (const page of pages) {
      const { width, height } = page.getSize()

      // Convert position from screen coords to PDF coords
      // PDF coords are from bottom-left, screen coords are from top-left
      const pdfX = logoPosition.x
      const pdfY = height - logoPosition.y - logoPosition.height

      try {
        page.drawImage(embeddedImage, {
          x: pdfX,
          y: pdfY,
          width: logoPosition.width,
          height: logoPosition.height,
        })
      } catch (error) {
        console.error('Error drawing image on page:', error)
      }
    }

    // Save the modified PDF
    const pdfWithLogoBytes = await pdfDoc.save()
    const pdfBuffer = Buffer.from(pdfWithLogoBytes)

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${documentTitle}_with_logo.pdf"`,
      },
    })
  } catch (error) {
    console.error('Error overlaying logo:', error)
    return NextResponse.json(
      {
        error: 'Failed to overlay logo on PDF',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}
