import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { RoutePoolModel } from '@/models/RoutePool';
import { OrderModel } from '@/models/Order';
import { buildDestinationLocalityKey } from '@/lib/routeCorridor';
import { toAdminOrderDTO, toRoutePoolDTO, toTravellerTripDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/monitoring
 * Real DB-derived operational view of active trips, destination demand groups,
 * accepted route pools, expired/conflicting assignments, and flagged resolutions.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();

    const now = new Date();
    const [activeTrips, readyOrders, routePools, flaggedOrders]: [any[], any[], any[], any[]] =
      await Promise.all([
        TravellerTripModel.find({ status: { $in: ['PLANNED', 'ACTIVE'] } })
          .sort({ travelDate: 1, createdAt: -1 })
          .limit(100)
          .lean(),
        OrderModel.find({
          orderStatus: { $in: ['READY_FOR_PICKUP', 'ROUTE_MATCHING'] },
          travellerId: { $in: [null, undefined, ''] },
        })
          .select('_id orderNumber deliveryLocation deliveryDeadlineAt items travellerEarnings')
          .lean(),
        RoutePoolModel.find().sort({ createdAt: -1 }).limit(100).lean(),
        OrderModel.find({
          $or: [
            { requiresAdminResolution: true },
            {
              orderStatus: { $in: ['READY_FOR_PICKUP', 'ROUTE_MATCHING', 'TRAVELLER_ASSIGNED'] },
              deliveryDeadlineAt: { $lte: now },
            },
          ],
        })
          .sort({ updatedAt: -1 })
          .limit(100)
          .lean(),
      ]);

    const destMap = new Map<string, { destinationLabel: string; count: number; totalWeightKg: number }>();
    for (const o of readyOrders) {
      const { key, label } = buildDestinationLocalityKey(o.deliveryLocation);
      const wt = (o.items || []).reduce(
        (s: number, it: any) => s + (Number(it.weightKg) || 0) * (Number(it.quantity) || 1),
        0
      );
      if (!destMap.has(key)) {
        destMap.set(key, { destinationLabel: label, count: 0, totalWeightKg: 0 });
      }
      const d = destMap.get(key)!;
      d.count++;
      d.totalWeightKg = Math.round((d.totalWeightKg + wt) * 100) / 100;
    }

    // Check any conflicting active pool order references
    const activePoolOrderCount = new Map<string, number>();
    for (const p of routePools) {
      if (['ACCEPTED', 'IN_PROGRESS'].includes(p.status)) {
        for (const oid of p.orderIds || []) {
          activePoolOrderCount.set(String(oid), (activePoolOrderCount.get(String(oid)) || 0) + 1);
        }
      }
    }
    const conflictingOrderIds = Array.from(activePoolOrderCount.entries())
      .filter(([, cnt]) => cnt > 1)
      .map(([oid]) => oid);

    return NextResponse.json({
      success: true,
      summary: {
        activeTripsCount: activeTrips.length,
        availableDestinationGroupsCount: destMap.size,
        unassignedReadyOrdersCount: readyOrders.length,
        acceptedPoolsCount: routePools.filter((p) => ['ACCEPTED', 'IN_PROGRESS'].includes(p.status)).length,
        totalPoolsCount: routePools.length,
        conflictingAssignmentsCount: conflictingOrderIds.length,
        flaggedResolutionsCount: flaggedOrders.length,
      },
      activeTrips: activeTrips.map((t) => toTravellerTripDTO(t, { includePhone: false })),
      availableDestinationGroups: Array.from(destMap.entries()).map(([key, v]) => ({
        destinationLocalityKey: key,
        ...v,
      })),
      routePools: routePools.map((p) => toRoutePoolDTO(p)),
      conflictingOrderIds,
      flaggedOrders: flaggedOrders.map((o) => toAdminOrderDTO(o)),
    });
  } catch (err: any) {
    console.error('Admin monitoring API error:', err);
    return NextResponse.json({ error: 'Failed to retrieve operational monitoring data' }, { status: 500 });
  }
}
