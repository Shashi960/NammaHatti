import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import crypto from 'crypto';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { ShopOfferModel } from '@/models/ShopOffer';
import { FavoriteShopModel } from '@/models/FavoriteShop';
import { NotificationAnnouncementModel } from '@/models/NotificationAnnouncement';
import { offerService } from '@/services/OfferService';
import { notificationService } from '@/services/NotificationService';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

const createOfferSchema = z.object({
  storeId: z.string().optional(),
  title: z.string().trim().min(2, 'Offer title is required').max(140),
  titleKn: z.string().trim().max(140).optional().default(''),
  description: z.string().trim().max(800).optional().default(''),
  descriptionKn: z.string().trim().max(800).optional().default(''),
  bannerUrl: z.string().max(500).optional().default(''),
  offerType: z.enum([
    'PRODUCT_PERCENT',
    'PRODUCT_FIXED',
    'SHOP_PERCENT',
    'SHOP_FIXED',
    'CATEGORY_PERCENT',
    'CATEGORY_FIXED',
    'MIN_PURCHASE_DISCOUNT',
    'LIMITED_QUANTITY',
    'ANNOUNCEMENT',
  ]),
  discountPercent: z.number().min(0).max(90).optional().default(0),
  discountFixedPaise: z.number().int().min(0).max(500000).optional().default(0),
  minPurchasePaise: z.number().int().min(0).max(10000000).optional().default(0),
  maxDiscountPaise: z.number().int().min(0).max(500000).optional().default(0),
  applicableProductIds: z.array(z.string()).max(100).optional().default([]),
  applicableCategoryIds: z.array(z.string()).max(30).optional().default([]),
  startsAt: z.string().optional(),
  expiresAt: z.string(),
  maxTotalRedemptions: z.number().int().min(0).max(100000).optional().default(0),
  maxRedemptionsPerCustomer: z.number().int().min(0).max(100).optional().default(0),
  audience: z.enum(['ALL_AREA', 'FOLLOWERS', 'CATEGORY_INTEREST']).optional().default('ALL_AREA'),
  notifyOnPublish: z.boolean().optional().default(true),
  action: z.enum(['DRAFT', 'PUBLISH']).optional().default('PUBLISH'),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    await offerService.reconcileOfferStatuses();

    const storeAccess = await authorizeBusinessStoreAccess(req, session, {
      requireExplicitStore: true,
      allowAdmin: true,
    });
    if (storeAccess.errorResponse) return storeAccess.errorResponse;

    const offers: any[] = await ShopOfferModel.find({
      shopId: storeAccess.shop._id.toString(),
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return NextResponse.json({ success: true, offers });
  } catch (err: any) {
    console.error('Business offers GET error:', err);
    return NextResponse.json({ error: 'Failed to load shop offers' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = createOfferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid offer payload' },
        { status: 400 }
      );
    }

    await connectDB();
    const storeAccess = await authorizeBusinessStoreAccess(req, session, {
      body,
      requireExplicitStore: true,
      allowAdmin: true,
    });
    if (storeAccess.errorResponse) return storeAccess.errorResponse;

    const shop = storeAccess.shop;
    const now = new Date();
    const startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : now;
    const expiresAt = new Date(parsed.data.expiresAt);

    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(expiresAt.getTime()) || expiresAt <= startsAt || expiresAt <= now) {
      return NextResponse.json(
        { error: 'Offer expiry date must be in the future and after the start date' },
        { status: 400 }
      );
    }

    let status: 'DRAFT' | 'SCHEDULED' | 'ACTIVE' = 'DRAFT';
    if (parsed.data.action === 'PUBLISH') {
      status = startsAt > now ? 'SCHEDULED' : 'ACTIVE';
    }

    const offerId = offerService.generateOfferId();
    const offer: any = await ShopOfferModel.create({
      offerId,
      shopId: shop._id.toString(),
      shopName: shop.businessName,
      title: parsed.data.title,
      titleKn: parsed.data.titleKn,
      description: parsed.data.description,
      descriptionKn: parsed.data.descriptionKn,
      bannerUrl: parsed.data.bannerUrl,
      offerType: parsed.data.offerType,
      discountPercent: parsed.data.discountPercent,
      discountFixedPaise: parsed.data.discountFixedPaise,
      minPurchasePaise: parsed.data.minPurchasePaise,
      maxDiscountPaise: parsed.data.maxDiscountPaise,
      applicableProductIds: parsed.data.applicableProductIds,
      applicableCategoryIds: parsed.data.applicableCategoryIds,
      status,
      startsAt,
      expiresAt,
      maxTotalRedemptions: parsed.data.maxTotalRedemptions,
      maxRedemptionsPerCustomer: parsed.data.maxRedemptionsPerCustomer,
      audience: parsed.data.audience,
      notifyOnPublish: parsed.data.notifyOnPublish,
      fundedBy: 'SHOP',
      createdBy: session.userId,
    });

    if (status === 'ACTIVE' && parsed.data.notifyOnPublish) {
      await NotificationAnnouncementModel.create({
        announcementId: `ANN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        shopId: shop._id.toString(),
        shopName: shop.businessName,
        sourceOfferId: offerId,
        audience: parsed.data.audience,
        categoryId: parsed.data.applicableCategoryIds[0] || '',
        title: `${shop.businessName}: ${parsed.data.title}`,
        message: parsed.data.description || `Limited-time offer at ${shop.businessName}.`,
        actionUrl: `/shops/${shop._id.toString()}`,
        status: 'ACTIVE',
        expiresAt,
      }).catch(() => {});

      if (parsed.data.audience === 'FOLLOWERS') {
        const followers: any[] = await FavoriteShopModel.find({
          shopId: shop._id.toString(),
          notifyPromotions: true,
        })
          .select('customerId')
          .limit(500)
          .lean();
        for (const f of followers) {
          await notificationService.notify({
            userId: f.customerId,
            roleScope: 'CUSTOMER',
            category: 'PROMOTIONAL',
            title: `${shop.businessName}: ${parsed.data.title}`,
            message: parsed.data.description || `New offer from your favorite shop ${shop.businessName}.`,
            type: 'ORDER_READY',
            entityType: 'SHOP',
            entityId: offerId,
            actionUrl: `/shops/${shop._id.toString()}`,
            expiresAt,
            dedupeKey: `offer:${offerId}:${f.customerId}`,
          }).catch(() => {});
        }
      }
    }

    return NextResponse.json({ success: true, offer: offer.toObject() }, { status: 201 });
  } catch (err: any) {
    console.error('Business offers POST error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to create offer' }, { status: 500 });
  }
}
