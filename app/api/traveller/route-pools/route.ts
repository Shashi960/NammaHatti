import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { RoutePoolModel } from '@/models/RoutePool';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { OrderModel } from '@/models/Order';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { routeMatchingService } from '@/services/RouteMatchingService';
import { kycService } from '@/services/KYCService';
import { toAdminOrderDTO, toTravellerOrderDTO } from '@/lib/dto';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const url = new URL(req.url);
    const status = url.searchParams.get('status');

    const query: any = {};
    if (session.role === 'TRAVELLER') {
      const kyc = await kycService.getVerificationStatus(session.userId);
      if (kyc.isVerified) {
        query.$or = [{ travellerId: session.userId }, { status: 'OPEN', travellerId: session.userId }];
      } else {
        query.travellerId = session.userId;
      }
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    const pools: any[] = await RoutePoolModel.find(query).sort({ createdAt: -1 }).lean();

    const enriched = await Promise.all(
      pools.map(async (p: any) => {
        const orders: any[] = await OrderModel.find({ _id: { $in: p.orderIds } }).lean();
        return {
          ...p,
          _id: p._id.toString(),
          orders: orders.map((o: any) =>
            session.role === 'ADMIN' ? toAdminOrderDTO(o) : toTravellerOrderDTO(o)
          ),
        };
      })
    );

    return NextResponse.json({ success: true, count: enriched.length, routePools: enriched });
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

    const kyc = await kycService.getVerificationStatus(session.userId);
    if (!kyc.isVerified && session.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'KYC verification is required before accepting customer orders or forming route pools.' },
        { status: 403 }
      );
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

    if (trip.travellerId !== session.userId && session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: You do not own this trip' }, { status: 403 });
    }

    const pool = await routeMatchingService.createRoutePoolForTrip(trip as any, orderIds);

    return NextResponse.json({
      success: true,
      routePool: {
        ...pool,
        _id: pool._id.toString(),
      },
    });
  } catch (err: any) {
    console.error('Create route pool error:', err);
    return NextResponse.json({ error: err.message || 'Failed to create route pool' }, { status: 400 });
  }
}
