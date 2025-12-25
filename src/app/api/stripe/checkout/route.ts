import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { getUserByClerkId } from '@/lib/database';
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

export async function POST(request: NextRequest) {
  try {
    const user = await currentUser();
    
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { plan, discountCode } = body;

    // Get the user from database
    const dbUser = await getUserByClerkId(user.id);
    
    if (!dbUser) {
      return NextResponse.json(
        { error: 'User not found in database' },
        { status: 404 }
      );
    }

    // Get or create Stripe customer
    let customerId = dbUser.stripe_customer_id;
    
    if (!customerId) {
      const customer = await getStripe().customers.create({
        email: user.emailAddresses[0]?.emailAddress,
        name: `${user.firstName || ''} ${user.lastName || ''}`.trim(),
        metadata: {
          clerk_id: user.id,
          user_id: dbUser.id.toString(),
        },
      });
      customerId = customer.id;
    }

    // Determine price based on plan
    const priceId = process.env.STRIPE_PRO_PRICE_ID;
    
    if (!priceId) {
      return NextResponse.json(
        { error: 'Price not configured' },
        { status: 500 }
      );
    }

    // Create checkout session
    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      customer: customerId,
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/billing?success=true`,
      cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/billing?canceled=true`,
      metadata: {
        clerk_id: user.id,
        user_id: dbUser.id.toString(),
        plan: plan || 'pro',
      },
    };

    // Apply discount code if provided
    if (discountCode) {
      try {
        const coupon = await getStripe().coupons.retrieve(discountCode.toUpperCase());
        if (coupon && coupon.valid) {
          sessionParams.discounts = [{ coupon: coupon.id }];
        }
      } catch (error) {
        // Coupon not found or invalid, continue without discount
        console.log('Discount code not valid:', discountCode);
      }
    }

    const session = await getStripe().checkout.sessions.create(sessionParams);

    return NextResponse.json({ sessionId: session.id });
  } catch (error) {
    console.error('Checkout error:', error);
    return NextResponse.json(
      { error: 'Failed to create checkout session' },
      { status: 500 }
    );
  }
}
