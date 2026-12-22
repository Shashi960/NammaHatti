import mongoose from 'mongoose';
import { OrderModel } from '@/models/Order';
import { RoutePoolModel } from '@/models/RoutePool';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import {
  getAdminPartnerApprovalReadiness,
  isMockVerificationBlockedInProduction,
} from '@/lib/partnerVerification';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { ShopModel } from '@/models/Shop';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import {
  analyzeOrderCapacity,
  buildDestinationLocalityKey,
  CorridorGeometry,
  evaluateOrderCorridorCompatibility,
} from '@/lib/routeCorridor';
import {
  buildGoogleMapsNavigationUrl,
  buildGoogleMapsPlaceUrl,
  quantizeApproximateCoord,
} from '@/lib/navigation';
import { toTravellerOrderSummaryDTO } from '@/lib/dto';
import { Order } from '@/types/order';
import { TravellerTrip } from '@/types/traveller';
import { RoutePool, PickupStop } from '@/types/routePool';
import { mapService } from './MapService';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { runWithTransaction } from '@/lib/mongodb';
import {
  assignPickupPinsToOrderPackages,
  invalidateOrderPickupPins,
} from '@/lib/packageCustody';

export interface RouteMatchExplanation {
  orderId: string;
  orderNumber: string;
  matched: boolean;
  reasons: string[];
  originDistanceKm?: number;
  destinationDistanceKm?: number;
  localityDistanceKm?: number;
  detourKm?: number;
  lateralDeviationKm?: number;
  estimatedRoadDetourKm?: number | null;
  pickupProgress?: number;
  deliveryProgress?: number;
  routeIsEstimate?: boolean;
}

export interface ShopPickupGroupDTO {
  shopId: string;
  shopName: string;
  verificationStatus: string;
  address: string;
  location: any;
  openingTime: string;
  closingTime: string;
  distanceFromOriginKm: number;
  estimatedDetourKm: number;
  lateralDeviationKm: number;
  estimatedRoadDetourKm: number | null;
  googleMapsNavigationUrl: string | null;
  orderCount: number;
  packageCount: number;
  totalWeightKg: number;
  readinessSummary: string;
  earliestDeadlineAt: string | null;
  estimatedEarningsTotal: number;
  orders: any[];
}

export interface DestinationDeliveryGroupDTO {
  destinationLocalityKey: string;
  destinationLabel: string;
  isUrgentDedicated?: boolean;
  allowRoutePooling?: boolean;
  approximateCenter: {
    latitude: number | null;
    longitude: number | null;
  };
  googleMapsDestinationAreaUrl: string | null;
  orderCount: number;
  pickupShopCount: number;
  totalPackages: number;
  totalWeightKg: number;
  estimatedMaxDetourKm: number;
  maxLateralDeviationKm: number;
  estimatedRoadDetourKm: number | null;
  routeIsEstimate: boolean;
  earliestDeadlineAt: string | null;
  estimatedEarningsTotal: number;
  shopGroups: ShopPickupGroupDTO[];
}

export interface IRouteMatchingService {
  findCompatibleOrdersForTrip(
    trip: TravellerTrip,
    travellerId: string
  ): Promise<{
    compatibleOrders: Order[];
    explanations: RouteMatchExplanation[];
    routeSummary?: CorridorGeometry;
  }>;
  findDestinationGroupedOpportunities(
    trip: TravellerTrip,
    travellerId: string
  ): Promise<{
    routeSummary: CorridorGeometry;
    destinationGroups: DestinationDeliveryGroupDTO[];
    explanations: RouteMatchExplanation[];
  }>;
  acceptSelectedOrdersForTrip(
    tripId: string,
    orderIds: string[],
    travellerId: string,
    travellerName: string
  ): Promise<{ routePool: RoutePool; orders: Order[] }>;
  createRoutePoolForTrip(trip: TravellerTrip, orderIds: string[]): Promise<RoutePool>;
  acceptRoutePool(poolId: string, travellerId: string, travellerName: string): Promise<RoutePool>;
}

async function verifyApprovedPartnerContext(travellerId: string) {
  const [profile, kyc, locality]: [any, any, any] = await Promise.all([
    PartnerProfileModel.findOne({ partnerId: travellerId }).lean(),
    KYCVerificationModel.findOne({ partnerId: travellerId }).lean(),
    PartnerLocalityModel.findOne({ partnerId: travellerId }).lean(),
  ]);
  const readiness = getAdminPartnerApprovalReadiness(profile, locality);
  const blockedByMockProd = isMockVerificationBlockedInProduction(profile, kyc);

  if (!profile || profile.verificationStatus !== 'VERIFIED' || !readiness.ready || blockedByMockProd) {
    return {
      ok: false as const,
      error: blockedByMockProd
        ? 'Mock KYC verification cannot authorize production delivery operations'
        : readiness.missingChecks[0] ||
          'Manual delivery partner verification and admin-approved locality are required before matching routes.',
    };
  }

  if (
    !locality ||
    locality.verificationStatus === 'PENDING_VERIFICATION' ||
    locality.verificationStatus === 'REJECTED'
  ) {
    return {
      ok: false as const,
      error: 'Admin-approved residential locality is required before delivery operations.',
    };
  }

  return { ok: true as const, profile, kyc, locality };
}

