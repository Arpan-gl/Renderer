import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getUserDocuments } from '@/lib/rag';

export const runtime = 'nodejs';

// GET /api/documents - List all documents for the authenticated user
export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const user = await getCurrentUser();
    if (!user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized - Please sign in to view documents' },
        { status: 401 }
      );
    }

    // Get user's documents
    const documents = await getUserDocuments(user.dbUser.id);

    // Format response
    const formattedDocuments = documents.map(doc => ({
      id: doc.id,
      title: doc.title,
      documentType: doc.documentType,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }));

    return NextResponse.json({
      documents: formattedDocuments,
      count: formattedDocuments.length,
    });
  } catch (error) {
    console.error('Documents API error:', error);
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
