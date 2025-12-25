import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { isAdminEmail } from '@/lib/admin-config';
import { getUserByClerkId, pool } from '@/lib/database';
import Stripe from 'stripe';

// Lazy initialization to avoid build-time errors
let _stripe: Stripe | null = null;
function getStripe(): Stripe {
  if (!_stripe) {
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: '2025-08-27.basil',
    });
  }
  return _stripe;
}

// GET - Fetch all discount codes
export async function GET(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isAdminEmail(user.emailAddresses[0]?.emailAddress)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const includeStats = searchParams.get('stats') === 'true';

    // Fetch discount codes
    const result = await pool.query(`
      SELECT 
        dc.*,
        u.email as created_by_email,
        u.name as created_by_name
      FROM discount_codes dc
      LEFT JOIN users u ON dc.created_by = u.id
      ORDER BY dc.created_at DESC
    `);

    let stats = null;
    if (includeStats) {
      const statsResult = await pool.query(`
        SELECT 
          COUNT(*) as total_codes,
          COUNT(*) FILTER (WHERE is_active = true AND (expires_at IS NULL OR expires_at > NOW())) as active_codes,
          COUNT(*) FILTER (WHERE expires_at IS NOT NULL AND expires_at <= NOW()) as expired_codes,
          COUNT(*) FILTER (WHERE current_uses > 0) as used_codes,
          COALESCE(SUM(current_uses), 0) as total_usage
        FROM discount_codes
      `);
      stats = statsResult.rows[0];
    }

    return NextResponse.json({
      success: true,
      data: {
        discountCodes: result.rows,
        stats: stats ? {
          totalCodes: parseInt(stats.total_codes) || 0,
          activeCodes: parseInt(stats.active_codes) || 0,
          expiredCodes: parseInt(stats.expired_codes) || 0,
          usedCodes: parseInt(stats.used_codes) || 0,
          totalUsage: parseInt(stats.total_usage) || 0
        } : null
      }
    });
  } catch (error) {
    console.error('Error fetching discount codes:', error);
    return NextResponse.json(
      { error: 'Failed to fetch discount codes' },
      { status: 500 }
    );
  }
}

// POST - Create a new discount code
export async function POST(request: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isAdminEmail(user.emailAddresses[0]?.emailAddress)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const {
      code,
      discount_type,
      discount_value,
      max_uses,
      expires_at,
      is_active = true
    } = body;

    // Validate required fields
    if (!code || !discount_type || discount_value === undefined) {
      return NextResponse.json(
        { error: 'Missing required fields: code, discount_type, discount_value' },
        { status: 400 }
      );
    }

    // Check if code already exists
    const existing = await pool.query(
      'SELECT id FROM discount_codes WHERE UPPER(code) = UPPER($1)',
      [code]
    );

    if (existing.rows.length > 0) {
      return NextResponse.json(
        { error: 'Discount code already exists' },
        { status: 400 }
      );
    }

    // Create Stripe coupon
    let stripeCouponId = null;
    try {
      const couponParams: Stripe.CouponCreateParams = {
        id: code.toUpperCase(),
        name: code.toUpperCase(),
      };

      if (discount_type === 'percentage') {
        couponParams.percent_off = discount_value;
      } else {
        couponParams.amount_off = discount_value;
        couponParams.currency = 'usd';
      }

      if (max_uses) {
        couponParams.max_redemptions = max_uses;
      }

      if (expires_at) {
        couponParams.redeem_by = Math.floor(new Date(expires_at).getTime() / 1000);
      }

      const coupon = await getStripe().coupons.create(couponParams);
      stripeCouponId = coupon.id;
    } catch (stripeError: unknown) {
      console.error('Stripe coupon creation error:', stripeError);
      // Continue without Stripe coupon if it fails
    }

    // Get the admin's database user ID
    const dbUser = await getUserByClerkId(user.id);
    const createdBy = dbUser?.id || null;

    // Insert into database
    const result = await pool.query(
      `INSERT INTO discount_codes (
        code,
        stripe_coupon_id,
        discount_type,
        discount_value,
        max_uses,
        expires_at,
        is_active,
        created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        code.toUpperCase(),
        stripeCouponId,
        discount_type,
        discount_value,
        max_uses || null,
        expires_at || null,
        is_active,
        createdBy
      ]
    );

    return NextResponse.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error creating discount code:', error);
    return NextResponse.json(
      { error: 'Failed to create discount code' },
      { status: 500 }
    );
  }
}