export class DeterministicRouteMatchingService implements IRouteMatchingService {
  async findCompatibleOrdersForTrip(
    trip: TravellerTrip,
    travellerId: string
  ): Promise<{
    compatibleOrders: Order[];
    explanations: RouteMatchExplanation[];
    routeSummary?: CorridorGeometry;
  }> {
    const partnerCheck = await verifyApprovedPartnerContext(travellerId);
    if (!partnerCheck.ok) {
      return {
        compatibleOrders: [],
        explanations: [
          {
            orderId: '',
            orderNumber: '',
            matched: false,
            reasons: [partnerCheck.error],
          },
        ],
      };
    }

    const rulesDoc: any = await BusinessRulesModel.findOne().lean();
    const matchRadiusKm = rulesDoc?.orderMatchRadiusKm || DEFAULT_BUSINESS_RULES.orderMatchRadiusKm;
    const partnerMaxRadiusKm = rulesDoc?.partnerMaxRadiusKm || DEFAULT_BUSINESS_RULES.partnerMaxRadiusKm;

    const corridor = await mapService.getRouteCorridor(
      { lat: trip.origin.latitude, lng: trip.origin.longitude },
      { lat: trip.destination.latitude, lng: trip.destination.longitude },
      trip.vehicleType
    );

    const candidateOrders: any[] = await OrderModel.find({
      orderStatus: { $in: ['READY_FOR_PICKUP', 'ROUTE_MATCHING', 'SHOP_CONFIRMED', 'PREPARING'] },
      travellerId: { $in: [null, undefined, ''] },
    })
      .sort({ deliveryDeadlineAt: 1, createdAt: 1 })
      .lean();

    const candidateShopIds = Array.from(
      new Set(candidateOrders.map((o) => String(o.shopId)).filter((id) => mongoose.Types.ObjectId.isValid(id)))
    );
    const candidateShops: any[] =
      candidateShopIds.length > 0
        ? await ShopModel.find({ _id: { $in: candidateShopIds } })
            .select('_id verificationStatus openingTime closingTime businessName address location')
            .lean()
        : [];
    const shopById = new Map<string, any>(candidateShops.map((s) => [s._id.toString(), s]));

    const compatibleOrders: Order[] = [];
    const explanations: RouteMatchExplanation[] = [];

    const remainingPackagesBase = Math.max(
      0,
      (trip.maxPackageCapacity || 0) - (trip.currentPackageCount || 0)
    );
    const remainingWeightBase = Math.max(
      0,
      (trip.maxWeightKg || 0) - (trip.currentWeightKg || 0)
    );

    for (const order of candidateOrders) {
      const shop = shopById.get(String(order.shopId));
      const isUrgent = order.deliveryType === 'URGENT' || order.allowRoutePooling === false;
      // Evaluate each order independently against the trip's current remaining capacity
      // so individual/selective UI choices aren't hidden when earlier orders take slots.
      const evalRes = evaluateOrderCorridorCompatibility({
        trip,
        corridor,
        locality: partnerCheck.locality,
        partnerMaxRadiusKm,
        matchRadiusKm,
        order,
        shop,
        remainingPackagesOverride: remainingPackagesBase,
        remainingWeightOverride: remainingWeightBase,
      });

      if (isUrgent && (trip.currentPackageCount || 0) > 0) {
        evalRes.matched = false;
        evalRes.reasons.push(
          'Urgent dedicated orders cannot share a trip that already carries pooled orders'
        );
      }

      explanations.push({
        orderId: order._id.toString(),
        orderNumber: order.orderNumber,
        matched: evalRes.matched,
        reasons: evalRes.reasons,
        originDistanceKm: evalRes.pickupDistanceFromOriginKm,
        destinationDistanceKm: evalRes.incrementalDetourKm,
        localityDistanceKm: evalRes.deliveryLocalityDistanceKm,
        detourKm: evalRes.incrementalDetourKm,
        lateralDeviationKm: evalRes.pickupDetourFromCorridorKm,
        estimatedRoadDetourKm: evalRes.routeIsEstimate ? null : evalRes.incrementalDetourKm,
        pickupProgress: evalRes.pickupProgress,
        deliveryProgress: evalRes.deliveryProgress,
        routeIsEstimate: evalRes.routeIsEstimate,
      });

      if (evalRes.matched) {
        compatibleOrders.push(order as unknown as Order);
      }
    }

    return { compatibleOrders, explanations, routeSummary: corridor };
  }

