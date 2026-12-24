import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ShopOfferModel } from '@/models/ShopOffer';
import { offerService } from '@/services/OfferService';
import { notificationService } from '@/services/NotificationService';
import { verifyCsrfOrigin } from '@/lib/security';

const patchOfferSchema = z.object({
  storeId: z.string().optional(),
  action: z.enum(['PAUSE', 'RESUME', 'CANCEL', 'PUBLISH', 'DUPLICATE']),
  startsAt: z.string().optional(),
  expiresAt: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ offerId: string }> }
) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { offerId } = await context.params;
    const body = await req.json();
    const parsed = patchOfferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid offer action payload' }, { status: 400 });
    }

    await connectDB();
    const storeAccess = await authorizeBusinessStoreAccess(req, session, {
      body,
      requireExplicitStore: true,
      allowAdmin: true,
    });
    if (storeAccess.errorResponse) return storeAccess.errorResponse;

    const offer: any = await ShopOfferModel.findOne({ offerId });
    if (!offer) {
      return NextResponse.json({ error: 'Offer not found' }, { status: 404 });
    }
    if (offer.shopId !== storeAccess.shop._id.toString()) {
      return NextResponse.json(
        { error: 'Forbidden: Offer belongs to another shop' },
        { status: 403 }
      );
    }

    const now = new Date();
    const act = parsed.data.action;

    if (act === 'DUPLICATE') {
      const nextExpires = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
      const clone: any = await ShopOfferModel.create({
        ...offer.toObject(),
        _id: undefined,
        offerId: offerService.generateOfferId(),
        status: 'DRAFT',
        redemptionCount: 0,
        startsAt: now,
        expiresAt: nextExpires,
        createdBy: session.userId,
      });
      return NextResponse.json({ success: true, offer: clone.toObject() }, { status: 201 });
    }

    if (act === 'PAUSE') {
      if (!['ACTIVE', 'SCHEDULED'].includes(offer.status)) {
        return NextResponse.json({ error: 'Only active or scheduled offers can be paused' }, { status: 400 });
      }
      offer.status = 'PAUSED';
      await offer.save();
      await notificationService.invalidateOfferNotifications(offer.offerId);
      return NextResponse.json({ success: true, offer: offer.toObject() });
    }

    if (act === 'CANCEL') {
      offer.status = 'CANCELLED';
      await offer.save();
      await notificationService.invalidateOfferNotifications(offer.offerId);
      return NextResponse.json({ success: true, offer: offer.toObject() });
    }

    if (act === 'RESUME' || act === 'PUBLISH') {
      if (offer.status === 'EXPIRED' && !parsed.data.expiresAt) {
        return NextResponse.json(
          { error: 'Expired offers cannot be reactivated without a new future expiry date' },
          { status: 400 }
        );
      }
      const nextStarts = parsed.data.startsAt ? new Date(parsed.data.startsAt) : offer.startsAt;
      const nextExpires = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : offer.expiresAt;
      if (nextExpires <= now || nextExpires <= nextStarts) {
        return NextResponse.json(
          { error: 'Offer expiry date must be in the future' },
          { status: 400 }
        );
      }
      offer.startsAt = nextStarts;
      offer.expiresAt = nextExpires;
      offer.status = nextStarts > now ? 'SCHEDULED' : 'ACTIVE';
      await offer.save();
      return NextResponse.json({ success: true, offer: offer.toObject() });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    console.error('Business offer PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update offer' }, { status: 500 });
  }
}
