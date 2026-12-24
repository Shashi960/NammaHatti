import { NextRequest, NextResponse } from 'next/server';
import { runWithTransaction } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { CheckoutSessionModel } from '@/models/CheckoutSession';
import { InventoryReservationModel } from '@/models/InventoryReservation';
import { PackageModel } from '@/models/Package';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { PromotionRedemptionModel } from '@/models/PromotionRedemption';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { UserModel } from '@/models/User';
import { checkoutSchema } from '@/schemas/index';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { pricingService } from '@/services/PricingService';
import { paymentService } from '@/services/PaymentService';
import { financialLedgerService } from '@/services/FinancialLedgerService';
import { notificationService } from '@/services/NotificationService';
import { offerService } from '@/services/OfferService';
import { createLocation } from '@/types/location';
import { haversineDistanceKm } from '@/services/MapService';
import { checkSharedRateLimit, getClientIp } from '@/lib/security';
import { logEvent } from '@/lib/logger';
import { toPaise, fromPaise } from '@/lib/money';
import { evaluateLocationServiceability } from '@/lib/serviceability';
import {
  allocateUniqueCheckoutReference,
  encryptOtp,
  generateSecureOtp,
  hashOtp,
} from '@/lib/crypto';
import { createPackagesForOrder } from '@/lib/packageCustody';
import { toCustomerOrderDTO } from '@/lib/dto';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import crypto from 'crypto';

class CheckoutClientError extends Error {
  status: number;
  constructor(message: string, status: number = 400) {
    super(message);
    this.status = status;
  }
}

