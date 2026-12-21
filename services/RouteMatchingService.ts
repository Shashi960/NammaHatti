import mongoose from 'mongoose';
import { OrderModel } from '@/models/Order';
import { RoutePoolModel } from '@/models/RoutePool';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { KYCVerificationModel } from '@/models/KYCVerification';
import {
  getAdminPartnerApprovalReadiness,
  isMockVerificationBlockedInProduction,
} from '@/lib/partnerVerification';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { ShopModel } from '@/models/Shop';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { Order } from '@/types/order';
import { TravellerTrip } from '@/types/traveller';
import { RoutePool, PickupStop } from '@/types/routePool';
import { haversineDistanceKm } from './MapService';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { runWithTransaction } from '@/lib/mongodb';

export interface RouteMatchExplanation {
  orderId: string;
  orderNumber: string;
  matched: boolean;
  reasons: string[];
  originDistanceKm?: number;
  destinationDistanceKm?: number;
  localityDistanceKm?: number;
}

export interface IRouteMatchingService {
  findCompatibleOrdersForTrip(
    trip: TravellerTrip,
    travellerId: string
  ): Promise<{ compatibleOrders: Order[]; explanations: RouteMatchExplanation[] }>;
  createRoutePoolForTrip(trip: TravellerTrip, orderIds: string[]): Promise<RoutePool>;
  acceptRoutePool(poolId: string, travellerId: string, travellerName: string): Promise<RoutePool>;
}

