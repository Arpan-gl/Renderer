import { ImageToPdfConverter } from '@/components/convert/image-to-pdf-converter'
import { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Image to PDF Converter | DocChat',
  description: 'Convert images to formatted PDF documents using AI-powered analysis',
}

export default function ConvertPage() {
  return <ImageToPdfConverter />
}
