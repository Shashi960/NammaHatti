import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import { ProductRequestModel } from '@/models/ProductRequest';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { productRequestOfferSchema } from '@/schemas/index';
import { toPaise } from '@/lib/money';
import { notificationService } from '@/services/NotificationService';
import { toProductRequestDTO } from '@/lib/dto';

/**
 * POST /api/product-requests/[id]/offers
 * Verified shop owner submits an availability & price offer for a customer product request.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(
      `prodreq:offer:${session.userId}:${getClientIp(req)}`,
      30,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many offer submissions' }, { status: 429 });
    }

    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    const parsed = productRequestOfferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid offer payload' },
        { status: 400 }
      );
    }

    const storeAccess = await authorizeBusinessStoreAccess(req, session, {
      body: { storeId: parsed.data.storeId },
      requireExplicitStore: true,
      allowAdmin: false,
    });
    if (storeAccess.errorResponse) return storeAccess.errorResponse;
    const shop = storeAccess.shop;

    if (shop.verificationStatus !== 'VERIFIED') {
      return NextResponse.json(
        { error: 'Only verified active stores may respond to product requests.' },
        { status: 403 }
      );
    }

    const confirmedPricePaise =
      typeof parsed.data.confirmedPricePaise === 'number'
        ? parsed.data.confirmedPricePaise
        : typeof parsed.data.confirmedPriceRupees === 'number'
        ? toPaise(parsed.data.confirmedPriceRupees)
        : 0;

    if (!Number.isInteger(confirmedPricePaise) || confirmedPricePaise < 100) {
      return NextResponse.json(
        { error: 'Valid confirmed price (at least ₹1.00) is required' },
        { status: 400 }
      );
    }

    await connectDB();
    const requestDoc: any = await ProductRequestModel.findById(id);
    if (!requestDoc) {
      return NextResponse.json({ error: 'Product request not found' }, { status: 404 });
    }
    if (requestDoc.status === 'CANCELLED') {
      return NextResponse.json({ error: 'Customer has cancelled this request' }, { status: 400 });
    }
    if (requestDoc.expiresAt.getTime() <= Date.now() || requestDoc.status === 'EXPIRED') {
      requestDoc.status = 'EXPIRED';
      await requestDoc.save();
      return NextResponse.json({ error: 'This product request has expired' }, { status: 400 });
    }

    const shopIdStr = shop._id.toString();
    const offerId = `OFF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + parsed.data.expiresInHours * 60 * 60 * 1000);

    // Replace existing active offer from same shop so comparison stays clean
    const existingIdx = (requestDoc.offers || []).findIndex((o: any) => o.shopId === shopIdStr);
    const offerData = {
      offerId,
      shopId: shopIdStr,
      shopName: shop.businessName,
      ownerId: shop.ownerId,
      availability: parsed.data.availability,
      confirmedPricePaise,
      availableQuantity: parsed.data.availableQuantity,
      prepTimeMinutes: parsed.data.prepTimeMinutes,
      note: parsed.data.note || '',
      expiresAt,
      status: 'ACTIVE',
      linkedProductId: '',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (existingIdx >= 0) {
      requestDoc.offers[existingIdx] = offerData;
    } else {
      requestDoc.offers.push(offerData);
    }
    await requestDoc.save();

    await notificationService.notify({
      userId: requestDoc.customerId,
      title: 'Shop Responded to Your Request',
      message: `${shop.businessName} offered "${requestDoc.productName}" at ₹${(confirmedPricePaise / 100).toFixed(2)} (Qty: ${parsed.data.availableQuantity}). Compare offers before checkout.`,
      type: 'PRODUCT_REQUEST_OFFER',
      entityType: 'PRODUCT_REQUEST',
      entityId: requestDoc._id.toString(),
      dedupeKey: `prodreq:offer:${requestDoc._id.toString()}:${shopIdStr}:${confirmedPricePaise}`,
    });

    return NextResponse.json(
      {
        success: true,
        offer: offerData,
        request: toProductRequestDTO(requestDoc.toObject(), { role: 'SHOP', shopId: shopIdStr }),
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Submit product request offer error:', err);
    return NextResponse.json({ error: 'Failed to submit offer' }, { status: 500 });
  }
}
