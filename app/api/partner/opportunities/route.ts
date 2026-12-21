import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { routeMatchingService } from '@/services/RouteMatchingService';
import { toTravellerTripDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

/**
 * GET /api/partner/opportunities?tripId=...
 * Returns destination-wise and shop-wise delivery opportunities along the trip corridor,
 * with pre-assignment customer street addresses, phone numbers, and exact house coordinates masked.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const partnerAuth = await authorizeOperationalDeliveryPartner(session, {
      allowAdminBypass: true,
    });
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const url = new URL(req.url);
    const tripId = (url.searchParams.get('tripId') || '').trim();
    if (!tripId || !mongoose.Types.ObjectId.isValid(tripId)) {
      return NextResponse.json({ error: 'Valid tripId query parameter is required' }, { status: 400 });
    }

    const trip: any = await TravellerTripModel.findById(tripId).lean();
    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    if (trip.travellerId !== session.userId && session.activeRole !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: You do not own this trip' }, { status: 403 });
    }

    const { routeSummary, destinationGroups, explanations } =
      await routeMatchingService.findDestinationGroupedOpportunities(trip, trip.travellerId);

    const totalEligibleOrders = destinationGroups.reduce((sum, g) => sum + g.orderCount, 0);

    return NextResponse.json(
      {
        success: true,
        trip: toTravellerTripDTO(trip, { includePhone: session.activeRole === 'TRAVELLER' }),
        routeSummary,
        destinationGroups,
        totalEligibleOrders,
        explanations,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Partner opportunities API error:', err);
    return NextResponse.json(
      { error: 'Failed to load grouped delivery opportunities' },
      { status: 500 }
    );
  }
}
