import crypto from 'crypto';
import mongoose from 'mongoose';
import { runWithTransaction } from '@/lib/mongodb';
import { generateAssignmentNonce, decryptScopedPin } from '@/lib/crypto';
import { assignPickupPinsToOrderPackages, invalidateOrderPickupPins } from '@/lib/packageCustody';
import { isValidCoordPair } from '@/lib/navigation';
import { haversineDistanceKm } from '@/services/MapService';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { PickupReservationModel } from '@/models/PickupReservation';
import { RoutePoolModel } from '@/models/RoutePool';
import { ShopModel } from '@/models/Shop';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import { notificationService } from '@/services/NotificationService';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { toTravellerOrderDTO } from '@/lib/dto';

export interface AvailableOrderSummary {
  orderId: string;
  orderNumber: string;
  checkoutCode: string;
  shopOrderCode: string;
  shopId: string;
  shopName: string;
  shopLocality: string;
  shopAddress: string;
  shopCoordinates: { latitude: number; longitude: number } | null;
  destinationLocality: string;
  destinationCoordinates: { latitude: number; longitude: number } | null;
  estimatedPartnerToShopKm: number | null;
  estimatedShopToCustomerKm: number | null;
  distanceIsEstimate: boolean;
  packageCount: number;
  weightKg: number;
  deliveryType: 'STANDARD' | 'EXPRESS' | 'URGENT';
  isUrgentDedicated: boolean;
  expectedCompensationPaise: number;
  expectedCompensationRupees: number;
  deliveryDeadlineAt: string | null;
  createdAt: string;
}

export class OnDemandDeliveryService {
  private nowProvider: () => Date = () => new Date();

  /**
   * Injectable server-side test clock for automated expiry tests.
   * Never exposed via any HTTP API.
   */
  public setNowProvider(fn: () => Date) {
    this.nowProvider = fn;
  }

  public resetNowProvider() {
    this.nowProvider = () => new Date();
  }

  public getNow(): Date {
    return this.nowProvider();
  }

  private async getRules(): Promise<any> {
    const doc: any = await BusinessRulesModel.findOne({}).lean();
    return { ...DEFAULT_BUSINESS_RULES, ...(doc || {}) };
  }

