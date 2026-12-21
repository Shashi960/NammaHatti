import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { routeMatchingService } from '@/services/RouteMatchingService';
import { toAdminOrderDTO, toTravellerOrderSummaryDTO, toTravellerTripDTO } from '@/lib/dto';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    await connectDB();

    const partnerAuth = await authorizeOperationalDeliveryPartner(session, { allowAdminBypass: true });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const trip: any = await TravellerTripModel.findById(id).lean();
    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    if (trip.travellerId !== session.userId && session.activeRole !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: You do not own this trip' }, { status: 403 });
    }

    const [{ compatibleOrders, explanations, routeSummary }, grouped] = await Promise.all([
      routeMatchingService.findCompatibleOrdersForTrip(trip as any, trip.travellerId),
      routeMatchingService.findDestinationGroupedOpportunities(trip as any, trip.travellerId),
    ]);

    return NextResponse.json({
      success: true,
      trip: toTravellerTripDTO(trip, { includePhone: session.activeRole === 'TRAVELLER' }),
      routeSummary: grouped.routeSummary || routeSummary,
      destinationGroups: grouped.destinationGroups,
      compatibleOrders: compatibleOrders.map((o: any) =>
        session.activeRole === 'ADMIN' ? toAdminOrderDTO(o) : toTravellerOrderSummaryDTO(o)
      ),
      explanations,
      count: compatibleOrders.length,
    });
  } catch (err: any) {
    console.error('Find route matches error:', err);
    return NextResponse.json({ error: 'Failed to find route matches' }, { status: 500 });
  }
}
