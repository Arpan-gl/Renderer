// DEBUG ONLY - Remove in production
// GET /api/documents/[id]/debug - View document LaTeX content

import { NextRequest, NextResponse } from 'next/server';
import { getDocument } from '@/lib/rag';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: documentId } = await params;
    
    if (!documentId || documentId === 'undefined') {
      return NextResponse.json({ error: 'Invalid document ID' }, { status: 400 });
    }

    const document = await getDocument(documentId);

    if (!document) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    }

    return NextResponse.json({
      id: document.id,
      title: document.title,
      latexContentLength: document.latexContent?.length || 0,
      latexContentPreview: document.latexContent?.substring(0, 3000) || '',
      latexContentEnd: document.latexContent?.slice(-500) || '',
    });

  } catch (error) {
    console.error('Debug error:', error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