  /**
   * Reconciles expired ACTIVE reservations atomically.
   * Safe for concurrent worker + request-time execution: uses conditional status+expiresAt update.
   * Never releases packages that have already been physically collected (PICKED_UP / OUT_FOR_DELIVERY / DELIVERED).
   */
  public async reconcileExpiredReservations(opts?: {
    limit?: number;
    now?: Date;
    orderIds?: string[];
  }): Promise<{ processedCount: number; releasedOrderIds: string[] }> {
    const now = opts?.now || this.getNow();
    const limit = Math.min(100, Math.max(1, opts?.limit || 50));

    const query: Record<string, any> = {
      status: { $in: ['ACTIVE', 'PARTIALLY_PICKED_UP'] },
      expiresAt: { $lte: now },
    };
    if (opts?.orderIds && opts.orderIds.length > 0) {
      query.orderIds = { $in: opts.orderIds };
    }

    const candidates: any[] = await PickupReservationModel.find(query)
      .sort({ expiresAt: 1 })
      .limit(limit)
      .select('_id reservationId partnerId orderIds')
      .lean();

    const releasedOrderIds: string[] = [];
    let processedCount = 0;
    const rules = await this.getRules();
    const cooldownMinutes = Number(rules.reservationCooldownMinutes ?? 15);
    const abuseThreshold = Number(rules.reservationAbuseExpiryThreshold ?? 3);

    for (const cand of candidates) {
      try {
        const txResult = await runWithTransaction(async (dbSession) => {
          const opt = dbSession ? { session: dbSession } : {};

          // Atomic conditional claim on the reservation document
          const resDoc: any = await PickupReservationModel.findOneAndUpdate(
            {
              _id: cand._id,
              status: { $in: ['ACTIVE', 'PARTIALLY_PICKED_UP'] },
              expiresAt: { $lte: now },
            },
            {
              $set: {
                status: 'EXPIRED',
                releasedAt: now,
                releaseReason: 'PICKUP_DEADLINE_EXPIRED',
              },
            },
            { ...opt, new: true }
          );

          if (!resDoc) {
            return { skipped: true, releasedOrders: [] as string[], affectedShopIds: [] as string[] };
          }

          const releasedOrders: string[] = [];
          const affectedShopIds = new Set<string>();

          for (const orderId of resDoc.orderIds || []) {
            const pkgs: any[] = await PackageModel.find({ orderId }, null, opt);
            const hasCollectedPkg = pkgs.some((p: any) =>
              ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(p.custodyState)
            );
            const hasUncollectedAssignedPkg = pkgs.some(
              (p: any) => p.custodyState === 'ASSIGNED' && !p.pickupPinVerifiedAt
            );

            if (hasUncollectedAssignedPkg) {
              await invalidateOrderPickupPins(
                {
                  orderId,
                  actorId: 'SYSTEM_EXPIRY',
                  actorRole: 'SYSTEM',
                  reason: `Pickup reservation ${resDoc.reservationId} expired after ${resDoc.durationSeconds}s`,
                },
                opt
              );
            }

            if (!hasCollectedPkg) {
              const ord: any = await OrderModel.findOneAndUpdate(
                {
                  _id: orderId,
                  orderStatus: 'TRAVELLER_ASSIGNED',
                  travellerId: resDoc.partnerId,
                },
                {
                  $set: { orderStatus: 'READY_FOR_PICKUP' },
                  $unset: {
                    travellerId: '',
                    travellerName: '',
                    routePoolId: '',
                    travellerTripId: '',
                    reservationId: '',
                    pickupReservationExpiresAt: '',
                  },
                  $push: {
                    statusHistory: {
                      status: 'READY_FOR_PICKUP',
                      timestamp: now,
                      updatedBy: 'SYSTEM_EXPIRY',
                      note: `20-minute pickup reservation (${resDoc.reservationId}) expired; order re-opened for delivery partners`,
                    },
                  },
                },
                { ...opt, new: true }
              );
              if (ord) {
                releasedOrders.push(orderId);
                affectedShopIds.add(String(ord.shopId));
              }
            }
          }

          // Reconcile RoutePool: cancel only if no collected stops remain
          if (resDoc.routePoolId) {
            const pool: any = await RoutePoolModel.findById(resDoc.routePoolId, null, opt);
            if (pool && ['ACCEPTED', 'IN_PROGRESS'].includes(pool.status)) {
              const remainingOrderIds = (pool.orderIds || []).filter(
                (id: string) => !releasedOrders.includes(id)
              );
              if (remainingOrderIds.length === 0) {
                pool.status = 'CANCELLED';
                pool.pickupStops = [];
                pool.orderIds = [];
                pool.packageCount = 0;
                pool.totalWeightKg = 0;
              } else {
                pool.orderIds = remainingOrderIds;
                pool.pickupStops = (pool.pickupStops || []).filter((stop: any) =>
                  (stop.orderIds || []).some((id: string) => remainingOrderIds.includes(id))
                );
              }
              await pool.save(opt);
            }
          }

          // Stop shop GPS tracking for this partner if no active unpicked pools remain
          await PartnerLiveLocationModel.updateOne(
            { partnerId: resDoc.partnerId },
            { $set: { isSharingActive: false, shopIds: [] } },
            opt
          );

          // Track expiry abuse counter (non-punitive in pilot unless threshold reached)
          const profile: any = await PartnerProfileModel.findOne(
            { partnerId: resDoc.partnerId },
            null,
            opt
          );
          if (profile) {
            const nextCount = (profile.reservationExpiryCount || 0) + 1;
            profile.reservationExpiryCount = nextCount;
            profile.lastReservationExpiryAt = now;
            if (cooldownMinutes > 0 && nextCount >= abuseThreshold && nextCount % abuseThreshold === 0) {
              profile.reservationCooldownUntil = new Date(now.getTime() + cooldownMinutes * 60 * 1000);
            }
            await profile.save(opt);
          }

          return {
            skipped: false,
            partnerId: resDoc.partnerId,
            reservationId: resDoc.reservationId,
            releasedOrders,
            affectedShopIds: Array.from(affectedShopIds),
          };
        });

        const res = txResult.result;
        if (!res.skipped) {
          processedCount++;
          releasedOrderIds.push(...res.releasedOrders);

          if (res.partnerId) {
            await notificationService.notify({
              userId: res.partnerId,
              title: 'Pickup Reservation Expired',
              message: `Your 20-minute pickup reservation (${res.reservationId}) expired and the order was returned to Available Orders.`,
              type: 'ORDER_READY',
              entityType: 'ROUTE_POOL',
              entityId: res.reservationId,
            }).catch(() => {});
          }
          for (const shopId of res.affectedShopIds) {
            const shop: any = await ShopModel.findById(shopId).select('ownerId businessName').lean();
            if (shop?.ownerId) {
              await notificationService.notify({
                userId: shop.ownerId,
                title: 'Partner Pickup Expired — Order Re-opened',
                message: `The previous partner did not collect within 20 minutes. The order is back in Available Orders.`,
                type: 'ORDER_READY',
                entityType: 'SHOP',
                entityId: shopId,
              }).catch(() => {});
            }
          }
        }
      } catch (err) {
        console.error('Error reconciling expired reservation:', cand.reservationId, err);
      }
    }

    return { processedCount, releasedOrderIds };
  }

