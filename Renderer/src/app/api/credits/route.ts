import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getUserCredits,setUserCredits } from '@/lib/database';
import { getCurrentUser } from '@/lib/auth';
import { isAdminEmail } from '@/lib/admin-config';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const user = await getCurrentUser();
    if (!user?.dbUser?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Get user credits
    const credits = await getUserCredits(user.clerkUser.id);

    return NextResponse.json({ 
      credits,
      user: (user.clerkUser as any).email || user.clerkUser.id
    });

  } catch (error) {
    console.error('Credits API error:', error);
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