export class DeterministicRouteMatchingService implements IRouteMatchingService {
  async findCompatibleOrdersForTrip(
    trip: TravellerTrip,
    travellerId: string
  ): Promise<{ compatibleOrders: Order[]; explanations: RouteMatchExplanation[] }> {
    // 1 & 2. Verify Stage B Delivery Partner Eligibility & Approved Locality
    const [profile, kyc, locality]: [any, any, any] = await Promise.all([
      PartnerProfileModel.findOne({ partnerId: travellerId }).lean(),
      KYCVerificationModel.findOne({ partnerId: travellerId }).lean(),
      PartnerLocalityModel.findOne({ partnerId: travellerId }).lean(),
    ]);
    const readiness = getAdminPartnerApprovalReadiness(profile, locality);
    const blockedByMockProd = isMockVerificationBlockedInProduction(profile, kyc);
    if (
      !profile ||
      profile.verificationStatus !== 'VERIFIED' ||
      !readiness.ready ||
      blockedByMockProd
    ) {
      return {
        compatibleOrders: [],
        explanations: [
          {
            orderId: '',
            orderNumber: '',
            matched: false,
            reasons: [
              readiness.missingChecks[0] ||
                'Manual delivery partner verification and admin-approved locality are required before matching routes.',
            ],
          },
        ],
      };
    }

    // 3. Get matching radius rules
    const rulesDoc: any = await BusinessRulesModel.findOne().lean();
    const matchRadiusKm = rulesDoc?.orderMatchRadiusKm || DEFAULT_BUSINESS_RULES.orderMatchRadiusKm;
    const partnerRadiusKm = Math.min(locality.radiusKm || 5, rulesDoc?.partnerMaxRadiusKm || 7);

    // 4. Query candidate orders: unassigned & ready/matching from currently VERIFIED shops only
    const candidateOrders: any[] = await OrderModel.find({
      orderStatus: { $in: ['READY_FOR_PICKUP', 'SHOP_CONFIRMED', 'PREPARING', 'ROUTE_MATCHING'] },
      travellerId: { $in: [null, undefined, ''] },
    }).lean();

    const candidateShopIds = Array.from(
      new Set(candidateOrders.map((o) => String(o.shopId)).filter((id) => mongoose.Types.ObjectId.isValid(id)))
    );
    const candidateShops: any[] =
      candidateShopIds.length > 0
        ? await ShopModel.find({ _id: { $in: candidateShopIds } })
            .select('_id verificationStatus')
            .lean()
        : [];
    const verifiedShopSet = new Set(
      candidateShops.filter((s) => isStorePubliclyOrderable(s)).map((s) => s._id.toString())
    );

    const compatibleOrders: Order[] = [];
    const explanations: RouteMatchExplanation[] = [];

    let currentPackages = trip.currentPackageCount || 0;
    let currentWeight = trip.currentWeightKg || 0;

    for (const order of candidateOrders) {
      if (!verifiedShopSet.has(String(order.shopId))) {
        continue;
      }
      const reasons: string[] = [];
      let isEligible = true;

      // Pickup proximity to trip origin (shop does NOT need to be inside partner residential locality)
      const originDist = haversineDistanceKm(
        trip.origin.latitude,
        trip.origin.longitude,
        order.shopLocation.latitude,
        order.shopLocation.longitude
      );

      // Delivery proximity to trip destination
      const destDist = haversineDistanceKm(
        trip.destination.latitude,
        trip.destination.longitude,
        order.deliveryLocation.latitude,
        order.deliveryLocation.longitude
      );

      // Customer delivery proximity to partner's verified residential locality centroid
      const localityDist = haversineDistanceKm(
        locality.centroid.latitude,
        locality.centroid.longitude,
        order.deliveryLocation.latitude,
        order.deliveryLocation.longitude
      );

      if (originDist > matchRadiusKm) {
        isEligible = false;
        reasons.push(
          `Pickup shop (${originDist.toFixed(1)} km) exceeds origin match radius of ${matchRadiusKm} km`
        );
      } else {
        reasons.push(`Pickup shop is nearby origin (${originDist.toFixed(1)} km <= ${matchRadiusKm} km)`);
      }

      if (destDist > matchRadiusKm) {
        isEligible = false;
        reasons.push(
          `Delivery location (${destDist.toFixed(1)} km) exceeds destination match radius of ${matchRadiusKm} km`
        );
      } else {
        reasons.push(
          `Delivery location is nearby destination (${destDist.toFixed(1)} km <= ${matchRadiusKm} km)`
        );
      }

      if (localityDist > partnerRadiusKm) {
        isEligible = false;
        reasons.push(
          `Delivery location (${localityDist.toFixed(1)} km) is outside your verified locality radius of ${partnerRadiusKm} km`
        );
      } else {
        reasons.push(
          `Within verified locality radius (${localityDist.toFixed(1)} km <= ${partnerRadiusKm} km)`
        );
      }

      const orderPackageCount = order.items.reduce((sum: number, it: any) => sum + (it.quantity || 1), 0);
      const orderWeight = order.items.reduce((sum: number, it: any) => sum + (it.weightKg || 0.5) * (it.quantity || 1), 0);

      if (currentPackages + orderPackageCount > trip.maxPackageCapacity) {
        isEligible = false;
        reasons.push(
          `Order requires ${orderPackageCount} package slots, exceeding remaining capacity of ${Math.max(0, trip.maxPackageCapacity - currentPackages)}`
        );
      }

      if (currentWeight + orderWeight > trip.maxWeightKg) {
        isEligible = false;
        reasons.push(
          `Order weight (${orderWeight.toFixed(1)} kg) exceeds remaining weight allowance of ${Math.max(0, trip.maxWeightKg - currentWeight).toFixed(1)} kg`
        );
      }

      explanations.push({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        matched: isEligible,
        reasons,
        originDistanceKm: originDist,
        destinationDistanceKm: destDist,
        localityDistanceKm: localityDist,
      });

      if (isEligible) {
        compatibleOrders.push(order as unknown as Order);
        currentPackages += orderPackageCount;
        currentWeight += orderWeight;
      }
    }

    return { compatibleOrders, explanations };
  }