  /**
   * Returns available READY_FOR_PICKUP orders + partner's active pickups & active deliveries.
   */
  public async getMarketplaceForPartner(params: {
    partnerId: string;
    partnerLat?: number | null;
    partnerLng?: number | null;
    groupBy?: string;
    destinationFilter?: string;
    shopFilter?: string;
  }) {
    const now = this.getNow();
    await this.reconcileExpiredReservations({ now });

    const rules = await this.getRules();
    const [profile, locality, readyOrders, activeReservations, activeDeliveredOrders]: [
      any,
      any,
      any[],
      any[],
      any[]
    ] = await Promise.all([
      PartnerProfileModel.findOne({ partnerId: params.partnerId }).lean(),
      PartnerLocalityModel.findOne({ partnerId: params.partnerId }).lean(),
      OrderModel.find({
        orderStatus: 'READY_FOR_PICKUP',
        $or: [{ travellerId: null }, { travellerId: { $exists: false } }],
      })
        .sort({ isUrgentDedicated: -1, createdAt: 1 })
        .limit(100)
        .lean(),
      PickupReservationModel.find({
        partnerId: params.partnerId,
        status: { $in: ['ACTIVE', 'PARTIALLY_PICKED_UP'] },
        expiresAt: { $gt: now },
      })
        .sort({ expiresAt: 1 })
        .lean(),
      OrderModel.find({
        travellerId: params.partnerId,
        orderStatus: { $in: ['PICKED_UP', 'OUT_FOR_DELIVERY'] },
      })
        .sort({ pickedUpAt: -1 })
        .lean(),
    ]);

    const shopIds = Array.from(new Set(readyOrders.map((o) => String(o.shopId))));
    const shops: any[] = shopIds.length
      ? await ShopModel.find({ _id: { $in: shopIds } }).lean()
      : [];
    const shopMap = new Map(shops.map((s) => [s._id.toString(), s]));

    const hasPartnerCoords =
      typeof params.partnerLat === 'number' &&
      typeof params.partnerLng === 'number' &&
      isValidCoordPair(params.partnerLat, params.partnerLng);

    const strictRadiusMode = rules.onDemandServiceAreaMode === 'STRICT_PARTNER_RADIUS';
    const partnerCentroid = locality?.centroid;
    const partnerRadiusKm = Math.min(7, Math.max(1, Number(locality?.serviceRadiusKm) || 5));

    const availableOrders: AvailableOrderSummary[] = [];

    for (const order of readyOrders) {
      const shop = shopMap.get(String(order.shopId));
      if (!shop || !isStorePubliclyOrderable(shop)) continue;

      const dLat = order.deliveryLocation?.latitude ?? order.deliveryLocation?.geoJSON?.coordinates?.[1];
      const dLng = order.deliveryLocation?.longitude ?? order.deliveryLocation?.geoJSON?.coordinates?.[0];
      if (!isValidCoordPair(dLat, dLng)) continue;

      if (
        strictRadiusMode &&
        partnerCentroid &&
        isValidCoordPair(partnerCentroid.latitude, partnerCentroid.longitude)
      ) {
        const distFromLocality = haversineDistanceKm(
          partnerCentroid.latitude,
          partnerCentroid.longitude,
          dLat,
          dLng
        );
        if (distFromLocality > partnerRadiusKm) continue;
      }

      const sLat = shop.location?.latitude ?? order.shopLocation?.latitude;
      const sLng = shop.location?.longitude ?? order.shopLocation?.longitude;
      const validShopCoords = isValidCoordPair(sLat, sLng);

      const estPartnerToShop =
        hasPartnerCoords && validShopCoords
          ? Math.round(haversineDistanceKm(params.partnerLat!, params.partnerLng!, sLat, sLng) * 10) / 10
          : null;
      const estShopToCustomer =
        validShopCoords
          ? Math.round(haversineDistanceKm(sLat, sLng, dLat, dLng) * 10) / 10
          : null;

      const weightKg = (order.items || []).reduce(
        (sum: number, it: any) => sum + (Number(it.weightKg) || 0.5) * (Number(it.quantity) || 1),
        0
      );
      const compensationPaise =
        Number(order.travellerEarningsPaise) > 0
          ? Number(order.travellerEarningsPaise)
          : Math.round((Number(order.travellerEarnings) || 25) * 100);

      const destLocality =
        order.deliveryLocation?.city || order.deliveryLocation?.district || 'Local Area';
      const shopLoc = shop.location?.city || order.shopLocation?.city || 'Local Shop';

      if (
        params.destinationFilter &&
        destLocality.toLowerCase() !== params.destinationFilter.toLowerCase()
      ) {
        continue;
      }
      if (params.shopFilter && String(order.shopId) !== params.shopFilter) {
        continue;
      }

      availableOrders.push({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        checkoutCode: order.checkoutCode || order.orderNumber,
        shopOrderCode: order.shopOrderCode || order.orderNumber,
        shopId: String(order.shopId),
        shopName: order.shopName || shop.businessName,
        shopLocality: shopLoc,
        shopAddress: shop.address || shop.location?.formattedAddress || shopLoc,
        shopCoordinates: validShopCoords ? { latitude: sLat, longitude: sLng } : null,
        destinationLocality: destLocality,
        destinationCoordinates: null, // Exact customer coords masked before pickup!
        estimatedPartnerToShopKm: estPartnerToShop,
        estimatedShopToCustomerKm: estShopToCustomer,
        distanceIsEstimate: true,
        packageCount: Number(order.packageCountExpected) || 1,
        weightKg: Math.max(0.1, Math.round(weightKg * 100) / 100),
        deliveryType: order.deliveryType || 'STANDARD',
        isUrgentDedicated: Boolean(order.isUrgentDedicated),
        expectedCompensationPaise: compensationPaise,
        expectedCompensationRupees: Math.round(compensationPaise) / 100,
        deliveryDeadlineAt: order.deliveryDeadlineAt ? new Date(order.deliveryDeadlineAt).toISOString() : null,
        createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : now.toISOString(),
      });
    }

    if (hasPartnerCoords) {
      availableOrders.sort((a, b) => {
        if (a.isUrgentDedicated !== b.isUrgentDedicated) return a.isUrgentDedicated ? -1 : 1;
        const da = a.estimatedPartnerToShopKm ?? 9999;
        const db = b.estimatedPartnerToShopKm ?? 9999;
        return da - db;
      });
    }

    // Build dynamic convenience filters from actual orders (never hard-coded)
    const destinationCounts = new Map<string, number>();
    const shopCounts = new Map<string, { shopId: string; shopName: string; count: number }>();
    for (const o of availableOrders) {
      destinationCounts.set(o.destinationLocality, (destinationCounts.get(o.destinationLocality) || 0) + 1);
      const cur = shopCounts.get(o.shopId) || { shopId: o.shopId, shopName: o.shopName, count: 0 };
      cur.count += 1;
      shopCounts.set(o.shopId, cur);
    }

    // Hydrate My Pickups (active reservations)
    const pickupOrderIds = Array.from(new Set(activeReservations.flatMap((r) => r.orderIds || [])));
    const [pickupOrders, pickupPkgs]: [any[], any[]] = pickupOrderIds.length
      ? await Promise.all([
          OrderModel.find({ _id: { $in: pickupOrderIds } }).lean(),
          PackageModel.find({ orderId: { $in: pickupOrderIds } }).lean(),
        ])
      : [[], []];
    const pickupOrderMap = new Map(pickupOrders.map((o) => [o._id.toString(), o]));

    const myPickups = activeReservations.map((res) => {
      const ordersForRes = (res.orderIds || [])
        .map((id: string) => pickupOrderMap.get(id))
        .filter(Boolean)
        .map((o: any) => {
          const dto = toTravellerOrderDTO(o);
          const pkgsForOrder = pickupPkgs
            .filter((p: any) => p.orderId === o._id.toString())
            .map((p: any) => ({
              packageId: p.packageId,
              sequenceNumber: p.sequenceNumber,
              totalOrderPackages: p.totalOrderPackages,
              custodyState: p.custodyState,
              pickupPin:
                p.custodyState === 'ASSIGNED' && p.pickupPinEncrypted
                  ? decryptScopedPin('PICKUP', p.pickupPinEncrypted)
                  : null,
            }));
          // Pre-pickup privacy: mask exact customer street address, coordinates, and Go-to-Customer URL until PICKED_UP
          const loc = dto.deliveryLocation || {};
          return {
            ...dto,
            deliveryLocation: {
              city: loc.city || 'Destination Area',
              district: loc.district || '',
              state: loc.state || '',
              postalCode: loc.postalCode || '',
            },
            navigationUrl: undefined,
            packages: pkgsForOrder,
          };
        });

      const remainingSeconds = Math.max(
        0,
        Math.floor((new Date(res.expiresAt).getTime() - now.getTime()) / 1000)
      );

      return {
        reservationId: res.reservationId,
        routePoolId: res.routePoolId,
        status: res.status,
        reservedAt: res.reservedAt,
        expiresAt: res.expiresAt,
        durationSeconds: res.durationSeconds,
        remainingSeconds,
        acceptedCompensationPaise: res.acceptedCompensationPaise,
        orders: ordersForRes,
      };
    });

    // Hydrate Active Deliveries (picked up packages — exact customer destination unlocked!)
    const activeDelivOrderIds = activeDeliveredOrders.map((o) => o._id.toString());
    const activeDelivPkgs: any[] = activeDelivOrderIds.length
      ? await PackageModel.find({ orderId: { $in: activeDelivOrderIds } }).lean()
      : [];

    const activeDeliveries = activeDeliveredOrders.map((o) => {
      const dto = toTravellerOrderDTO(o);
      const pkgs = activeDelivPkgs
        .filter((p) => p.orderId === o._id.toString())
        .map((p) => ({
          packageId: p.packageId,
          sequenceNumber: p.sequenceNumber,
          totalOrderPackages: p.totalOrderPackages,
          custodyState: p.custodyState,
        }));
      return { ...dto, packages: pkgs };
    });

    return {
      serverNow: now.toISOString(),
      isAvailableOnline: profile?.isAvailableOnline !== false,
      cooldownUntil: profile?.reservationCooldownUntil || null,
      pickupReservationDurationSeconds: Number(rules.pickupReservationDurationSeconds || 1200),
      maxSimultaneousReservations: Number(rules.maxSimultaneousReservations || 1),
      availableOrders,
      destinations: Array.from(destinationCounts.entries()).map(([name, count]) => ({ name, count })),
      shops: Array.from(shopCounts.values()),
      myPickups,
      activeDeliveries,
    };
  }

