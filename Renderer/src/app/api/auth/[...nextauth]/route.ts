// This route is deprecated - Clerk handles authentication
// Keeping for backwards compatibility redirects

import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.redirect(new URL('/auth/signin', process.env.NEXT_PUBLIC_URL || 'http://localhost:3000'));
}

export async function POST() {
  return NextResponse.redirect(new URL('/auth/signin', process.env.NEXT_PUBLIC_URL || 'http://localhost:3000'));
}
