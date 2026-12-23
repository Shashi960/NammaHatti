import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { getSessionFromRequest } from '@/lib/auth';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { pricingService } from '@/services/PricingService';
import { haversineDistanceKm } from '@/services/MapService';
import { toPaise } from '@/lib/money';
import { evaluateLocationServiceability } from '@/lib/serviceability';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { isValidCoordPair } from '@/lib/navigation';

const quoteSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive().max(100),
      })
    )
    .min(1)
    .max(50),
  deliveryType: z.enum(['STANDARD', 'EXPRESS', 'URGENT']).default('STANDARD'),
  tipRupees: z.number().min(0).max(5000).optional().default(0),
  deliveryLocation: z
    .object({
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
    })
    .optional(),
});

/**
 * POST /api/pricing/quote
 * Authoritative pre-checkout server calculation preview (product discounts,
 * configurable delivery fee, promotions, partner tip allocation, estimated vs confirmed distance).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = quoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid quote payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const session = await getSessionFromRequest(req);
    const rules = await pricingService.getRules();

    const productIds = Array.from(new Set(parsed.data.items.map((i) => i.productId)));
    const dbProducts: any[] = await ProductModel.find({ _id: { $in: productIds } }).lean();
    const prodMap = new Map<string, any>(dbProducts.map((p) => [p._id.toString(), p]));

    const shopMap = new Map<
      string,
      {
        shopId: string;
        shopName: string;
        subtotalPaise: number;
        totalWeightKg: number;
        distanceKm: number;
        minOrderAmountPaise: number;
        latitude?: number;
        longitude?: number;
      }
    >();
    let totalGenuineDiscountPaise = 0;

    for (const reqItem of parsed.data.items) {
      const prod = prodMap.get(reqItem.productId);
      if (!prod) {
        return NextResponse.json({ error: `Product not found: ${reqItem.productId}` }, { status: 404 });
      }
      const origPaise = toPaise(prod.price);
      const hasDisc =
        typeof prod.discountPrice === 'number' &&
        prod.discountPrice > 0 &&
        prod.discountPrice < prod.price;
      const unitPaise = hasDisc ? toPaise(prod.discountPrice) : origPaise;
      totalGenuineDiscountPaise += (origPaise - unitPaise) * reqItem.quantity;

      const sid = String(prod.shopId);
      if (!shopMap.has(sid)) {
        const shop: any = await ShopModel.findById(sid).lean();
        if (!shop || !isStorePubliclyOrderable(shop)) {
          return NextResponse.json({ error: 'Shop is unavailable for quote' }, { status: 400 });
        }
        const hasCoords =
          isValidCoordPair(shop.location?.latitude, shop.location?.longitude) &&
          isValidCoordPair(
            parsed.data.deliveryLocation?.latitude,
            parsed.data.deliveryLocation?.longitude
          );
        const distKm = hasCoords
          ? haversineDistanceKm(
              shop.location.latitude,
              shop.location.longitude,
              parsed.data.deliveryLocation!.latitude!,
              parsed.data.deliveryLocation!.longitude!
            )
          : 2.5;
        shopMap.set(sid, {
          shopId: sid,
          shopName: shop.businessName,
          subtotalPaise: 0,
          totalWeightKg: 0,
          distanceKm: distKm,
          minOrderAmountPaise: toPaise(shop.minOrderAmount || 0),
          latitude: shop.location?.latitude,
          longitude: shop.location?.longitude,
        });
      }
      const g = shopMap.get(sid)!;
      g.subtotalPaise += unitPaise * reqItem.quantity;
      g.totalWeightKg += (Number(prod.weightKg) > 0 ? Number(prod.weightKg) : 0.5) * reqItem.quantity;
    }

    const hasDeliveryCoords = isValidCoordPair(
      parsed.data.deliveryLocation?.latitude,
      parsed.data.deliveryLocation?.longitude
    );
    const tipPaise = toPaise(Math.max(0, parsed.data.tipRupees || 0));

    const quote = await pricingService.calculateCheckoutQuote({
      shopOrders: Array.from(shopMap.values()),
      deliveryType: parsed.data.deliveryType,
      customerId: session?.userId,
      tipPaise,
      deliveryLocation: parsed.data.deliveryLocation,
      rulesOverride: rules,
    });

    const serviceability = evaluateLocationServiceability(
      parsed.data.deliveryLocation?.latitude,
      parsed.data.deliveryLocation?.longitude,
      rules
    );

    return NextResponse.json({
      success: true,
      quote: {
        ...quote,
        totalGenuineDiscountPaise,
        isAuthenticated: Boolean(session?.userId),
        isDistanceEstimate: quote.isDistanceEstimate || !hasDeliveryCoords || !process.env.GOOGLE_MAPS_API_KEY,
        chargesConfirmedForLocation: hasDeliveryCoords,
        tipSuggestionsRupees: rules.tipSuggestionsRupees,
        serviceable: serviceability.serviceable,
        serviceabilityEnforced: serviceability.enforced,
        matchedServiceZoneName: serviceability.matchedZoneName,
        serviceabilityReason: serviceability.reason || null,
        customerOrderingEnabled: rules.customerOrderingEnabled ?? true,
        standardDeliveryEnabled: rules.standardDeliveryEnabled ?? true,
        expressDeliveryEnabled: rules.expressDeliveryEnabled ?? true,
        urgentDeliveryEnabled: rules.urgentDeliveryEnabled ?? true,
        emergencyOrderingPause: Boolean(rules.emergencyOrderingPause),
        emergencyPauseMessage: rules.emergencyPauseMessage || '',
      },
    });
  } catch (err: any) {
    console.error('Pricing quote error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to compute quote' }, { status: 400 });
  }
}