  /**
   * Atomically reserves one or more READY_FOR_PICKUP orders without requiring a TravellerTrip.
   */
  public async takeOrders(params: {
    partnerId: string;
    partnerName: string;
    orderIds: string[];
    idempotencyKey?: string;
  }) {
    const now = this.getNow();
    const uniqueOrderIds = Array.from(new Set(params.orderIds.map((id) => id.trim()).filter(Boolean)));
    if (uniqueOrderIds.length === 0) {
      throw new Error('Select at least one order to take');
    }

    // Reconcile any expired reservations first so stale reservations never block availability
    await this.reconcileExpiredReservations({ now, orderIds: uniqueOrderIds });

    // Idempotency replay check
    if (params.idempotencyKey) {
      const existing: any = await PickupReservationModel.findOne({
        partnerId: params.partnerId,
        idempotencyKey: params.idempotencyKey,
      }).lean();
      if (existing) {
        const orders: any[] = await OrderModel.find({ _id: { $in: existing.orderIds } }).lean();
        const pool: any = await RoutePoolModel.findById(existing.routePoolId).lean();
        return {
          idempotentReplay: true,
          reservation: existing,
          routePool: pool,
          orders,
        };
      }
    }

    const rules = await this.getRules();
    const durationSeconds = Math.max(120, Number(rules.pickupReservationDurationSeconds || 1200));
    const maxSimultaneous = Math.max(1, Number(rules.maxSimultaneousReservations || 1));

    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const profile: any = await PartnerProfileModel.findOne({ partnerId: params.partnerId }, null, opt);
      if (!profile || profile.verificationStatus !== 'VERIFIED') {
        throw new Error('Forbidden: Delivery partner verification is required');
      }
      if (profile.reservationCooldownUntil && new Date(profile.reservationCooldownUntil) > now) {
        throw new Error('Temporary reservation cooldown is active due to repeated expired pickups.');
      }

      const activeResCount = await PickupReservationModel.countDocuments(
        {
          partnerId: params.partnerId,
          status: { $in: ['ACTIVE', 'PARTIALLY_PICKED_UP'] },
          expiresAt: { $gt: now },
        },
        opt
      );
      if (activeResCount >= maxSimultaneous) {
        throw new Error(
          `You already have ${activeResCount} active uncollected pickup reservation(s). Collect or release it first.`
        );
      }

      const claimedOrders: any[] = [];
      for (const oid of uniqueOrderIds) {
        if (!mongoose.Types.ObjectId.isValid(oid)) {
          throw new Error(`Invalid order ID: ${oid}`);
        }
        const claimed: any = await OrderModel.findOneAndUpdate(
          {
            _id: oid,
            orderStatus: 'READY_FOR_PICKUP',
            $or: [{ travellerId: null }, { travellerId: { $exists: false } }],
          },
          {
            $set: {
              orderStatus: 'TRAVELLER_ASSIGNED',
              travellerId: params.partnerId,
              travellerName: params.partnerName,
              assignmentMode: 'ON_DEMAND',
            },
          },
          { ...opt, new: true }
        );
        if (!claimed) {
          throw new Error('Conflict: One or more selected orders were already taken or are not ready for pickup');
        }
        claimedOrders.push(claimed);
      }

      // Validate urgent isolation & capacity
      const hasUrgent = claimedOrders.some((o) => Boolean(o.isUrgentDedicated));
      if (hasUrgent && claimedOrders.length > 1) {
        throw new Error('Urgent dedicated delivery orders cannot be combined with other orders');
      }

      const totalWeightKg = claimedOrders.reduce(
        (sum, o) =>
          sum +
          (o.items || []).reduce(
            (s: number, it: any) => s + (Number(it.weightKg) || 0.5) * (Number(it.quantity) || 1),
            0
          ),
        0
      );
      const maxWeight = Number(profile.maxWeightKg || 15);
      const maxPackages = Number(profile.maxPackageCapacity || 5);
      if (totalWeightKg > maxWeight) {
        throw new Error(`Selected orders exceed your carrying weight capacity (${maxWeight} kg)`);
      }
      if (claimedOrders.length > maxPackages) {
        throw new Error(`Selected orders exceed your package capacity (${maxPackages})`);
      }

      // Validate all shops are verified & open
      const shopIds = Array.from(new Set(claimedOrders.map((o) => String(o.shopId))));
      const shops: any[] = await ShopModel.find({ _id: { $in: shopIds } }, null, opt).lean();
      const shopMap = new Map(shops.map((s) => [s._id.toString(), s]));
      for (const oid of shopIds) {
        const shop = shopMap.get(oid);
        if (!shop || !isStorePubliclyOrderable(shop)) {
          throw new Error('One or more shops are currently unavailable or suspended');
        }
      }

      const expiresAt = new Date(now.getTime() + durationSeconds * 1000);
      const reservationId = `RES-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const poolCode = `NP-OD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const assignmentNonce = generateAssignmentNonce();

      const pickupStops = shopIds.map((sid) => {
        const shop = shopMap.get(sid)!;
        const ordersForShop = claimedOrders.filter((o) => String(o.shopId) === sid);
        return {
          shopId: sid,
          shopName: shop.businessName,
          shopAddress: shop.address || shop.location?.formattedAddress || '',
          location: shop.location,
          orderIds: ordersForShop.map((o) => o._id.toString()),
          packageCount: ordersForShop.length,
          isPickedUp: false,
        };
      });

      const firstOrder = claimedOrders[0];
      const compensationPaise = claimedOrders.reduce(
        (sum, o) =>
          sum +
          (Number(o.travellerEarningsPaise) > 0
            ? Number(o.travellerEarningsPaise)
            : Math.round((Number(o.travellerEarnings) || 25) * 100)),
        0
      );

      const poolDocs: any[] = await RoutePoolModel.create(
        [
          {
            poolCode,
            reservationId,
            pickupReservationExpiresAt: expiresAt,
            assignmentMode: 'ON_DEMAND',
            travellerId: params.partnerId,
            travellerName: params.partnerName,
            origin: pickupStops[0].location,
            destination: firstOrder.deliveryLocation,
            destinationLocalityKey: (firstOrder.deliveryLocation?.city || 'local').toLowerCase(),
            destinationLabel: firstOrder.deliveryLocation?.city || 'Local Area',
            orderIds: claimedOrders.map((o) => o._id.toString()),
            pickupStops,
            packageCount: claimedOrders.length,
            totalWeightKg: Math.round(totalWeightKg * 100) / 100,
            status: 'ACCEPTED',
            estimatedEarnings: Math.round(compensationPaise) / 100,
            acceptedAt: now,
          },
        ],
        opt
      );
      const pool = poolDocs[0];

      const allPackageIds: string[] = [];
      for (const ord of claimedOrders) {
        ord.routePoolId = pool._id.toString();
        ord.reservationId = reservationId;
        ord.pickupReservationExpiresAt = expiresAt;
        ord.statusHistory.push({
          status: 'TRAVELLER_ASSIGNED',
          timestamp: now,
          updatedBy: params.partnerId,
          note: `On-demand pickup reserved (${reservationId}) for ${Math.round(durationSeconds / 60)} minutes`,
        });
        await ord.save(opt);

        const pkgs = await assignPickupPinsToOrderPackages(
          {
            order: ord,
            partnerId: params.partnerId,
            partnerName: params.partnerName,
            routePoolId: pool._id.toString(),
            expiresAt,
            now,
          },
          opt
        );
        for (const p of pkgs) {
          allPackageIds.push(p.packageId);
        }
      }

      const resDocs: any[] = await PickupReservationModel.create(
        [
          {
            reservationId,
            orderIds: claimedOrders.map((o) => o._id.toString()),
            packageIds: allPackageIds,
            routePoolId: pool._id.toString(),
            assignmentMode: 'ON_DEMAND',
            partnerId: params.partnerId,
            partnerName: params.partnerName,
            status: 'ACTIVE',
            reservedAt: now,
            expiresAt,
            durationSeconds,
            assignmentVersion: 1,
            assignmentNonce,
            acceptedCompensationPaise: compensationPaise,
            idempotencyKey: params.idempotencyKey || undefined,
          },
        ],
        opt
      );

      return {
        idempotentReplay: false,
        reservation: resDocs[0].toObject(),
        routePool: pool.toObject(),
        orders: claimedOrders.map((o) => o.toObject()),
      };
    });

    if (!result.idempotentReplay) {
      for (const ord of result.orders as any[]) {
        await notificationService.notify({
          userId: ord.customerId,
          title: 'Delivery Partner Assigned',
          message: `${params.partnerName} accepted your order #${ord.orderNumber} and is heading to ${ord.shopName}.`,
          type: 'TRAVELLER_ASSIGNED',
          entityType: 'ORDER',
          entityId: ord._id.toString(),
        }).catch(() => {});
      }
    }

    return result;
  }

  /**
   * Voluntary release by the assigned partner BEFORE physical pickup.
   */
  public async releaseReservation(params: {
    reservationId: string;
    partnerId: string;
    reason?: string;
  }) {
    const now = this.getNow();
    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const resDoc: any = await PickupReservationModel.findOne(
        { reservationId: params.reservationId },
        null,
        opt
      );
      if (!resDoc) {
        throw new Error('Reservation not found');
      }
      if (resDoc.partnerId !== params.partnerId) {
        throw new Error('Forbidden: You do not own this reservation');
      }
      if (!['ACTIVE'].includes(resDoc.status)) {
        throw new Error(`Reservation in status ${resDoc.status} cannot be voluntarily released`);
      }

      // Guard: never allow ordinary voluntary release if any package is already physically collected
      const pkgs: any[] = await PackageModel.find(
        { orderId: { $in: resDoc.orderIds } },
        null,
        opt
      );
      const anyCollected = pkgs.some((p) =>
        ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(p.custodyState)
      );
      if (anyCollected) {
        throw new Error(
          'Collected packages cannot be voluntarily released. Contact Admin for controlled custody resolution.'
        );
      }

      resDoc.status = 'RELEASED';
      resDoc.releasedAt = now;
      resDoc.releaseReason = params.reason || 'PARTNER_VOLUNTARY_RELEASE';
      await resDoc.save(opt);

      const affectedShopIds = new Set<string>();
      for (const orderId of resDoc.orderIds || []) {
        await invalidateOrderPickupPins(
          {
            orderId,
            actorId: params.partnerId,
            actorRole: 'TRAVELLER',
            reason: `Partner voluntarily released reservation ${resDoc.reservationId}: ${resDoc.releaseReason}`,
          },
          opt
        );

        const ord: any = await OrderModel.findOneAndUpdate(
          { _id: orderId, travellerId: params.partnerId, orderStatus: 'TRAVELLER_ASSIGNED' },
          {
            $set: { orderStatus: 'READY_FOR_PICKUP' },
            $unset: {
              travellerId: '',
              travellerName: '',
              routePoolId: '',
              travellerTripId: '',
              reservationId: '',
              pickupReservationExpiresAt: '',
            },
            $push: {
              statusHistory: {
                status: 'READY_FOR_PICKUP',
                timestamp: now,
                updatedBy: params.partnerId,
                note: `Partner voluntarily released reservation (${resDoc.reservationId})`,
              },
            },
          },
          { ...opt, new: true }
        );
        if (ord) affectedShopIds.add(String(ord.shopId));
      }

      if (resDoc.routePoolId) {
        await RoutePoolModel.updateOne(
          { _id: resDoc.routePoolId },
          { $set: { status: 'CANCELLED', orderIds: [], pickupStops: [] } },
          opt
        );
      }

      await PartnerLiveLocationModel.updateOne(
        { partnerId: params.partnerId },
        { $set: { isSharingActive: false, shopIds: [] } },
        opt
      );

      await PartnerProfileModel.updateOne(
        { partnerId: params.partnerId },
        { $inc: { voluntaryReleaseCount: 1 } },
        opt
      );

      return {
        reservationId: resDoc.reservationId,
        releasedOrderIds: resDoc.orderIds,
        affectedShopIds: Array.from(affectedShopIds),
      };
    });

    for (const shopId of result.affectedShopIds) {
      const shop: any = await ShopModel.findById(shopId).select('ownerId').lean();
      if (shop?.ownerId) {
        await notificationService.notify({
          userId: shop.ownerId,
          title: 'Partner Released Pickup',
          message: `The partner released pickup reservation ${result.reservationId}. Your order is back in Available Orders.`,
          type: 'ORDER_READY',
          entityType: 'SHOP',
          entityId: shopId,
        }).catch(() => {});
      }
    }

    return result;
  }
}

export const onDemandDeliveryService = new OnDemandDeliveryService();