  async findDestinationGroupedOpportunities(
    trip: TravellerTrip,
    travellerId: string
  ): Promise<{
    routeSummary: CorridorGeometry;
    destinationGroups: DestinationDeliveryGroupDTO[];
    explanations: RouteMatchExplanation[];
  }> {
    const { compatibleOrders, explanations, routeSummary } = await this.findCompatibleOrdersForTrip(
      trip,
      travellerId
    );
    const corridor: CorridorGeometry = routeSummary || {
      points: [
        { lat: trip.origin.latitude, lng: trip.origin.longitude },
        { lat: trip.destination.latitude, lng: trip.destination.longitude },
      ],
      distanceKm: 0,
      durationMinutes: null,
      isEstimate: true,
      geometryType: 'STRAIGHT_LINE_FALLBACK',
    };

    const shopIds = Array.from(
      new Set(compatibleOrders.map((o: any) => String(o.shopId)).filter((id) => mongoose.Types.ObjectId.isValid(id)))
    );
    const shops: any[] = shopIds.length
      ? await ShopModel.find({ _id: { $in: shopIds } }).lean()
      : [];
    const shopById = new Map<string, any>(shops.map((s) => [s._id.toString(), s]));
    const expByOrderId = new Map<string, RouteMatchExplanation>(
      explanations.map((e) => [e.orderId, e])
    );

    const destGroupMap = new Map<
      string,
      {
        destinationLocalityKey: string;
        destinationLabel: string;
        latSum: number;
        lngSum: number;
        coordCount: number;
        maxDetourKm: number;
        maxLateralDeviationKm: number;
        earliestDeadlineMs: number | null;
        estimatedEarningsTotal: number;
        shopGroupsMap: Map<
          string,
          {
            shop: any;
            orderList: any[];
            minOriginKm: number;
            maxDetourKm: number;
            maxLateralDeviationKm: number;
            pickupProgress: number;
            packageCount: number;
            totalWeightKg: number;
            earliestDeadlineMs: number | null;
            estimatedEarningsTotal: number;
          }
        >;
      }
    >();

    for (const order of compatibleOrders as any[]) {
      const ordId = order._id.toString();
      const exp = expByOrderId.get(ordId);
      const cap = analyzeOrderCapacity(order);
      if (!cap.valid) continue;

      const shop = shopById.get(String(order.shopId));
      if (!shop || !isStorePubliclyOrderable(shop)) continue;

      const { key: baseDestKey, label: baseDestLabel } = buildDestinationLocalityKey(order.deliveryLocation);
      const isUrgent = order.deliveryType === 'URGENT' || order.allowRoutePooling === false;
      const destKey = isUrgent ? `URGENT::${ordId}` : baseDestKey;
      const destLabel = isUrgent ? `${baseDestLabel} (Urgent Dedicated)` : baseDestLabel;
      if (!destGroupMap.has(destKey)) {
        destGroupMap.set(destKey, {
          destinationLocalityKey: destKey,
          destinationLabel: destLabel,
          latSum: 0,
          lngSum: 0,
          coordCount: 0,
          maxDetourKm: 0,
          maxLateralDeviationKm: 0,
          earliestDeadlineMs: null,
          estimatedEarningsTotal: 0,
          shopGroupsMap: new Map(),
        });
      }
      const dGrp = destGroupMap.get(destKey)!;
      if (typeof order.deliveryLocation?.latitude === 'number' && typeof order.deliveryLocation?.longitude === 'number') {
        dGrp.latSum += order.deliveryLocation.latitude;
        dGrp.lngSum += order.deliveryLocation.longitude;
        dGrp.coordCount++;
      }
      dGrp.maxDetourKm = Math.max(dGrp.maxDetourKm, exp?.detourKm || 0);
      dGrp.maxLateralDeviationKm = Math.max(dGrp.maxLateralDeviationKm, exp?.lateralDeviationKm || 0);
      dGrp.estimatedEarningsTotal += Number(order.travellerEarnings || 0);

      const dlMs = order.deliveryDeadlineAt ? new Date(order.deliveryDeadlineAt).getTime() : null;
      if (dlMs && Number.isFinite(dlMs)) {
        dGrp.earliestDeadlineMs =
          dGrp.earliestDeadlineMs === null ? dlMs : Math.min(dGrp.earliestDeadlineMs, dlMs);
      }

      const sid = shop._id.toString();
      if (!dGrp.shopGroupsMap.has(sid)) {
        dGrp.shopGroupsMap.set(sid, {
          shop,
          orderList: [],
          minOriginKm: exp?.originDistanceKm ?? 0,
          maxDetourKm: exp?.detourKm ?? 0,
          maxLateralDeviationKm: exp?.lateralDeviationKm ?? 0,
          pickupProgress: exp?.pickupProgress ?? 0,
          packageCount: 0,
          totalWeightKg: 0,
          earliestDeadlineMs: null,
          estimatedEarningsTotal: 0,
        });
      }
      const sGrp = dGrp.shopGroupsMap.get(sid)!;
      sGrp.orderList.push(
        toTravellerOrderSummaryDTO(order, {
          estimatedDetourKm: exp?.detourKm,
          lateralDeviationKm: exp?.lateralDeviationKm,
          estimatedRoadDetourKm: corridor.isEstimate ? null : (exp?.detourKm ?? 0),
          pickupDistanceFromOriginKm: exp?.originDistanceKm,
          deliveryLocalityDistanceKm: exp?.localityDistanceKm,
          routeIsEstimate: corridor.isEstimate,
        })
      );
      sGrp.minOriginKm = Math.min(sGrp.minOriginKm, exp?.originDistanceKm ?? sGrp.minOriginKm);
      sGrp.maxDetourKm = Math.max(sGrp.maxDetourKm, exp?.detourKm ?? 0);
      sGrp.maxLateralDeviationKm = Math.max(sGrp.maxLateralDeviationKm, exp?.lateralDeviationKm ?? 0);
      sGrp.packageCount += cap.packageCount;
      sGrp.totalWeightKg = Math.round((sGrp.totalWeightKg + cap.weightKg) * 100) / 100;
      sGrp.estimatedEarningsTotal += Number(order.travellerEarnings || 0);
      if (dlMs && Number.isFinite(dlMs)) {
        sGrp.earliestDeadlineMs =
          sGrp.earliestDeadlineMs === null ? dlMs : Math.min(sGrp.earliestDeadlineMs, dlMs);
      }
    }

    const destinationGroups: DestinationDeliveryGroupDTO[] = Array.from(destGroupMap.values()).map((d) => {
      const approxLat =
        d.coordCount > 0 ? quantizeApproximateCoord(d.latSum / d.coordCount) : null;
      const approxLng =
        d.coordCount > 0 ? quantizeApproximateCoord(d.lngSum / d.coordCount) : null;

      const shopGroups: ShopPickupGroupDTO[] = Array.from(d.shopGroupsMap.values())
        .sort((a, b) => a.pickupProgress - b.pickupProgress)
        .map((sg) => ({
          shopId: sg.shop._id.toString(),
          shopName: sg.shop.businessName,
          verificationStatus: sg.shop.verificationStatus,
          address: sg.shop.address || sg.shop.location?.formattedAddress || '',
          location: sg.shop.location,
          openingTime: sg.shop.openingTime || '',
          closingTime: sg.shop.closingTime || '',
          distanceFromOriginKm: Math.round(sg.minOriginKm * 100) / 100,
          estimatedDetourKm: Math.round(sg.maxDetourKm * 100) / 100,
          lateralDeviationKm: Math.round(sg.maxLateralDeviationKm * 100) / 100,
          estimatedRoadDetourKm: corridor.isEstimate ? null : Math.round(sg.maxDetourKm * 100) / 100,
          googleMapsNavigationUrl: buildGoogleMapsNavigationUrl(
            sg.shop.location?.latitude,
            sg.shop.location?.longitude,
            trip.vehicleType
          ),
          orderCount: sg.orderList.length,
          packageCount: sg.packageCount,
          totalWeightKg: sg.totalWeightKg,
          readinessSummary: `${sg.orderList.length} ready for pickup`,
          earliestDeadlineAt: sg.earliestDeadlineMs ? new Date(sg.earliestDeadlineMs).toISOString() : null,
          estimatedEarningsTotal: sg.estimatedEarningsTotal,
          orders: sg.orderList,
        }));

      const totalPackages = shopGroups.reduce((s, g) => s + g.packageCount, 0);
      const totalWeightKg = Math.round(shopGroups.reduce((s, g) => s + g.totalWeightKg, 0) * 100) / 100;
      const orderCount = shopGroups.reduce((s, g) => s + g.orderCount, 0);

      return {
        destinationLocalityKey: d.destinationLocalityKey,
        destinationLabel: d.destinationLabel,
        isUrgentDedicated: d.destinationLocalityKey.startsWith('URGENT::'),
        allowRoutePooling: !d.destinationLocalityKey.startsWith('URGENT::'),
        approximateCenter: { latitude: approxLat, longitude: approxLng },
        googleMapsDestinationAreaUrl: buildGoogleMapsPlaceUrl(approxLat, approxLng),
        orderCount,
        pickupShopCount: shopGroups.length,
        totalPackages,
        totalWeightKg,
        estimatedMaxDetourKm: Math.round(d.maxDetourKm * 100) / 100,
        maxLateralDeviationKm: Math.round(d.maxLateralDeviationKm * 100) / 100,
        estimatedRoadDetourKm: corridor.isEstimate ? null : Math.round(d.maxDetourKm * 100) / 100,
        routeIsEstimate: corridor.isEstimate,
        earliestDeadlineAt: d.earliestDeadlineMs ? new Date(d.earliestDeadlineMs).toISOString() : null,
        estimatedEarningsTotal: d.estimatedEarningsTotal,
        shopGroups,
      };
    });

    return { routeSummary: corridor, destinationGroups, explanations };
  }

