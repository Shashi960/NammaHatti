import crypto from 'crypto';
import { ShopOfferModel, IShopOffer } from '@/models/ShopOffer';
import { OfferRedemptionModel } from '@/models/OfferRedemption';
import { ShopModel } from '@/models/Shop';
import { NotificationAnnouncementModel } from '@/models/NotificationAnnouncement';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';

export interface EvaluatedShopOffer {
  offerId: string;
  shopId: string;
  title: string;
  titleKn: string;
  offerType: string;
  discountPaise: number;
}

export class OfferService {
  /**
   * Reconciles SCHEDULED -> ACTIVE and ACTIVE/SCHEDULED -> EXPIRED using server-authoritative time.
   */
  public async reconcileOfferStatuses(now: Date = new Date()): Promise<{
    activated: number;
    expired: number;
  }> {
    const [actRes, expRes] = await Promise.all([
      ShopOfferModel.updateMany(
        { status: 'SCHEDULED', startsAt: { $lte: now }, expiresAt: { $gt: now } },
        { $set: { status: 'ACTIVE' } }
      ),
      ShopOfferModel.updateMany(
        { status: { $in: ['SCHEDULED', 'ACTIVE'] }, expiresAt: { $lte: now } },
        { $set: { status: 'EXPIRED' } }
      ),
    ]);
    await NotificationAnnouncementModel.updateMany(
      { status: 'ACTIVE', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } }
    );
    return {
      activated: actRes.modifiedCount || 0,
      expired: expRes.modifiedCount || 0,
    };
  }

  /**
   * Calculates the best single shop-funded offer discount in integer paise for a shop's cart items.
   * Never returns negative prices or discounts exceeding eligible item subtotal.
   */
  public async evaluateBestOfferForShopCart(params: {
    shopId: string;
    customerId: string;
    items: Array<{
      productId: string;
      categoryId?: string;
      unitPricePaise: number;
      quantity: number;
    }>;
    now?: Date;
  }): Promise<EvaluatedShopOffer | null> {
    const now = params.now || new Date();
    const shop: any = await ShopModel.findById(params.shopId).lean();
    if (!shop || !isStorePubliclyOrderable(shop)) return null;

    const offers: IShopOffer[] = await ShopOfferModel.find({
      shopId: params.shopId,
      status: { $in: ['ACTIVE', 'SCHEDULED'] },
      startsAt: { $lte: now },
      expiresAt: { $gt: now },
      offerType: { $ne: 'ANNOUNCEMENT' },
      fundedBy: 'SHOP',
    }).lean() as any;

    if (offers.length === 0) return null;

    const shopSubtotalPaise = params.items.reduce(
      (sum, it) => sum + it.unitPricePaise * it.quantity,
      0
    );

    let best: EvaluatedShopOffer | null = null;

    for (const offer of offers) {
      if (offer.maxTotalRedemptions > 0 && offer.redemptionCount >= offer.maxTotalRedemptions) {
        continue;
      }
      if (offer.minPurchasePaise > 0 && shopSubtotalPaise < offer.minPurchasePaise) {
        continue;
      }
      if (offer.maxRedemptionsPerCustomer > 0) {
        const custUsed = await OfferRedemptionModel.countDocuments({
          offerId: offer.offerId,
          customerId: params.customerId,
          status: 'REDEEMED',
        });
        if (custUsed >= offer.maxRedemptionsPerCustomer) continue;
      }

      let eligiblePaise = 0;
      if (
        offer.offerType === 'PRODUCT_PERCENT' ||
        offer.offerType === 'PRODUCT_FIXED' ||
        offer.offerType === 'LIMITED_QUANTITY'
      ) {
        eligiblePaise = params.items
          .filter((it) => offer.applicableProductIds.includes(it.productId))
          .reduce((s, it) => s + it.unitPricePaise * it.quantity, 0);
      } else if (
        offer.offerType === 'CATEGORY_PERCENT' ||
        offer.offerType === 'CATEGORY_FIXED'
      ) {
        eligiblePaise = params.items
          .filter((it) => it.categoryId && offer.applicableCategoryIds.includes(it.categoryId))
          .reduce((s, it) => s + it.unitPricePaise * it.quantity, 0);
      } else {
        eligiblePaise = shopSubtotalPaise;
      }

      if (eligiblePaise <= 0) continue;

      let discountPaise = 0;
      if (offer.offerType.endsWith('_PERCENT')) {
        discountPaise = Math.round((eligiblePaise * offer.discountPercent) / 100);
      } else {
        discountPaise = Math.round(offer.discountFixedPaise || 0);
      }

      if (offer.maxDiscountPaise > 0) {
        discountPaise = Math.min(discountPaise, offer.maxDiscountPaise);
      }
      discountPaise = Math.max(0, Math.min(discountPaise, eligiblePaise));

      if (discountPaise > 0 && (!best || discountPaise > best.discountPaise)) {
        best = {
          offerId: offer.offerId,
          shopId: params.shopId,
          title: offer.title,
          titleKn: offer.titleKn || '',
          offerType: offer.offerType,
          discountPaise,
        };
      }
    }

    return best;
  }

  /**
   * Atomically redeems an offer inside an active MongoDB replica-set transaction.
   */
  public async redeemOfferInTransaction(
    params: {
      offerId: string;
      shopId: string;
      customerId: string;
      checkoutSessionId: string;
      orderId: string;
      discountPaise: number;
      idempotencyKey?: string;
      now?: Date;
    },
    opt: Record<string, any>
  ) {
    const now = params.now || new Date();

    const updated: any = await ShopOfferModel.findOneAndUpdate(
      {
        offerId: params.offerId,
        shopId: params.shopId,
        status: { $in: ['ACTIVE', 'SCHEDULED'] },
        startsAt: { $lte: now },
        expiresAt: { $gt: now },
        $or: [
          { maxTotalRedemptions: 0 },
          { $expr: { $lt: ['$redemptionCount', '$maxTotalRedemptions'] } },
        ],
      },
      { $inc: { redemptionCount: 1 } },
      { ...opt, new: true }
    );

    if (!updated) {
      throw new Error('Conflict: Offer has expired or reached its redemption limit');
    }

    if (updated.maxRedemptionsPerCustomer > 0) {
      const used = await OfferRedemptionModel.countDocuments(
        {
          offerId: params.offerId,
          customerId: params.customerId,
          status: 'REDEEMED',
        },
        opt
      );
      if (used >= updated.maxRedemptionsPerCustomer) {
        throw new Error('Customer redemption limit reached for this offer');
      }
    }

    if (updated.maxTotalRedemptions > 0 && updated.redemptionCount >= updated.maxTotalRedemptions) {
      updated.status = 'EXHAUSTED';
      await updated.save(opt);
    }

    await OfferRedemptionModel.create(
      [
        {
          offerId: params.offerId,
          shopId: params.shopId,
          customerId: params.customerId,
          checkoutSessionId: params.checkoutSessionId,
          orderId: params.orderId,
          discountPaise: params.discountPaise,
          idempotencyKey: params.idempotencyKey || undefined,
          status: 'REDEEMED',
          redeemedAt: now,
        },
      ],
      opt
    );

    return updated;
  }

  public generateOfferId(): string {
    return `OFR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }
}

export const offerService = new OfferService();