export async function POST(req: NextRequest) {
  let body: any = null;
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = await checkSharedRateLimit(`checkout:${session.userId}:${ip}`, 20, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many checkout requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    body = await req.json();
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout payload' },
        { status: 400 }
      );
    }

    if (parsed.data.locationConfirmed === false) {
      return NextResponse.json(
        { error: 'Please confirm your delivery address and map location before placing the order.' },
        { status: 400 }
      );
    }

    const idempotencyKey =
      req.headers.get('idempotency-key')?.trim() || parsed.data.idempotencyKey?.trim() || undefined;

    const {
      deliveryLocation,
      deliveryType,
      paymentMethod,
      items,
      tipRupees,
      tipPaise: rawTipPaise,
      expectedRuleVersion,
      expectedGrandTotalPaise,
      multiJourneyConfirmed,
    } = parsed.data;
    const tipPaise =
      typeof rawTipPaise === 'number'
        ? rawTipPaise
        : typeof tipRupees === 'number'
        ? toPaise(tipRupees)
        : 0;

    if (!Number.isInteger(tipPaise) || tipPaise < 0 || tipPaise > 500000) {
      return NextResponse.json(
        { error: 'Optional tip must be between ₹0 and ₹5,000' },
        { status: 400 }
      );
    }

    // Check idempotency early before modifying inventory
    if (idempotencyKey) {
      await runWithTransaction(async () => null);
      const existingSession: any = await CheckoutSessionModel.findOne({
        customerId: session.userId,
        idempotencyKey,
      }).lean();

      if (existingSession) {
        const existingOrders: any[] = await OrderModel.find({
          _id: { $in: existingSession.orderIds || [] },
        }).lean();

        return NextResponse.json({
          success: true,
          idempotentReplay: true,
          checkoutSessionId: existingSession._id.toString(),
          checkoutCode: existingSession.checkoutCode,
          orders: existingOrders.map((o) => toCustomerOrderDTO(o)),
          totalAmount: existingSession.totalAmount,
          totalAmountPaise: existingSession.totalAmountPaise,
        });
      }
    }

    // Merge duplicate productIds cleanly so stock validation is cumulative
    const mergedItemQty = new Map<string, (typeof items)[number]>();
    for (const item of items) {
      const prev = mergedItemQty.get(item.productId);
      if (prev) {
        if (prev.price !== undefined && item.price !== undefined && prev.price !== item.price) {
          return NextResponse.json(
            { error: 'Conflicting product prices in cart payload' },
            { status: 400 }
          );
        }
        prev.quantity += item.quantity;
      } else {
        mergedItemQty.set(item.productId, { ...item });
      }
    }
    const consolidatedItems = Array.from(mergedItemQty.values());

    const deliveryLocObj = createLocation({
      formattedAddress: deliveryLocation.formattedAddress,
      latitude: deliveryLocation.latitude,
      longitude: deliveryLocation.longitude,
      city: deliveryLocation.city,
      district: deliveryLocation.district,
      state: deliveryLocation.state,
      country: deliveryLocation.country,
      postalCode: deliveryLocation.postalCode,
      landmark: deliveryLocation.landmark,
    });

    const decrementedRollbackLog: Array<{ productId: string; quantity: number; prevAvailability: string }> = [];
    const createdOrderIdsRollback: string[] = [];
    const createdPackageIdsRollback: string[] = [];
    const createdReservationIdsRollback: string[] = [];
    const pendingNotifications: Array<{
      userId: string;
      title: string;
      message: string;
      type: 'ORDER_PLACED';
      entityType: 'ORDER';
      entityId: string;
    }> = [];

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      try {
        // 1. Load all products authoritatively from DB
        const productIds = consolidatedItems.map((i) => i.productId);
        const dbProducts: any[] = await ProductModel.find(
          { _id: { $in: productIds } },
          null,
          opt
        ).lean();
        const productMap = new Map<string, any>(dbProducts.map((p) => [p._id.toString(), p]));

        // Group validated items by authoritative product.shopId
        const shopGroups = new Map<
          string,
          Array<{
            dbProduct: any;
            quantity: number;
            unitPricePaise: number;
            originalPricePaise: number;
            discountAppliedPaise: number;
            lineSubtotalPaise: number;
          }>
        >();

        for (const reqItem of consolidatedItems) {
          const prod = productMap.get(reqItem.productId);
          if (!prod) {
            throw new CheckoutClientError(`Product not found: ${reqItem.productId}`, 404);
          }

          if (reqItem.shopId && reqItem.shopId !== prod.shopId) {
            throw new CheckoutClientError(
              `Product ownership mismatch for "${prod.name}"`,
              400
            );
          }

          if (prod.isArchived || prod.isDraft || prod.availability === 'UNAVAILABLE' || prod.availability === 'OUT_OF_STOCK') {
            throw new CheckoutClientError(
              `Product "${prod.name}" is currently unavailable`,
              400
            );
          }

          const originalPricePaise = toPaise(prod.price);
          const hasValidDiscount =
            typeof prod.discountPrice === 'number' &&
            prod.discountPrice > 0 &&
            prod.discountPrice < prod.price;
          const unitPricePaise = hasValidDiscount ? toPaise(prod.discountPrice) : originalPricePaise;
          const discountAppliedPaise = originalPricePaise - unitPricePaise;

          // Reject client price manipulation explicitly
          if (typeof reqItem.price === 'number') {
            const clientPricePaise = toPaise(reqItem.price);
            if (clientPricePaise !== unitPricePaise && clientPricePaise !== originalPricePaise) {
              throw new CheckoutClientError(
                `Price manipulation rejected for "${prod.name}": expected catalog price`,
                400
              );
            }
          }

          // Reject client weight tampering if sent
          const authoritativeWeight = typeof prod.weightKg === 'number' ? prod.weightKg : 0.5;
          if (
            typeof reqItem.weightKg === 'number' &&
            Math.abs(reqItem.weightKg - authoritativeWeight) > 0.05
          ) {
            throw new CheckoutClientError(
              `Weight mismatch rejected for "${prod.name}"`,
              400
            );
          }

          const lineSubtotalPaise = unitPricePaise * reqItem.quantity;

          if (!shopGroups.has(prod.shopId)) {
            shopGroups.set(prod.shopId, []);
          }
          shopGroups.get(prod.shopId)!.push({
            dbProduct: prod,
            quantity: reqItem.quantity,
            unitPricePaise,
            originalPricePaise,
            discountAppliedPaise,
            lineSubtotalPaise,
          });
        }

        // 2. Validate URGENT partner locality coverage before modifying inventory
        if (deliveryType === 'URGENT') {
          const candLocalities: any[] = await PartnerLocalityModel.find({
            verificationStatus: 'ADMIN_APPROVED',
            'centroid.geoJSON': {
              $geoWithin: {
                $centerSphere: [[deliveryLocObj.longitude, deliveryLocObj.latitude], 7 / 6378.1],
              },
            },
          })
            .setOptions(opt)
            .lean();

          const withinLocPartnerIds = candLocalities
            .filter((loc) => {
              const plat =
                typeof loc?.centroid?.latitude === 'number'
                  ? loc.centroid.latitude
                  : loc?.centroid?.geoJSON?.coordinates?.[1];
              const plng =
                typeof loc?.centroid?.longitude === 'number'
                  ? loc.centroid.longitude
                  : loc?.centroid?.geoJSON?.coordinates?.[0];
              if (typeof plat !== 'number' || typeof plng !== 'number') return false;
              const d = haversineDistanceKm(
                plat,
                plng,
                deliveryLocObj.latitude,
                deliveryLocObj.longitude
              );
              const allowedR = Math.min(7, Number(loc.radiusKm) || 5);
              return d <= allowedR;
            })
            .map((loc) => String(loc.partnerId));

          const verifiedPartnerIds: string[] = [];
          if (withinLocPartnerIds.length > 0) {
            const profQuery: Record<string, any> = {
              partnerId: { $in: withinLocPartnerIds },
              verificationStatus: 'VERIFIED',
            };
            if (process.env.NODE_ENV === 'production') {
              profQuery.isDevelopmentMockVerification = { $ne: true };
            }
            const profs: any[] = await PartnerProfileModel.find(profQuery, 'partnerId', opt).lean();
            const profPartnerIds = profs.map((p) => String(p.partnerId));
            if (profPartnerIds.length > 0) {
              const activeUsers: any[] = await UserModel.find(
                { _id: { $in: profPartnerIds }, status: { $ne: 'SUSPENDED' } },
                '_id',
                opt
              ).lean();
              for (const u of activeUsers) verifiedPartnerIds.push(u._id.toString());
            }
          }

          if (verifiedPartnerIds.length === 0) {
            throw new CheckoutClientError(
              'Urgent dedicated delivery is currently unavailable for your destination because no verified delivery partner serves your residential area. Please choose Standard or Express delivery.',
              400
            );
          }
        }

        // 3. Load shops & validate all stores + minimum orders + quote BEFORE stock decrement
        const loadedShopEntries: Array<{
          shopId: string;
          shop: any;
          lineItems: any[];
          subtotalPaise: number;
          distanceKm: number;
          totalWeightKg: number;
          shopOffer: { offerId: string; title: string; discountPaise: number } | null;
        }> = [];

        for (const [shopId, lineItems] of shopGroups.entries()) {
          const shop: any = await ShopModel.findById(shopId, null, opt).lean();
          if (!shop) {
            throw new CheckoutClientError('Referenced shop does not exist', 404);
          }
          if (!isStorePubliclyOrderable(shop)) {
            throw new CheckoutClientError(
              `Shop "${shop.businessName}" is not verified to accept orders`,
              400
            );
          }
          if (shop.isTemporarilyClosed === true || shop.acceptingOrders === false) {
            throw new CheckoutClientError(
              `Shop "${shop.businessName}" is currently closed or not accepting new orders`,
              400
            );
          }

          const subtotalPaise = lineItems.reduce((sum, l) => sum + l.lineSubtotalPaise, 0);
          const minOrderPaise = toPaise(shop.minOrderAmount || 0);
          if (minOrderPaise > 0 && subtotalPaise < minOrderPaise) {
            throw new CheckoutClientError(
              `${shop.businessName} requires a minimum order of ₹${shop.minOrderAmount}`,
              400
            );
          }

          const distanceKm = haversineDistanceKm(
            shop.location.latitude,
            shop.location.longitude,
            deliveryLocObj.latitude,
            deliveryLocObj.longitude
          );
          const totalWeightKg = lineItems.reduce(
            (w, l) => w + (Number(l.dbProduct.weightKg) || 0.5) * l.quantity,
            0
          );

          const shopOffer = await offerService.evaluateBestOfferForShopCart({
            shopId,
            customerId: session.userId,
            items: lineItems.map((l) => ({
              productId: l.dbProduct._id.toString(),
              categoryId: l.dbProduct.categoryId,
              unitPricePaise: l.unitPricePaise,
              quantity: l.quantity,
            })),
          });

          loadedShopEntries.push({
            shopId,
            shop,
            lineItems,
            subtotalPaise,
            distanceKm,
            totalWeightKg: Math.round(totalWeightKg * 100) / 100,
            shopOffer: shopOffer
              ? { offerId: shopOffer.offerId, title: shopOffer.title, discountPaise: shopOffer.discountPaise }
              : null,
          });
        }

        const rules = await pricingService.getRules();
        if (rules.emergencyOrderingPause) {
          throw new CheckoutClientError(
            rules.emergencyPauseMessage ||
              'Ordering is temporarily paused by platform operations. Active deliveries continue normally.',
            503
          );
        }
        if (rules.customerOrderingEnabled === false) {
          throw new CheckoutClientError(
            'Customer ordering is currently disabled during controlled pilot onboarding.',
            403
          );
        }
        if (deliveryType === 'URGENT' && rules.urgentDeliveryEnabled === false) {
          throw new CheckoutClientError(
            'Urgent dedicated delivery is currently disabled by platform administrator.',
            400
          );
        }
        const zoneCheck = evaluateLocationServiceability(
          deliveryLocObj.latitude,
          deliveryLocObj.longitude,
          rules
        );
        if (!zoneCheck.serviceable) {
          throw new CheckoutClientError(
            zoneCheck.reason || 'Delivery location is outside configured serviceable zones.',
            400
          );
        }
        if (rules.maxActiveOrdersPerCustomer > 0) {
          const activeCustomerOrders = await OrderModel.countDocuments(
            {
              customerId: session.userId,
              orderStatus: { $nin: ['DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED'] },
            },
            opt
          );
          if (activeCustomerOrders + loadedShopEntries.length > rules.maxActiveOrdersPerCustomer) {
            throw new CheckoutClientError(
              `Active order limit reached (${rules.maxActiveOrdersPerCustomer}). Please wait for existing active orders to complete.`,
              400
            );
          }
        }
        const quote = await pricingService.calculateCheckoutQuote({
          shopOrders: loadedShopEntries.map((s) => ({
            shopId: s.shopId,
            shopName: s.shop.businessName,
            subtotalPaise: s.subtotalPaise,
            distanceKm: s.distanceKm,
            totalWeightKg: s.totalWeightKg,
            latitude: s.shop.location?.latitude,
            longitude: s.shop.location?.longitude,
          })),
          deliveryType,
          customerId: session.userId,
          tipPaise,
          deliveryLocation: {
            latitude: deliveryLocObj.latitude,
            longitude: deliveryLocObj.longitude,
          },
          rulesOverride: rules,
          sessionOpt: opt,
        });

        if (!quote.deliveryCategoryAvailable) {
          throw new CheckoutClientError(
            quote.deliveryCategoryReason || `${deliveryType} delivery is unavailable for this distance.`,
            400
          );
        }
        if (
          quote.journeyCount > 1 &&
          quote.requiresMultiJourneyConfirmation &&
          multiJourneyConfirmed === false
        ) {
          throw new CheckoutClientError(
            quote.multiJourneyExplanation ||
              'Multiple delivery journeys are required. Please confirm the updated checkout total.',
            409
          );
        }
        if (
          expectedRuleVersion !== undefined &&
          expectedRuleVersion !== quote.pricingRuleVersion
        ) {
          throw new CheckoutClientError(
            'Pricing configuration changed since your quote was generated. Please review the updated total.',
            409
          );
        }
        if (
          expectedGrandTotalPaise !== undefined &&
          expectedGrandTotalPaise !== quote.grandTotalPaise
        ) {
          throw new CheckoutClientError(
            'Checkout payable amount changed since your quote was generated. Please confirm the updated total.',
            409
          );
        }

        if (rules.maxOrderTotalPaise > 0 && quote.grandTotalPaise > rules.maxOrderTotalPaise) {
          throw new CheckoutClientError(
            `Checkout total exceeds the safety limit of ₹${fromPaise(rules.maxOrderTotalPaise)}`,
            400
          );
        }

        const allocationByShop = new Map(
          quote.shopAllocations.map((alloc) => [alloc.shopId, alloc])
        );

        // 4. Process each shop group atomically (stock decrement + order + packages + ledger)
        const createdOrderDocs: any[] = [];
        const createdOrderIds: string[] = [];
        let grandTotalPaise = 0;
        const authoritativeCartSnapshot: any[] = [];

        const checkoutCode = await allocateUniqueCheckoutReference(async (code) => {
          const exists = await CheckoutSessionModel.exists({ checkoutCode: code }).session(dbSession);
          return Boolean(exists);
        });
        const checkoutSessionObjectId = new (CheckoutSessionModel as any)()._id;
        const checkoutSessionIdStr = checkoutSessionObjectId.toString();
        let shopSeq = 0;

        // Claim single-use first-order promo lock atomically inside the transaction
        if (quote.promotionApplied === 'FIRST_ORDER_FREE_DELIVERY') {
          try {
            await PromotionRedemptionModel.create(
              [
                {
                  customerId: session.userId,
                  promotionType: 'FIRST_ORDER_FREE_DELIVERY',
                  checkoutSessionId: checkoutSessionIdStr,
                  checkoutCode,
                  orderIds: loadedShopEntries.map((e) => e.shopId),
                  qualifyingSubtotalPaise: quote.qualifyingSubtotalPaise,
                  originalDeliveryFeePaise: quote.originalDeliveryFeePaise,
                  subsidyPaise: quote.platformSubsidyPaise,
                  pricingRuleVersion: quote.pricingRuleVersion,
                  status: 'APPLIED',
                },
              ],
              opt
            );
          } catch (promoErr: any) {
            if (promoErr?.code === 11000) {
              throw new CheckoutClientError(
                'First-order promotion was already claimed in another checkout; please refresh your quote and retry.',
                409
              );
            }
            throw promoErr;
          }
        }

        if (quote.platformSubsidyPaise > 0) {
          const budgetCap =
            rules.promotionBudgetRupees > 0 ? toPaise(rules.promotionBudgetRupees) : 0;
          const dailyCap = rules.dailyPromotionBudgetPaise || 0;
          const todayStr = new Date().toISOString().slice(0, 10);

          const exprConds: any[] = [];
          if (budgetCap > 0) {
            exprConds.push({
              $lte: [{ $add: ['$promotionSpendPaise', quote.platformSubsidyPaise] }, budgetCap],
            });
          }
          if (dailyCap > 0) {
            exprConds.push({
              $lte: [
                {
                  $add: [
                    {
                      $cond: [
                        { $eq: ['$dailyPromotionSpendDate', todayStr] },
                        { $ifNull: ['$dailyPromotionSpendPaise', 0] },
                        0,
                      ],
                    },
                    quote.platformSubsidyPaise,
                  ],
                },
                dailyCap,
              ],
            });
          }

          const budgetFilter: Record<string, any> =
            exprConds.length > 0 ? { $expr: { $and: exprConds } } : {};

          const sameDayUpdate =
            rules.dailyPromotionSpendDate === todayStr
              ? {
                  $inc: {
                    promotionSpendPaise: quote.platformSubsidyPaise,
                    dailyPromotionSpendPaise: quote.platformSubsidyPaise,
                  },
                }
              : {
                  $inc: { promotionSpendPaise: quote.platformSubsidyPaise },
                  $set: {
                    dailyPromotionSpendDate: todayStr,
                    dailyPromotionSpendPaise: quote.platformSubsidyPaise,
                  },
                };

          const spentUpd = await BusinessRulesModel.findOneAndUpdate(
            budgetFilter,
            sameDayUpdate,
            { returnDocument: 'after', ...opt }
          );
          if (!spentUpd && (budgetCap > 0 || dailyCap > 0)) {
            throw new CheckoutClientError(
              'Promotional delivery budget has been exhausted; please refresh your quote.',
              409
            );
          }
        }

        for (const entry of loadedShopEntries) {
          const { shop, lineItems } = entry;
          const feeCalc = allocationByShop.get(entry.shopId)!;

          // Atomically decrement stock per item with stock >= quantity guard
          for (const line of lineItems) {
            const prodId = line.dbProduct._id.toString();
            const updatedProd = await ProductModel.findOneAndUpdate(
              {
                _id: prodId,
                stock: { $gte: line.quantity },
                availability: { $nin: ['OUT_OF_STOCK', 'UNAVAILABLE'] },
              },
              { $inc: { stock: -line.quantity } },
              { returnDocument: 'after', ...opt }
            );

            if (!updatedProd) {
              throw new CheckoutClientError(
                `Insufficient stock for product: ${line.dbProduct.name}`,
                400
              );
            }

            decrementedRollbackLog.push({
              productId: prodId,
              quantity: line.quantity,
              prevAvailability: line.dbProduct.availability,
            });

            const nextAvailability =
              updatedProd.stock <= 0
                ? 'OUT_OF_STOCK'
                : updatedProd.stock <= 3
                ? 'LOW_STOCK'
                : 'IN_STOCK';
            if (updatedProd.availability !== nextAvailability) {
              await ProductModel.updateOne(
                { _id: prodId },
                { $set: { availability: nextAvailability } },
                opt
              );
            }
            const lowThreshold = Number(updatedProd.lowStockThreshold ?? 5);
            if (updatedProd.stock <= lowThreshold && !updatedProd.lastLowStockAlertAt && shop.ownerId) {
              await ProductModel.updateOne(
                { _id: prodId },
                { $set: { lastLowStockAlertAt: new Date() } },
                opt
              );
              pendingNotifications.push({
                userId: shop.ownerId,
                title: `Low Stock Alert: ${updatedProd.name}`,
                message: `Only ${updatedProd.stock} ${updatedProd.unit || 'unit'}(s) left in ${shop.businessName}.`,
                type: 'ORDER_PLACED',
                entityType: 'ORDER',
                entityId: prodId,
              });
            }
          }

          // Process payment (Demo/COD adapter only; live PSP disabled until configured)
          const paymentResult = await paymentService.processPayment({
            orderId: `checkout-${crypto.randomBytes(4).toString('hex')}`,
            amount: fromPaise(feeCalc.customerPayableWithTipPaise),
            paymentMethod,
            customerName: session.name,
            customerEmail: session.email,
          });

          shopSeq += 1;
          const shopOrderCode = `${checkoutCode}-${String(shopSeq).padStart(2, '0')}`;
          const orderObjectId = new (OrderModel as any)()._id;
          const orderIdStr = orderObjectId.toString();
          const plainOtp = generateSecureOtp();
          const deliveryOtpHash = hashOtp(orderIdStr, plainOtp);
          const deliveryOtpEncrypted = encryptOtp(plainOtp);
          const deliveryOtpExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
          const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;

          const orderItemsPayload = lineItems.map((line) => ({
            productId: line.dbProduct._id.toString(),
            name: line.dbProduct.name,
            price: fromPaise(line.unitPricePaise),
            unitPricePaise: line.unitPricePaise,
            originalPricePaise: line.originalPricePaise,
            discountAppliedPaise: line.discountAppliedPaise,
            quantity: line.quantity,
            unit: line.dbProduct.unit || 'piece',
            weightKg: line.dbProduct.weightKg || 0.5,
            subtotal: fromPaise(line.lineSubtotalPaise),
            subtotalPaise: line.lineSubtotalPaise,
            imageUrl: line.dbProduct.images?.[0],
          }));

          const createdPkgDocs = await createPackagesForOrder(
            {
              orderId: orderIdStr,
              orderNumber,
              checkoutSessionId: checkoutSessionIdStr,
              checkoutCode,
              shopOrderCode,
              shopId: shop._id.toString(),
              shopName: shop.businessName,
              customerId: session.userId,
              deliveryLocation: deliveryLocObj,
              items: orderItemsPayload,
              packageCount: 1,
              actorId: session.userId,
              actorRole: 'CUSTOMER',
              initialState: 'CREATED',
              primaryPin: plainOtp,
              expiresAt: deliveryOtpExpiresAt,
            },
            opt
          );
          const packageIds = createdPkgDocs.map((p: any) => p.packageId);
          createdPackageIdsRollback.push(...packageIds);
          const packageId = packageIds[0];

          const [createdOrder] = await OrderModel.create(
            [
              {
                _id: orderObjectId,
                orderNumber,
                checkoutCode,
                shopOrderCode,
                packageId,
                packageIds,
                packageCountExpected: packageIds.length,
                checkoutSessionId: checkoutSessionIdStr,
                customerId: session.userId,
                customerName: session.name,
                customerPhone: session.phone || '',
                shopId: shop._id.toString(),
                shopName: shop.businessName,
                shopLocation: shop.location,
                items: orderItemsPayload,
                pricingRuleVersion: quote.pricingRuleVersion,
                pricingRuleSnapshot: quote.pricingRuleSnapshot,
                promotionApplied: quote.promotionApplied,
                subtotal: feeCalc.subtotal,
                subtotalPaise: feeCalc.subtotalPaise,
                originalDeliveryFeePaise: feeCalc.originalDeliveryFeePaise,
                deliveryDiscountPaise: feeCalc.deliveryDiscountPaise,
                platformSubsidyPaise: feeCalc.platformSubsidyPaise,
                deliveryFee: feeCalc.deliveryFee,
                deliveryFeePaise: feeCalc.deliveryFeePaise,
                platformFee: feeCalc.platformFee,
                platformFeePaise: feeCalc.platformFeePaise,
                additionalPickupFeePaise: feeCalc.additionalPickupFeePaise,
                packagingFeePaise: feeCalc.packagingFeePaise,
                smallOrderFeePaise: feeCalc.smallOrderFeePaise,
                journeyCount: quote.journeyCount,
                pricingDistanceKm: quote.pricingDistanceKm,
                isDistanceEstimate: quote.isDistanceEstimate,
                tipPaise: feeCalc.tipPaise,
                tipAllocationRule: feeCalc.tipAllocationRule,
                shopCommissionPaise: feeCalc.shopCommissionPaise,
                shopNetPayablePaise: Math.max(
                  0,
                  feeCalc.shopNetPayablePaise - (entry.shopOffer?.discountPaise || 0)
                ),
                travellerEarnings: feeCalc.travellerEarnings,
                travellerEarningsPaise: feeCalc.travellerEarningsPaise,
                total: fromPaise(
                  Math.max(0, feeCalc.customerPayableWithTipPaise - (entry.shopOffer?.discountPaise || 0))
                ),
                totalPaise: Math.max(
                  0,
                  feeCalc.customerPayableWithTipPaise - (entry.shopOffer?.discountPaise || 0)
                ),
                isUrgentDedicated: quote.isUrgentDedicated,
                allowRoutePooling: quote.allowRoutePooling,
                codStatus: paymentMethod === 'COD' ? 'PAYMENT_PENDING' : undefined,
                requiresFinancialReconciliation: false,
                deliveryLocation: deliveryLocObj,
                deliveryType,
                paymentStatus: paymentResult.paymentStatus,
                paymentMethod,
                orderStatus: 'PENDING',
                deliveryOtpHash,
                deliveryOtpEncrypted,
                deliveryOtpExpiresAt,
                otpAttempts: 0,
                stockRestored: false,
                statusHistory: [
                  {
                    status: 'PENDING',
                    timestamp: new Date(),
                    updatedBy: session.name,
                    note: `Order placed by customer (${deliveryType})`,
                  },
                ],
              },
            ],
            opt
          );

          if (entry.shopOffer && entry.shopOffer.discountPaise > 0) {
            await offerService.redeemOfferInTransaction(
              {
                offerId: entry.shopOffer.offerId,
                shopId: entry.shopId,
                customerId: session.userId,
                checkoutSessionId: checkoutSessionIdStr,
                orderId: createdOrder._id.toString(),
                discountPaise: entry.shopOffer.discountPaise,
                idempotencyKey,
              },
              opt
            );
          }

          await financialLedgerService.recordCheckoutOrderEntries(
            {
              order: createdOrder.toObject ? createdOrder.toObject() : createdOrder,
              actorId: session.userId,
              actorRole: session.activeRole || 'CUSTOMER',
            },
            opt
          );

          createdOrderIdsRollback.push(orderIdStr);
          createdOrderIds.push(orderIdStr);
          createdOrderDocs.push(createdOrder.toObject());
          grandTotalPaise += feeCalc.customerPayableWithTipPaise;

          // Record committed inventory reservations
          const reservationExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
          const reservationDocs = await InventoryReservationModel.create(
            lineItems.map((line) => ({
              customerId: session.userId,
              orderId: orderIdStr,
              productId: line.dbProduct._id.toString(),
              shopId: shop._id.toString(),
              quantity: line.quantity,
              status: 'COMMITTED',
              expiresAt: reservationExpiresAt,
            })),
            opt
          );
          for (const r of reservationDocs) {
            createdReservationIdsRollback.push(r._id.toString());
          }

          for (const line of lineItems) {
            authoritativeCartSnapshot.push({
              productId: line.dbProduct._id.toString(),
              shopId: shop._id.toString(),
              shopName: shop.businessName,
              name: line.dbProduct.name,
              price: fromPaise(line.unitPricePaise),
              unitPricePaise: line.unitPricePaise,
              quantity: line.quantity,
              unit: line.dbProduct.unit || 'piece',
              weightKg: line.dbProduct.weightKg || 0.5,
              imageUrl: line.dbProduct.images?.[0],
            });
          }

          pendingNotifications.push({
            userId: shop.ownerId,
            title: 'New Order Received',
            message: `Order #${orderNumber} (${deliveryType}) for ₹${fromPaise(feeCalc.customerPayableWithTipPaise)} placed by ${session.name}. Please review and confirm.`,
            type: 'ORDER_PLACED',
            entityType: 'ORDER',
            entityId: orderIdStr,
          });
        }

        const [sessionDoc] = await CheckoutSessionModel.create(
          [
            {
              _id: checkoutSessionObjectId,
              checkoutCode,
              customerId: session.userId,
              customerName: session.name,
              customerPhone: session.phone || '',
              idempotencyKey,
              items: authoritativeCartSnapshot,
              deliveryLocation: deliveryLocObj,
              deliveryType,
              paymentMethod,
              pricingRuleVersion: quote.pricingRuleVersion,
              originalDeliveryFeePaise: quote.originalDeliveryFeePaise,
              platformSubsidyPaise: quote.platformSubsidyPaise,
              platformFeePaise: quote.platformFeePaise,
              additionalPickupFeePaise: quote.additionalPickupFeePaise,
              packagingFeePaise: quote.packagingFeePaise,
              smallOrderFeePaise: quote.smallOrderFeePaise,
              journeyCount: quote.journeyCount,
              pricingDistanceKm: quote.pricingDistanceKm,
              isDistanceEstimate: quote.isDistanceEstimate,
              promotionApplied: quote.promotionApplied,
              deliveryDiscountPaise: quote.deliveryDiscountPaise,
              tipPaise: quote.tipPaise,
              tipAllocationRule: quote.tipAllocationRule,
              orderIds: createdOrderIds,
              totalAmount: fromPaise(grandTotalPaise),
              totalAmountPaise: grandTotalPaise,
            },
          ],
          opt
        );

        await InventoryReservationModel.updateMany(
          { orderId: { $in: createdOrderIds } },
          { $set: { checkoutSessionId: sessionDoc._id.toString() } },
          opt
        );

        return {
          checkoutSessionId: sessionDoc._id.toString(),
          checkoutCode,
          pricingRuleVersion: quote.pricingRuleVersion,
          promotionApplied: quote.promotionApplied,
          promotionLabel: quote.promotionLabel,
          deliveryDiscountPaise: quote.deliveryDiscountPaise,
          tipPaise: quote.tipPaise,
          tipAllocationRule: quote.tipAllocationRule,
          orders: createdOrderDocs,
          totalAmount: fromPaise(grandTotalPaise),
          totalAmountPaise: grandTotalPaise,
        };
      } catch (innerErr) {
        // Compensating rollback when executing without multi-document MongoDB transactions
        if (!dbSession) {
          for (const dec of decrementedRollbackLog) {
            await ProductModel.updateOne(
              { _id: dec.productId },
              {
                $inc: { stock: dec.quantity },
                $set: { availability: dec.prevAvailability },
              }
            );
          }
          if (createdPackageIdsRollback.length > 0) {
            await PackageModel.deleteMany({ packageId: { $in: createdPackageIdsRollback } });
            await CustodyEventModel.collection.deleteMany({
              packageId: { $in: createdPackageIdsRollback },
            });
          }
          if (createdOrderIdsRollback.length > 0) {
            await OrderModel.deleteMany({ _id: { $in: createdOrderIdsRollback } });
          }
          if (createdReservationIdsRollback.length > 0) {
            await InventoryReservationModel.deleteMany({
              _id: { $in: createdReservationIdsRollback },
            });
          }
        }
        throw innerErr;
      }
    });

    // Send notifications outside DB transaction
    for (const notif of pendingNotifications) {
      await notificationService.notify(notif);
    }

    await notificationService.notify({
      userId: session.userId,
      title: 'Order Placed Successfully',
      message: `Your order comprising ${result.orders.length} shop shipment(s) has been placed! Total: ₹${result.totalAmount}.`,
      type: 'ORDER_PLACED',
      entityType: 'ORDER',
      entityId: result.orders[0]?._id?.toString(),
    });

    return NextResponse.json({
      success: true,
      checkoutSessionId: result.checkoutSessionId,
      checkoutCode: result.checkoutCode,
      pricingRuleVersion: result.pricingRuleVersion,
      promotionApplied: result.promotionApplied,
      promotionLabel: result.promotionLabel,
      deliveryDiscountPaise: result.deliveryDiscountPaise,
      tipPaise: result.tipPaise,
      tipAllocationRule: result.tipAllocationRule,
      orders: result.orders.map((o) => toCustomerOrderDTO(o)),
      totalAmount: result.totalAmount,
      totalAmountPaise: result.totalAmountPaise,
    });
  } catch (err: any) {
    if (err instanceof CheckoutClientError) {
      logEvent({
        level: 'warn',
        category: 'CHECKOUT',
        event: 'CHECKOUT_REJECTED',
        message: 'Checkout validation rejected',
        details: { status: err.status, reason: err.message },
      });
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err?.code === 11000) {
      if (typeof body?.idempotencyKey === 'string' || req.headers.get('idempotency-key')) {
        const authCheck = await requireAuthenticatedRequest(req).catch(() => null);
        const key = req.headers.get('idempotency-key')?.trim() || body?.idempotencyKey?.trim();
        if (authCheck?.session?.userId && key) {
          const committed: any = await CheckoutSessionModel.findOne({
            customerId: authCheck.session.userId,
            idempotencyKey: key,
          }).lean();
          if (committed) {
            const committedOrders: any[] = await OrderModel.find({
              _id: { $in: committed.orderIds || [] },
            }).lean();
            return NextResponse.json({
              success: true,
              idempotentReplay: true,
              checkoutSessionId: committed._id.toString(),
              checkoutCode: committed.checkoutCode,
              orders: committedOrders.map((o) => toCustomerOrderDTO(o)),
              totalAmount: committed.totalAmount,
              totalAmountPaise: committed.totalAmountPaise,
            });
          }
        }
      }
      logEvent({
        level: 'warn',
        category: 'CHECKOUT',
        event: 'CHECKOUT_DUPLICATE',
        message: 'Duplicate checkout submission detected',
      });
      return NextResponse.json(
        { error: 'Duplicate checkout submission detected' },
        { status: 409 }
      );
    }
    if (err?.code === 112 || /WriteConflict/i.test(String(err?.message || ''))) {
      return NextResponse.json(
        { error: 'Concurrent checkout conflict. Please retry.' },
        { status: 409 }
      );
    }
    logEvent({
      level: 'error',
      category: 'TX_FAILURE',
      event: 'CHECKOUT_TRANSACTION_FAILED',
      message: 'Checkout failed unexpectedly',
      details: { error: err?.message },
    });
    console.error('Checkout error:', err);
    return NextResponse.json({ error: 'Failed to process checkout' }, { status: 500 });
  }
}