  /**
   * Direct all-or-nothing atomic order selection & assignment for a partner's declared trip.
   */
  async acceptSelectedOrdersForTrip(
    tripId: string,
    orderIds: string[],
    travellerId: string,
    travellerName: string
  ): Promise<{ routePool: RoutePool; orders: Order[] }> {
    const partnerCheck = await verifyApprovedPartnerContext(travellerId);
    if (!partnerCheck.ok) {
      throw new Error(partnerCheck.error);
    }

    const uniqueOrderIds = Array.from(new Set(orderIds.map((id) => String(id).trim()).filter(Boolean)));
    if (uniqueOrderIds.length === 0 || uniqueOrderIds.length > 25) {
      throw new Error('Select between 1 and 25 valid orders to accept');
    }
    if (!mongoose.Types.ObjectId.isValid(tripId) || uniqueOrderIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      throw new Error('Invalid tripId or orderId supplied');
    }

    const rulesDoc: any = await BusinessRulesModel.findOne().lean();
    const matchRadiusKm = rulesDoc?.orderMatchRadiusKm || DEFAULT_BUSINESS_RULES.orderMatchRadiusKm;
    const partnerMaxRadiusKm = rulesDoc?.partnerMaxRadiusKm || DEFAULT_BUSINESS_RULES.partnerMaxRadiusKm;
    const maxActivePartnerOrders =
      typeof rulesDoc?.maxActiveOrdersPerPartner === 'number'
        ? rulesDoc.maxActiveOrdersPerPartner
        : DEFAULT_BUSINESS_RULES.maxActiveOrdersPerPartner;

    const { result } = await runWithTransaction(async (session) => {
      const opt = session ? { session } : {};

      if (maxActivePartnerOrders > 0) {
        const currentPartnerActive = await OrderModel.countDocuments(
          {
            travellerId,
            orderStatus: { $nin: ['DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED'] },
          },
          opt
        );
        if (currentPartnerActive + uniqueOrderIds.length > maxActivePartnerOrders) {
          throw new Error(
            `Partner active order limit reached (${maxActivePartnerOrders}). Complete active deliveries before accepting more.`
          );
        }
      }

      const trip: any = await TravellerTripModel.findById(tripId, null, opt).lean();
      if (!trip) {
        throw new Error('Trip not found');
      }
      if (trip.travellerId !== travellerId) {
        throw new Error('Forbidden: You do not own this trip');
      }
      if (!['PLANNED', 'ACTIVE'].includes(trip.status)) {
        throw new Error(`Trip is in status ${trip.status} and cannot accept assignments`);
      }

      const orders: any[] = await OrderModel.find(
        { _id: { $in: uniqueOrderIds } },
        null,
        opt
      ).lean();

      if (orders.length !== uniqueOrderIds.length) {
        throw new Error('One or more selected orders do not exist');
      }

      const conflictOrder = orders.find(
        (o) =>
          Boolean(o.travellerId) ||
          !['READY_FOR_PICKUP', 'ROUTE_MATCHING'].includes(o.orderStatus)
      );
      if (conflictOrder) {
        throw new Error(
          `Order #${conflictOrder.orderNumber} is already claimed or in status ${conflictOrder.orderStatus}`
        );
      }

      // Enforce Urgent dedicated isolation: never mix URGENT orders with pooled orders or busy trips
      const hasUrgent = orders.some(
        (o) => o.deliveryType === 'URGENT' || o.allowRoutePooling === false
      );
      if (hasUrgent) {
        if (uniqueOrderIds.length > 1) {
          throw new Error(
            'Urgent dedicated orders cannot be pooled or combined with other orders in one acceptance'
          );
        }
        const activePoolOnTrip = await RoutePoolModel.exists({
          travellerTripId: tripId,
          status: { $in: ['OPEN', 'ACCEPTED', 'IN_PROGRESS'] },
        });
        if ((trip.currentPackageCount || 0) > 0 || activePoolOnTrip) {
          throw new Error(
            'Urgent dedicated orders require an empty trip with zero existing pooled orders'
          );
        }
      } else {
        const existingUrgentOnTrip = await OrderModel.exists({
          travellerTripId: tripId,
          orderStatus: { $nin: ['DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED', 'FAILED'] },
          $or: [{ deliveryType: 'URGENT' }, { allowRoutePooling: false }],
        });
        if (existingUrgentOnTrip) {
          throw new Error(
            'Cannot add pooled orders to a trip currently carrying an Urgent dedicated delivery'
          );
        }
      }

      // Guard against duplicate active pools containing any selected order
      const existingActivePool: any = await RoutePoolModel.findOne(
        {
          status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
          orderIds: { $in: uniqueOrderIds },
        },
        null,
        opt
      ).lean();
      if (existingActivePool) {
        throw new Error('One or more orders already belong to an active route pool');
      }

      const shopIds = Array.from(new Set(orders.map((o) => String(o.shopId))));
      const shops: any[] = await ShopModel.find({ _id: { $in: shopIds } }, null, opt).lean();
      const shopById = new Map<string, any>(shops.map((s) => [s._id.toString(), s]));

      const corridor = await mapService.getRouteCorridor(
        { lat: trip.origin.latitude, lng: trip.origin.longitude },
        { lat: trip.destination.latitude, lng: trip.destination.longitude },
        trip.vehicleType
      );

      let batchPackages = 0;
      let batchWeightKg = 0;
      let batchEarnings = 0;
      let maxBatchDetourKm = 0;
      const stopMap = new Map<
        string,
        {
          shopId: string;
          shopName: string;
          shopAddress: string;
          location: any;
          orderIds: string[];
          packageCount: number;
          pickupProgress: number;
        }
      >();

      const remainingPkgs = Math.max(0, (trip.maxPackageCapacity || 0) - (trip.currentPackageCount || 0));
      const remainingWt = Math.max(0, (trip.maxWeightKg || 0) - (trip.currentWeightKg || 0));

      for (const ord of orders) {
        const shop = shopById.get(String(ord.shopId));
        const evalRes = evaluateOrderCorridorCompatibility({
          trip,
          corridor,
          locality: partnerCheck.locality,
          partnerMaxRadiusKm,
          matchRadiusKm,
          order: ord,
          shop,
          remainingPackagesOverride: remainingPkgs,
          remainingWeightOverride: remainingWt,
        });

        if (!evalRes.matched) {
          throw new Error(
            `Order #${ord.orderNumber} is not eligible: ${evalRes.reasons[evalRes.reasons.length - 1] || 'Incompatible route or missing weight'}`
          );
        }

        batchPackages += evalRes.packageCount;
        batchWeightKg = Math.round((batchWeightKg + evalRes.weightKg) * 100) / 100;
        batchEarnings += Number(ord.travellerEarnings || 0);
        maxBatchDetourKm = Math.max(maxBatchDetourKm, evalRes.incrementalDetourKm);

        const sid = shop._id.toString();
        if (!stopMap.has(sid)) {
          stopMap.set(sid, {
            shopId: sid,
            shopName: shop.businessName,
            shopAddress: shop.address || ord.shopLocation?.formattedAddress || '',
            location: shop.location || ord.shopLocation,
            orderIds: [ord._id.toString()],
            packageCount: evalRes.packageCount,
            pickupProgress: evalRes.pickupProgress,
          });
        } else {
          const st = stopMap.get(sid)!;
          st.orderIds.push(ord._id.toString());
          st.packageCount += evalRes.packageCount;
        }
      }

      if (batchPackages > remainingPkgs || batchWeightKg > remainingWt + 0.001) {
        throw new Error(
          `Selected orders (${batchPackages} pkgs, ${batchWeightKg} kg) exceed remaining trip capacity (${remainingPkgs} pkgs, ${remainingWt} kg)`
        );
      }

      // Atomically reserve trip capacity
      const lockedTrip = await TravellerTripModel.findOneAndUpdate(
        {
          _id: tripId,
          travellerId,
          status: { $in: ['PLANNED', 'ACTIVE'] },
          $expr: {
            $and: [
              { $lte: [{ $add: ['$currentPackageCount', batchPackages] }, '$maxPackageCapacity'] },
              { $lte: [{ $add: ['$currentWeightKg', batchWeightKg] }, '$maxWeightKg'] },
            ],
          },
        },
        {
          $inc: {
            currentPackageCount: batchPackages,
            currentWeightKg: batchWeightKg,
          },
        },
        { returnDocument: 'after', ...opt }
      );
      if (!lockedTrip) {
        throw new Error('Insufficient remaining trip capacity due to a concurrent update');
      }

      const pickupStops: PickupStop[] = Array.from(stopMap.values())
        .sort((a, b) => a.pickupProgress - b.pickupProgress)
        .map((st) => ({
          shopId: st.shopId,
          shopName: st.shopName,
          shopAddress: st.shopAddress,
          location: st.location,
          orderIds: st.orderIds,
          packageCount: st.packageCount,
          isPickedUp: false,
        }));

      const { key: destKey, label: destLabel } = buildDestinationLocalityKey(
        orders[0].deliveryLocation
      );
      const poolCode = `POOL-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 90)}`;
      const estimatedExtraTimeMinutes = pickupStops.length * 8 + 5;

      const createdPools = await RoutePoolModel.create(
        [
          {
            poolCode,
            travellerTripId: tripId,
            travellerId,
            travellerName,
            origin: trip.origin,
            destination: trip.destination,
            destinationLocalityKey: destKey,
            destinationLabel: destLabel,
            orderIds: uniqueOrderIds,
            pickupStops,
            packageCount: batchPackages,
            totalWeightKg: batchWeightKg,
            status: 'ACCEPTED',
            estimatedExtraTimeMinutes,
            estimatedRouteDistanceKm: corridor.distanceKm,
            estimatedDetourKm: Math.round(maxBatchDetourKm * 100) / 100,
            routeIsEstimate: corridor.isEstimate,
            estimatedEarnings: batchEarnings,
            acceptedAt: new Date(),
          },
        ],
        opt
      );
      const createdPool = createdPools[0];

      const claimRes = await OrderModel.updateMany(
        {
          _id: { $in: uniqueOrderIds },
          travellerId: { $in: [null, undefined, ''] },
          orderStatus: { $in: ['READY_FOR_PICKUP', 'ROUTE_MATCHING'] },
        },
        {
          $set: {
            travellerId,
            travellerName,
            routePoolId: createdPool._id.toString(),
            travellerTripId: tripId,
            orderStatus: 'TRAVELLER_ASSIGNED',
          },
          $push: {
            statusHistory: {
              status: 'TRAVELLER_ASSIGNED',
              timestamp: new Date(),
              updatedBy: travellerName,
              note: `Assigned via destination-wise pooling (${poolCode})`,
            },
          },
        },
        opt
      );

      if (claimRes.modifiedCount !== uniqueOrderIds.length) {
        if (!session) {
          await RoutePoolModel.deleteOne({ _id: createdPool._id });
          await TravellerTripModel.updateOne(
            { _id: tripId },
            { $inc: { currentPackageCount: -batchPackages, currentWeightKg: -batchWeightKg } }
          );
        }
        throw new Error('Conflict: One or more selected orders were just claimed by another partner');
      }

      // Cancel competing OPEN pools referencing claimed orders
      await RoutePoolModel.updateMany(
        {
          _id: { $ne: createdPool._id },
          status: 'OPEN',
          orderIds: { $in: uniqueOrderIds },
        },
        { $set: { status: 'CANCELLED' } },
        opt
      );

      const claimedOrdersRaw: any[] = await OrderModel.find(
        { _id: { $in: uniqueOrderIds } },
        null,
        opt
      );
      for (const ord of claimedOrdersRaw) {
        await assignPickupPinsToOrderPackages(
          {
            order: ord,
            partnerId: travellerId,
            partnerName: travellerName,
            routePoolId: createdPool._id.toString(),
            travellerTripId: tripId,
          },
          opt
        );
      }

      const claimedOrders = await OrderModel.find({ _id: { $in: uniqueOrderIds } }, null, opt).lean();
      return {
        routePool: createdPool.toObject() as RoutePool,
        orders: claimedOrders as unknown as Order[],
      };
    });

    return result;
  }

