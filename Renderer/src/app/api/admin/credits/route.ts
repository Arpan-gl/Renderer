import { NextRequest, NextResponse } from 'next/server';
import { checkAdminAccess } from '@/lib/admin-auth';
import { getCreditStats, addCredits, setUserCredits } from '@/lib/database';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    // Check admin access
    const { isAdmin, user } = await checkAdminAccess();
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized - Admin access required' },
        { status: 403 }
      );
    }

    const stats = await getCreditStats();

    return NextResponse.json({
      ...stats,
      admin: user.email,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('Admin credits stats API error:', error);
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    // Check admin access
    const { isAdmin, user } = await checkAdminAccess();
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized - Admin access required' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { userId, action, amount } = body;

    if (!userId || !action || amount === undefined) {
      return NextResponse.json(
        { error: 'Missing required fields: userId, action, amount' },
        { status: 400 }
      );
    }

    if (action === 'add') {
      const result = await addCredits(userId, amount);
      return NextResponse.json({
        success: result.success,
        newBalance: result.newBalance,
        message: `Added ${amount} credits to user ID ${userId}. New balance: ${result.newBalance}`,
        admin: user.email,
        timestamp: new Date().toISOString()
      });
    } else if (action === 'set') {
      const result = await setUserCredits(userId, amount);
      return NextResponse.json({
        success: result.success,
        newBalance: result.newBalance,
        message: `Set credits to ${amount} for user ID ${userId}. New balance: ${result.newBalance}`,
        admin: user.email,
        timestamp: new Date().toISOString()
      });
    } else {
      return NextResponse.json(
        { error: 'Invalid action. Use "add" or "set"' },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error('Admin credits management API error:', error);
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