  async createRoutePoolForTrip(trip: TravellerTrip, orderIds: string[]): Promise<RoutePool> {
    const uniqueOrderIds = Array.from(new Set(orderIds));
    const orders: any[] = await OrderModel.find({
      _id: { $in: uniqueOrderIds },
      travellerId: { $in: [null, undefined, ''] },
      orderStatus: { $in: ['READY_FOR_PICKUP', 'SHOP_CONFIRMED', 'PREPARING', 'ROUTE_MATCHING'] },
    }).lean();

    if (orders.length !== uniqueOrderIds.length || orders.length === 0) {
      throw new Error('One or more selected orders are no longer available for route pooling');
    }

    const shopMap = new Map<
      string,
      { shopName: string; shopAddress: string; location: any; orderIds: string[]; packageCount: number }
    >();

    let totalWeightKg = 0;
    let totalEarnings = 0;
    let packageCount = 0;

    for (const ord of orders) {
      const sId = ord.shopId;
      const count = ord.items.reduce((sum: number, it: any) => sum + (it.quantity || 1), 0);
      const weight = ord.items.reduce((sum: number, it: any) => sum + (it.weightKg || 0.5) * (it.quantity || 1), 0);

      packageCount += count;
      totalWeightKg += weight;
      totalEarnings += ord.travellerEarnings || 0;

      if (!shopMap.has(sId)) {
        shopMap.set(sId, {
          shopName: ord.shopName,
          shopAddress: ord.shopLocation.formattedAddress,
          location: ord.shopLocation,
          orderIds: [ord._id.toString()],
          packageCount: count,
        });
      } else {
        const existing = shopMap.get(sId)!;
        existing.orderIds.push(ord._id.toString());
        existing.packageCount += count;
      }
    }

    const remainingSlots = (trip.maxPackageCapacity || 0) - (trip.currentPackageCount || 0);
    const remainingWeight = (trip.maxWeightKg || 0) - (trip.currentWeightKg || 0);
    if (packageCount > remainingSlots || totalWeightKg > remainingWeight + 0.001) {
      throw new Error('Selected orders exceed remaining trip package or weight capacity');
    }

    const pickupStops: PickupStop[] = Array.from(shopMap.entries()).map(([shopId, data]) => ({
      shopId,
      shopName: data.shopName,
      shopAddress: data.shopAddress,
      location: data.location,
      orderIds: data.orderIds,
      packageCount: data.packageCount,
      isPickedUp: false,
    }));

    const estimatedExtraTimeMinutes = pickupStops.length * 8 + 5;
    const poolCode = `POOL-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 90)}`;

    const pool = await RoutePoolModel.create({
      poolCode,
      travellerTripId: trip._id ? trip._id.toString() : '',
      travellerId: trip.travellerId,
      travellerName: trip.travellerName,
      origin: trip.origin,
      destination: trip.destination,
      orderIds: orders.map((o: any) => o._id.toString()),
      pickupStops,
      packageCount,
      totalWeightKg: Math.round(totalWeightKg * 10) / 10,
      status: 'OPEN',
      estimatedExtraTimeMinutes,
      estimatedEarnings: totalEarnings,
    });

    return pool.toObject() as RoutePool;
  }