  async createRoutePoolForTrip(trip: TravellerTrip, orderIds: string[]): Promise<RoutePool> {
    const uniqueOrderIds = Array.from(new Set(orderIds));
    const orders: any[] = await OrderModel.find({
      _id: { $in: uniqueOrderIds },
      travellerId: { $in: [null, undefined, ''] },
      orderStatus: { $in: ['READY_FOR_PICKUP', 'ROUTE_MATCHING'] },
    }).lean();

    if (orders.length !== uniqueOrderIds.length || orders.length === 0) {
      throw new Error('One or more selected orders are no longer ready or available for route pooling');
    }
    const anyUrgent = orders.some(
      (o) => o.deliveryType === 'URGENT' || o.allowRoutePooling === false
    );
    if (anyUrgent && (orders.length > 1 || (trip.currentPackageCount || 0) > 0)) {
      throw new Error('Urgent dedicated orders cannot be pooled with other orders or busy trips');
    }

    const activeOverlap = await RoutePoolModel.findOne({
      status: { $in: ['ACCEPTED', 'IN_PROGRESS'] },
      orderIds: { $in: uniqueOrderIds },
    }).lean();
    if (activeOverlap) {
      throw new Error('One or more orders are already locked in an active route pool');
    }

    const shopIds = Array.from(new Set(orders.map((o) => String(o.shopId))));
    const shops: any[] = await ShopModel.find({ _id: { $in: shopIds } }).lean();
    const shopById = new Map<string, any>(shops.map((s) => [s._id.toString(), s]));

    const shopMap = new Map<
      string,
      { shopName: string; shopAddress: string; location: any; orderIds: string[]; packageCount: number }
    >();

    let totalWeightKg = 0;
    let totalEarnings = 0;
    let packageCount = 0;

    for (const ord of orders) {
      const shop = shopById.get(String(ord.shopId));
      if (!shop || !isStorePubliclyOrderable(shop)) {
        throw new Error(`Shop "${ord.shopName}" is not verified or active`);
      }
      if (ord.deliveryDeadlineAt && new Date(ord.deliveryDeadlineAt).getTime() <= Date.now()) {
        throw new Error(`Order #${ord.orderNumber} deadline has expired`);
      }

      const cap = analyzeOrderCapacity(ord);
      if (!cap.valid) {
        throw new Error(`Order #${ord.orderNumber} is missing valid package weight information`);
      }

      const sId = ord.shopId;
      packageCount += cap.packageCount;
      totalWeightKg += cap.weightKg;
      totalEarnings += ord.travellerEarnings || 0;

      if (!shopMap.has(sId)) {
        shopMap.set(sId, {
          shopName: ord.shopName,
          shopAddress: ord.shopLocation.formattedAddress,
          location: ord.shopLocation,
          orderIds: [ord._id.toString()],
          packageCount: cap.packageCount,
        });
      } else {
        const existing = shopMap.get(sId)!;
        existing.orderIds.push(ord._id.toString());
        existing.packageCount += cap.packageCount;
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

    const { key: destKey, label: destLabel } = buildDestinationLocalityKey(orders[0].deliveryLocation);
    const estimatedExtraTimeMinutes = pickupStops.length * 8 + 5;
    const poolCode = `POOL-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 90)}`;

    const pool = await RoutePoolModel.create({
      poolCode,
      travellerTripId: trip._id ? trip._id.toString() : '',
      travellerId: trip.travellerId,
      travellerName: trip.travellerName,
      origin: trip.origin,
      destination: trip.destination,
      destinationLocalityKey: destKey,
      destinationLabel: destLabel,
      orderIds: orders.map((o: any) => o._id.toString()),
      pickupStops,
      packageCount,
      totalWeightKg: Math.round(totalWeightKg * 100) / 100,
      status: 'OPEN',
      estimatedExtraTimeMinutes,
      routeIsEstimate: true,
      estimatedEarnings: totalEarnings,
    });

    return pool.toObject() as RoutePool;
  }

  /**
   * Atomically accepts an existing OPEN route pool, claims unassigned orders, updates trip capacity,
   * and cancels competing OPEN pools containing those claimed orders.
   */
  async acceptRoutePool(poolId: string, travellerId: string, travellerName: string): Promise<RoutePool> {
    const partnerCheck = await verifyApprovedPartnerContext(travellerId);
    if (!partnerCheck.ok) {
      throw new Error(partnerCheck.error);
    }

    const { result } = await runWithTransaction(async (session) => {
      const opt = session ? { session } : {};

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

      const poolOrders: any[] = await OrderModel.find({ _id: { $in: targetOrderIds } }, null, opt).lean();
      if (poolOrders.length !== targetOrderIds.length) {
        throw new Error('One or more pooled orders no longer exist');
      }
      const poolShopIds = Array.from(new Set(poolOrders.map((o) => String(o.shopId))));
      const poolShops: any[] = await ShopModel.find({ _id: { $in: poolShopIds } }, null, opt).lean();
      const verifiedShopSet = new Set(
        poolShops.filter((s) => isStorePubliclyOrderable(s)).map((s) => s._id.toString())
      );

      for (const po of poolOrders) {
        if (!verifiedShopSet.has(String(po.shopId))) {
          throw new Error(`Shop "${po.shopName}" is no longer verified or active`);
        }
        if (po.deliveryDeadlineAt && new Date(po.deliveryDeadlineAt).getTime() <= Date.now()) {
          throw new Error(`Order #${po.orderNumber} deadline has expired`);
        }
        if (!analyzeOrderCapacity(po).valid) {
          throw new Error(`Order #${po.orderNumber} has invalid or missing package weight`);
        }
      }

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

      const claimResult = await OrderModel.updateMany(
        {
          _id: { $in: targetOrderIds },
          travellerId: { $in: [null, undefined, ''] },
          orderStatus: { $in: ['READY_FOR_PICKUP', 'ROUTE_MATCHING'] },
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

      await RoutePoolModel.updateMany(
        {
          _id: { $ne: lockedPool._id },
          status: 'OPEN',
          orderIds: { $in: targetOrderIds },
        },
        { $set: { status: 'CANCELLED' } },
        opt
      );

      const claimedPoolOrders: any[] = await OrderModel.find(
        { _id: { $in: targetOrderIds } },
        null,
        opt
      );
      for (const ord of claimedPoolOrders) {
        await assignPickupPinsToOrderPackages(
          {
            order: ord,
            partnerId: travellerId,
            partnerName: travellerName,
            routePoolId: lockedPool._id.toString(),
            travellerTripId: lockedPool.travellerTripId || undefined,
          },
          opt
        );
      }

      return lockedPool.toObject() as RoutePool;
    });

    return result;
  }

  /**
   * Releases capacity cleanly on TravellerTrip and RoutePool when a pre-pickup assigned order is cancelled.
   * Never touches orders that have already been picked up.
   */
  async releaseCancelledOrderFromPool(order: any, dbSession?: any): Promise<void> {
    if (!order || order.isPickedUp) return;
    const orderId = order._id.toString();
    const opt = dbSession ? { session: dbSession } : {};

    const cap = analyzeOrderCapacity(order);
    const releasePkgs = cap.packageCount > 0 ? cap.packageCount : 1;
    const releaseWt = cap.weightKg > 0 ? cap.weightKg : 0;

    await invalidateOrderPickupPins(
      {
        orderId,
        actorId: order.travellerId || 'SYSTEM',
        actorRole: 'SYSTEM',
        reason: 'Pre-pickup cancellation released assignment and invalidated prior Pickup PIN',
      },
      opt
    );

    if (order.travellerTripId) {
      const trip: any = await TravellerTripModel.findById(order.travellerTripId, null, opt);
      if (trip) {
        trip.currentPackageCount = Math.max(0, (trip.currentPackageCount || 0) - releasePkgs);
        trip.currentWeightKg = Math.max(
          0,
          Math.round(((trip.currentWeightKg || 0) - releaseWt) * 100) / 100
        );
        await trip.save(opt);
      }
    }

    if (order.routePoolId) {
      const pool: any = await RoutePoolModel.findById(order.routePoolId, null, opt);
      if (pool && ['OPEN', 'ACCEPTED', 'IN_PROGRESS'].includes(pool.status)) {
        pool.orderIds = (pool.orderIds || []).filter((id: string) => id !== orderId);
        pool.pickupStops = (pool.pickupStops || [])
          .map((stop: any) => {
            const nextIds = (stop.orderIds || []).filter((id: string) => id !== orderId);
            return {
              ...(stop.toObject ? stop.toObject() : stop),
              orderIds: nextIds,
              packageCount: Math.max(0, (stop.packageCount || 0) - (stop.shopId === order.shopId ? releasePkgs : 0)),
            };
          })
          .filter((stop: any) => stop.orderIds.length > 0);
        pool.packageCount = Math.max(0, (pool.packageCount || 0) - releasePkgs);
        pool.totalWeightKg = Math.max(
          0,
          Math.round(((pool.totalWeightKg || 0) - releaseWt) * 100) / 100
        );
        pool.estimatedEarnings = Math.max(
          0,
          (pool.estimatedEarnings || 0) - (Number(order.travellerEarnings) || 0)
        );
        if (pool.orderIds.length === 0) {
          pool.status = 'CANCELLED';
        }
        await pool.save(opt);

        // Sync live tracking shop scope
        if (pool.travellerId) {
          const remainingShopIds = pool.pickupStops
            .filter((s: any) => !s.isPickedUp)
            .map((s: any) => s.shopId);
          await PartnerLiveLocationModel.updateOne(
            { partnerId: pool.travellerId, poolId: pool._id.toString() },
            {
              $set: {
                shopIds: remainingShopIds,
                ...(remainingShopIds.length === 0 ? { isSharingActive: false } : {}),
              },
            },
            opt
          );
        }
      }
    }
  }
}

export const routeMatchingService = new DeterministicRouteMatchingService();
