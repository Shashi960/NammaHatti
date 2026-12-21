import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import { OrderModel } from '@/models/Order';
import { PartnerLiveLocationModel } from '@/models/PartnerLiveLocation';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { haversineDistanceKm, mapService } from '@/services/MapService';
import { isValidCoordPair } from '@/lib/navigation';

export const dynamic = 'force-dynamic';

const STALE_LOCATION_SECONDS = 90;

/**
 * GET /api/business/partner-tracking?storeId=<id>
 * Returns active pickup-assigned delivery partner live telemetry strictly for
 * verified stores owned by the authenticated business owner while orders remain awaiting pickup.
 * Never exposes partner residential address or unrelated travel history.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const storeCheck = await authorizeBusinessStoreAccess(req, session, { requireExplicitStore: true });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;
    const shop = storeCheck.shop;
    if (!shop || shop.verificationStatus === 'SUSPENDED') {
      return NextResponse.json({ success: true, partners: [] }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const shopId = shop._id.toString();

    // Only orders actively assigned for pickup at THIS shop BEFORE pickup completion
    const pendingPickupOrders: any[] = await OrderModel.find({
      shopId,
      orderStatus: 'TRAVELLER_ASSIGNED',
      isPickedUp: { $ne: true },
      travellerId: { $nin: [null, undefined, ''] },
    })
      .select('_id orderNumber travellerId travellerName routePoolId items')
      .lean();

    if (pendingPickupOrders.length === 0) {
      return NextResponse.json({ success: true, partners: [] }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const partnerOrdersMap = new Map<string, any[]>();
    for (const ord of pendingPickupOrders) {
      const pid = String(ord.travellerId);
      const list = partnerOrdersMap.get(pid) || [];
      list.push(ord);
      partnerOrdersMap.set(pid, list);
    }

    const partnerIds = Array.from(partnerOrdersMap.keys());
    const [profiles, liveDocs]: [any[], any[]] = await Promise.all([
      PartnerProfileModel.find({
        partnerId: { $in: partnerIds },
        verificationStatus: 'VERIFIED',
      })
        .select('partnerId fullName verificationStatus vehicleType')
        .lean(),
      PartnerLiveLocationModel.find({
        partnerId: { $in: partnerIds },
        shopIds: shopId,
        isSharingActive: true,
      }).lean(),
    ]);

    const profileMap = new Map<string, any>(profiles.map((p) => [String(p.partnerId), p]));
    const liveMap = new Map<string, any>(liveDocs.map((l) => [String(l.partnerId), l]));

    const shopLat = shop.location?.latitude;
    const shopLng = shop.location?.longitude;
    const hasShopCoords = isValidCoordPair(shopLat, shopLng);
    const hasGoogleRouting = Boolean(process.env.GOOGLE_MAPS_API_KEY);
    const nowMs = Date.now();

    const partners = await Promise.all(
      partnerIds
        .filter((pid) => profileMap.has(pid))
        .map(async (pid) => {
          const prof = profileMap.get(pid)!;
          const ordersForPartner = partnerOrdersMap.get(pid) || [];
          const live = liveMap.get(pid);

          if (!live || !isValidCoordPair(live.latitude, live.longitude)) {
            return {
              partnerId: pid,
              partnerName: prof.fullName,
              verificationStatus: prof.verificationStatus,
              vehicleType: prof.vehicleType,
              locationAvailable: false,
              isStale: true,
              lastUpdatedAt: null,
              latitude: null,
              longitude: null,
              accuracyMeters: null,
              distanceKm: null,
              distanceIsEstimate: true,
              etaMinutes: null,
              ordersCount: ordersForPartner.length,
              orderNumbers: ordersForPartner.map((o) => o.orderNumber),
              pickupProgress: `0/${ordersForPartner.length} orders picked up`,
              statusAlert: 'LOCATION_UNAVAILABLE',
            };
          }

          const ageSeconds = Math.max(
            0,
            Math.round((nowMs - new Date(live.lastUpdatedAt).getTime()) / 1000)
          );
          const isStale = ageSeconds > STALE_LOCATION_SECONDS;

          let distanceKm: number | null = null;
          let distanceIsEstimate = true;
          let etaMinutes: number | null = null;

          if (hasShopCoords) {
            if (hasGoogleRouting) {
              const routeDist = await mapService.calculateDistance(
                { lat: live.latitude, lng: live.longitude },
                { lat: shopLat, lng: shopLng }
              );
              distanceKm = routeDist.distanceKm;
              distanceIsEstimate = routeDist.isFallback;
              etaMinutes = routeDist.isFallback ? null : routeDist.durationMinutes;
            } else {
              distanceKm = haversineDistanceKm(live.latitude, live.longitude, shopLat, shopLng);
              distanceIsEstimate = true;
              etaMinutes = null;
            }
          }

          const statusAlert =
            distanceKm !== null && distanceKm <= 0.15
              ? 'ARRIVED'
              : distanceKm !== null && distanceKm <= 1.0
              ? 'APPROACHING'
              : 'EN_ROUTE';

          return {
            partnerId: pid,
            partnerName: prof.fullName,
            verificationStatus: prof.verificationStatus,
            vehicleType: prof.vehicleType,
            locationAvailable: true,
            isStale,
            ageSeconds,
            lastUpdatedAt: live.lastUpdatedAt,
            latitude: live.latitude,
            longitude: live.longitude,
            accuracyMeters: live.accuracyMeters ?? null,
            distanceKm,
            distanceIsEstimate,
            etaMinutes,
            ordersCount: ordersForPartner.length,
            orderNumbers: ordersForPartner.map((o) => o.orderNumber),
            pickupProgress: `0/${ordersForPartner.length} orders awaiting pickup`,
            statusAlert,
          };
        })
    );

    return NextResponse.json({ success: true, partners }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: any) {
    console.error('Business partner tracking error:', err);
    return NextResponse.json({ error: 'Failed to retrieve live partner tracking' }, { status: 500 });
  }
}
