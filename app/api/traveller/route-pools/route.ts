import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { RoutePoolModel } from '@/models/RoutePool';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { routeMatchingService } from '@/services/RouteMatchingService';
import {
  toAdminOrderDTO,
  toAdminPackageDTO,
  toPartnerPackageDTO,
  toRoutePoolDTO,
  toTravellerOrderDTO,
} from '@/lib/dto';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const url = new URL(req.url);
    const status = url.searchParams.get('status');

    const query: any = {};
    if (session.activeRole === 'TRAVELLER') {
      query.$or = [{ travellerId: session.userId }, { status: 'OPEN', travellerId: session.userId }];
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    const pools: any[] = await RoutePoolModel.find(query).sort({ createdAt: -1 }).lean();

    const enriched = await Promise.all(
      pools.map(async (p: any) => {
        const [orders, pkgs]: [any[], any[]] = await Promise.all([
          OrderModel.find({ _id: { $in: p.orderIds } }).lean(),
          PackageModel.find({ orderId: { $in: p.orderIds } }).sort({ sequenceNumber: 1 }).lean(),
        ]);
        const pkgIds = pkgs.map((pk) => pk.packageId);
        const evs: any[] = pkgIds.length
          ? await CustodyEventModel.find({ packageId: { $in: pkgIds } }).sort({ timestamp: 1 }).lean()
          : [];
        const evMap = new Map<string, any[]>();
        for (const ev of evs) {
          const l = evMap.get(ev.packageId) || [];
          l.push(ev);
          evMap.set(ev.packageId, l);
        }

        const poolDto = toRoutePoolDTO(
          p,
          orders.map((o: any) =>
            session.activeRole === 'ADMIN' ? toAdminOrderDTO(o) : toTravellerOrderDTO(o)
          )
        );
        return {
          ...poolDto,
          packages: pkgs.map((pk) =>
            session.activeRole === 'ADMIN'
              ? toAdminPackageDTO(pk, evMap.get(pk.packageId) || [])
              : toPartnerPackageDTO(pk, evMap.get(pk.packageId) || [], {
                  currentPartnerId: session.userId,
                  includePickupPin: true,
                })
          ),
        };
      })
    );

    return NextResponse.json(
      { success: true, count: enriched.length, routePools: enriched },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Get route pools error:', err);
    return NextResponse.json({ error: 'Failed to retrieve route pools' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();

    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const body = await req.json();
    const { tripId, orderIds } = body;

    if (!tripId || !orderIds || !Array.isArray(orderIds) || !orderIds.length) {
      return NextResponse.json(
        { error: 'tripId and non-empty orderIds array are required' },
        { status: 400 }
      );
    }

    const trip: any = await TravellerTripModel.findById(tripId).lean();
    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    if (trip.travellerId !== session.userId && session.activeRole !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: You do not own this trip' }, { status: 403 });
    }

    const pool = await routeMatchingService.createRoutePoolForTrip(trip as any, orderIds);

    return NextResponse.json({
      success: true,
      routePool: toRoutePoolDTO(pool),
    });
  } catch (err: any) {
    console.error('Create route pool error:', err);
    return NextResponse.json({ error: err.message || 'Failed to create route pool' }, { status: 400 });
  }
}