  /**
   * Atomically accepts a route pool, claims unassigned orders, updates trip capacity,
   * and cancels competing OPEN pools containing those claimed orders.
   */
  async acceptRoutePool(poolId: string, travellerId: string, travellerName: string): Promise<RoutePool> {
    // 1. Verify Stage B manual delivery partner approval & approved locality before starting transaction
    const [profile, kyc, locality]: [any, any, any] = await Promise.all([
      PartnerProfileModel.findOne({ partnerId: travellerId }).lean(),
      KYCVerificationModel.findOne({ partnerId: travellerId }).lean(),
      PartnerLocalityModel.findOne({ partnerId: travellerId }).lean(),
    ]);

    const readiness = getAdminPartnerApprovalReadiness(profile, locality);
    if (!profile || profile.verificationStatus !== 'VERIFIED' || !readiness.ready) {
      throw new Error(
        `KYC / Partner verification incomplete: ${readiness.missingChecks[0] || 'Manual verification and admin approval required'}`
      );
    }
    if (isMockVerificationBlockedInProduction(profile, kyc)) {
      throw new Error('Mock KYC verification cannot authorize production delivery operations');
    }
    if (
      !locality ||
      locality.verificationStatus === 'PENDING_VERIFICATION' ||
      locality.verificationStatus === 'REJECTED'
    ) {
      throw new Error('Admin-approved residential locality is required before accepting route pool');
    }

    const { result } = await runWithTransaction(async (session) => {
      const opt = session ? { session } : {};

      // 2. Atomically lock RoutePool from OPEN -> ACCEPTED (never let another partner claim a trip pool owned by someone else)
      const lockedPool = await RoutePoolModel.findOneAndUpdate(
        {
          _id: poolId,
          status: 'OPEN',
          $or: [{ travellerId: { $in: ['', null] } }, { travellerId }, { travellerId: { $exists: false } }],
        },
        {
          $set: {
            status: 'ACCEPTED',
            travellerId,
            travellerName,
            acceptedAt: new Date(),
          },
        },
        { returnDocument: 'after', ...opt }
      );

      if (!lockedPool) {
        const existing: any = await RoutePoolModel.findById(poolId, null, opt).lean();
        if (!existing) throw new Error('Route pool not found');
        if (existing.travellerId && existing.travellerId !== travellerId && existing.status === 'OPEN') {
          throw new Error('Forbidden: Another partner owns this route pool');
        }
        throw new Error(`Route pool is already ${existing.status}`);
      }

      const targetOrderIds = lockedPool.orderIds || [];
      if (targetOrderIds.length === 0) {
        if (!session) {
          await RoutePoolModel.updateOne({ _id: poolId }, { $set: { status: 'OPEN', acceptedAt: null } });
        }
        throw new Error('Route pool contains no orders');
      }

      // 3. Verify trip capacity atomically if linked to a trip
      let updatedTripId: string | null = null;
      if (lockedPool.travellerTripId) {
        const tripUpdate = await TravellerTripModel.findOneAndUpdate(
          {
            _id: lockedPool.travellerTripId,
            travellerId,
            status: { $in: ['PLANNED', 'ACTIVE'] },
            $expr: {
              $and: [
                { $lte: [{ $add: ['$currentPackageCount', lockedPool.packageCount] }, '$maxPackageCapacity'] },
                { $lte: [{ $add: ['$currentWeightKg', lockedPool.totalWeightKg] }, '$maxWeightKg'] },
              ],
            },
          },
          {
            $inc: {
              currentPackageCount: lockedPool.packageCount,
              currentWeightKg: lockedPool.totalWeightKg,
            },
          },
          { returnDocument: 'after', ...opt }
        );

        if (!tripUpdate) {
          if (!session) {
            await RoutePoolModel.updateOne({ _id: poolId }, { $set: { status: 'OPEN', acceptedAt: null } });
          }
          throw new Error('Insufficient remaining trip capacity or invalid trip status');
        }
        updatedTripId = tripUpdate._id.toString();
      }

      // 4. Atomically claim unassigned orders so two concurrent pools cannot claim the same order
      const claimResult = await OrderModel.updateMany(
        {
          _id: { $in: targetOrderIds },
          travellerId: { $in: [null, undefined, ''] },
          orderStatus: { $in: ['READY_FOR_PICKUP', 'SHOP_CONFIRMED', 'PREPARING', 'ROUTE_MATCHING'] },
        },
        {
          $set: {
            travellerId,
            travellerName,
            routePoolId: lockedPool._id.toString(),
            travellerTripId: lockedPool.travellerTripId || undefined,
            orderStatus: 'TRAVELLER_ASSIGNED',
          },
          $push: {
            statusHistory: {
              status: 'TRAVELLER_ASSIGNED',
              timestamp: new Date(),
              updatedBy: travellerName,
              note: `Assigned to traveller for pooled delivery (Route Pool ${lockedPool.poolCode})`,
            },
          },
        },
        opt
      );

      if (claimResult.modifiedCount !== targetOrderIds.length) {
        // Compensating rollback when running without multi-document transactions
        if (!session) {
          await OrderModel.updateMany(
            { _id: { $in: targetOrderIds }, routePoolId: lockedPool._id.toString() },
            {
              $unset: { travellerId: '', travellerName: '', routePoolId: '', travellerTripId: '' },
              $set: { orderStatus: 'READY_FOR_PICKUP' },
            }
          );
          if (updatedTripId) {
            await TravellerTripModel.updateOne(
              { _id: updatedTripId },
              {
                $inc: {
                  currentPackageCount: -lockedPool.packageCount,
                  currentWeightKg: -lockedPool.totalWeightKg,
                },
              }
            );
          }
          await RoutePoolModel.updateOne(
            { _id: poolId },
            { $set: { status: 'OPEN', acceptedAt: null } }
          );
        }
        throw new Error('One or more orders in this route pool were already claimed by another traveller');
      }

      // 5. Cancel any competing OPEN pools referencing any of the claimed orders
      await RoutePoolModel.updateMany(
        {
          _id: { $ne: lockedPool._id },
          status: 'OPEN',
          orderIds: { $in: targetOrderIds },
        },
        { $set: { status: 'CANCELLED' } },
        opt
      );

      return lockedPool.toObject() as RoutePool;
    });

    return result;
  }
}

export const routeMatchingService = new DeterministicRouteMatchingService();
