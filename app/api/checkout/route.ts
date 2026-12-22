import { NextRequest, NextResponse } from 'next/server';
import { runWithTransaction } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { CheckoutSessionModel } from '@/models/CheckoutSession';
import { InventoryReservationModel } from '@/models/InventoryReservation';
import { PackageModel } from '@/models/Package';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { checkoutSchema } from '@/schemas/index';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { pricingService } from '@/services/PricingService';
import { paymentService } from '@/services/PaymentService';
import { notificationService } from '@/services/NotificationService';
import { createLocation } from '@/types/location';
import { haversineDistanceKm } from '@/services/MapService';
import { checkRateLimit, getClientIp } from '@/lib/security';
import { toPaise, fromPaise } from '@/lib/money';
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
  try {
    const auth = await requireAuthenticatedRequest(req);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const ip = getClientIp(req);
    const rate = checkRateLimit(`checkout:${session.userId}:${ip}`, 20, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many checkout requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout payload' },
        { status: 400 }
      );
    }

    const idempotencyKey =
      req.headers.get('idempotency-key')?.trim() || parsed.data.idempotencyKey?.trim() || undefined;

    const { deliveryLocation, deliveryType, paymentMethod, items } = parsed.data;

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

          if (prod.isArchived || prod.availability === 'UNAVAILABLE' || prod.availability === 'OUT_OF_STOCK') {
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

        // 2. Process each shop group atomically
        const createdOrderDocs: any[] = [];
        const createdOrderIds: string[] = [];
        let grandTotalPaise = 0;
        const authoritativeCartSnapshot: any[] = [];

        const checkoutCode = await allocateUniqueCheckoutReference(async (code) => {
          const exists = await CheckoutSessionModel.exists({ checkoutCode: code });
          return Boolean(exists);
        });
        const checkoutSessionObjectId = new (CheckoutSessionModel as any)()._id;
        const checkoutSessionIdStr = checkoutSessionObjectId.toString();
        let shopSeq = 0;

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

          const subtotalPaise = lineItems.reduce((sum, l) => sum + l.lineSubtotalPaise, 0);
          const minOrderPaise = toPaise(shop.minOrderAmount || 0);
          if (minOrderPaise > 0 && subtotalPaise < minOrderPaise) {
            throw new CheckoutClientError(
              `${shop.businessName} requires a minimum order of ₹${shop.minOrderAmount}`,
              400
            );
          }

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
          }

          // Authoritative distance & fees in integer paise
          const distanceKm = haversineDistanceKm(
            shop.location.latitude,
            shop.location.longitude,
            deliveryLocObj.latitude,
            deliveryLocObj.longitude
          );

          const feeCalc = await pricingService.calculateFeesFromPaise(
            subtotalPaise,
            deliveryType,
            distanceKm
          );

          // Process payment (Demo/COD adapter only; live PSP disabled until configured)
          const paymentResult = await paymentService.processPayment({
            orderId: `checkout-${crypto.randomBytes(4).toString('hex')}`,
            amount: feeCalc.total,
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
                subtotal: feeCalc.subtotal,
                subtotalPaise: feeCalc.subtotalPaise,
                deliveryFee: feeCalc.deliveryFee,
                deliveryFeePaise: feeCalc.deliveryFeePaise,
                platformFee: feeCalc.platformFee,
                platformFeePaise: feeCalc.platformFeePaise,
                shopCommissionPaise: feeCalc.shopCommissionPaise,
                travellerEarnings: feeCalc.travellerEarnings,
                travellerEarningsPaise: feeCalc.travellerEarningsPaise,
                total: feeCalc.total,
                totalPaise: feeCalc.totalPaise,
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
                    note: 'Order placed by customer',
                  },
                ],
              },
            ],
            opt
          );

          createdOrderIdsRollback.push(orderIdStr);
          createdOrderIds.push(orderIdStr);
          createdOrderDocs.push(createdOrder.toObject());
          grandTotalPaise += feeCalc.totalPaise;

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
            message: `Order #${orderNumber} for ₹${feeCalc.total} placed by ${session.name}. Please review and confirm.`,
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
      orders: result.orders.map((o) => toCustomerOrderDTO(o)),
      totalAmount: result.totalAmount,
      totalAmountPaise: result.totalAmountPaise,
    });
  } catch (err: any) {
    if (err instanceof CheckoutClientError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err?.code === 11000) {
      return NextResponse.json(
        { error: 'Duplicate checkout submission detected' },
        { status: 409 }
      );
    }
    console.error('Checkout error:', err);
    return NextResponse.json({ error: 'Failed to process checkout' }, { status: 500 });
  }
}
