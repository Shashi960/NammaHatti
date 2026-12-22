import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/mongodb';
import { RoutePoolModel } from '@/models/RoutePool';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { checkSharedRateLimit, getClientIp, verifyCsrfOrigin } from '@/lib/security';
import { isValidCoordPair } from '@/lib/navigation';

const updateLocationSchema = z.object({
  poolId: z.string().min(12, 'poolId is required'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(50000).optional().nullable(),
  isSharingActive: z.boolean().default(true),
});

/**
 * POST /api/partner/location
 * Consent-based live pickup telemetry update during active, unpicked route pools ONLY.
 * Stops automatically when all pickup stops are collected, assignment is removed, or sharing ends.
 */
export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const rate = await checkSharedRateLimit(`partner:location:${session.userId}:${getClientIp(req)}`, 60, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Location update rate limit exceeded. Slow down polling.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      await PartnerLiveLocationModel.updateOne(
        { partnerId: session.userId },
        { $set: { isSharingActive: false, shopIds: [] } }
      ).catch(() => {});
      return partnerAuth.errorResponse;
    }

    const body = await req.json();
    const parsed = updateLocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid location payload' },
        { status: 400 }
      );
    }

    const { poolId, latitude, longitude, accuracyMeters, isSharingActive } = parsed.data;
    if (!mongoose.Types.ObjectId.isValid(poolId) || !isValidCoordPair(latitude, longitude)) {
      return NextResponse.json({ error: 'Invalid poolId or GPS coordinates' }, { status: 400 });
    }

    const pool: any = await RoutePoolModel.findOne({
      _id: poolId,
      travellerId: session.userId,
      status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
    }).lean();

    if (!pool) {
      return NextResponse.json(
        { error: 'Active assigned route pool not found for this partner' },
        { status: 404 }
      );
    }

    const unpickedShopIds = (pool.pickupStops || [])
      .filter((s: any) => !s.isPickedUp)
      .map((s: any) => String(s.shopId));

    if (!isSharingActive || unpickedShopIds.length === 0) {
      await PartnerLiveLocationModel.updateOne(
        { partnerId: session.userId },
        {
          $set: {
            isSharingActive: false,
            shopIds: [],
            lastUpdatedAt: new Date(),
            expiresAt: new Date(Date.now() + 60 * 1000),
          },
        }
      );
      return NextResponse.json({
        success: true,
        isSharingActive: false,
        activeShopIds: [],
        message:
          unpickedShopIds.length === 0
            ? 'All pickup stops completed; location sharing automatically stopped.'
            : 'Live pickup location sharing stopped.',
      });
    }

    const now = new Date();
    const ttlMinutes = 15;
    await PartnerLiveLocationModel.findOneAndUpdate(
      { partnerId: session.userId },
      {
        $set: {
          partnerId: session.userId,
          poolId: pool._id.toString(),
          shopIds: unpickedShopIds,
          latitude,
          longitude,
          geoJSON: { type: 'Point', coordinates: [longitude, latitude] },
          accuracyMeters: accuracyMeters ?? null,
          isSharingActive: true,
          lastUpdatedAt: now,
          expiresAt: new Date(now.getTime() + ttlMinutes * 60 * 1000),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    return NextResponse.json({
      success: true,
      isSharingActive: true,
      activeShopIds: unpickedShopIds,
      lastUpdatedAt: now.toISOString(),
    });
  } catch (err: any) {
    console.error('Partner live location update error:', err);
    return NextResponse.json({ error: 'Failed to update live location' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const partnerAuth = await authorizeOperationalDeliveryPartner(auth.session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    await connectDB();
    await PartnerLiveLocationModel.updateOne(
      { partnerId: auth.session.userId },
      {
        $set: {
          isSharingActive: false,
          shopIds: [],
          expiresAt: new Date(Date.now() + 60 * 1000),
        },
      }
    );

    return NextResponse.json({ success: true, isSharingActive: false });
  } catch (err: any) {
    console.error('Partner live location stop error:', err);
    return NextResponse.json({ error: 'Failed to stop live location sharing' }, { status: 500 });
  }
}
