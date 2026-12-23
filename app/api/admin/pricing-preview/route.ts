import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { pricingService, allocateIntegerPaise } from '@/services/PricingService';
import { toPaise } from '@/lib/money';

const previewSchema = z.object({
  subtotalRupees: z.number().min(0).max(500000),
  shopCount: z.number().int().min(1).max(10).default(1),
  distanceKm: z.number().min(0).max(100).default(3),
  deliveryType: z.enum(['STANDARD', 'EXPRESS', 'URGENT']).default('STANDARD'),
  journeyCount: z.number().int().min(1).max(10).optional(),
  simulateFirstOrderEligible: z.boolean().optional().default(false),
  tipRupees: z.number().min(0).max(5000).optional().default(0),
  rulesOverride: z.record(z.string(), z.any()).optional(),
});

/**
 * POST /api/admin/pricing-preview
 * Server-authoritative Admin Pricing Preview Calculator using the exact PricingService engine.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const parsed = previewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid preview payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const baseRules = await pricingService.getRules();
    const mergedRules = parsed.data.rulesOverride
      ? { ...baseRules, ...parsed.data.rulesOverride }
      : baseRules;

    // Disable automatic DB first-order lookup in synthetic preview unless explicitly requested
    const effectiveRules = {
      ...mergedRules,
      firstOrderFreeDeliveryEnabled: parsed.data.simulateFirstOrderEligible
        ? true
        : false,
    };

    const totalSubtotalPaise = toPaise(parsed.data.subtotalRupees);
    const shopCount = parsed.data.shopCount;
    const subAlloc = allocateIntegerPaise(
      totalSubtotalPaise,
      new Array(shopCount).fill(1)
    );

    // Spread shops within 1 km if journeyCount === 1, or > 15 km apart if journeyCount > 1
    const multiJourney = (parsed.data.journeyCount || 1) > 1;
    const shopOrders = subAlloc.map((sub, idx) => ({
      shopId: `preview-shop-${idx + 1}`,
      shopName: `Preview Shop ${idx + 1}`,
      subtotalPaise: sub,
      distanceKm: parsed.data.distanceKm,
      totalWeightKg: 1.0,
      latitude: multiJourney ? 14.28 + idx * 0.2 : 14.28 + idx * 0.002,
      longitude: 74.44,
    }));

    const quote = await pricingService.calculateCheckoutQuote({
      shopOrders,
      deliveryType: parsed.data.deliveryType,
      customerId: parsed.data.simulateFirstOrderEligible ? 'preview-synthetic-first-order' : undefined,
      tipPaise: toPaise(parsed.data.tipRupees || 0),
      deliveryLocation: {
        latitude: 14.28 + parsed.data.distanceKm / 111.0,
        longitude: 74.44,
      },
      rulesOverride: effectiveRules,
    });

    const deliveryRevenuePaise = quote.customerDeliveryFeePaise;
    const platformFeeRevenuePaise = quote.platformFeePaise + quote.smallOrderFeePaise;
    const shopCommissionRevenuePaise = quote.totalShopCommissionPaise;
    const grossPlatformInflowPaise =
      deliveryRevenuePaise + platformFeeRevenuePaise + shopCommissionRevenuePaise;
    const netContributionPaise =
      grossPlatformInflowPaise - quote.totalTravellerEarningsPaise;

    return NextResponse.json({
      success: true,
      preview: {
        ...quote,
        deliveryRevenuePaise,
        platformFeeRevenuePaise,
        shopCommissionRevenuePaise,
        estimatedContributionBeforeOpexPaise: netContributionPaise,
      },
    });
  } catch (err: any) {
    console.error('Admin pricing preview error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to calculate pricing preview' },
      { status: 400 }
    );
  }
}
