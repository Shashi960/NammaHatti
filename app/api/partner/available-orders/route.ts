import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';
import { ensureReservationExpiryWorkerStarted } from '@/lib/reservationExpiryWorker';

export const dynamic = 'force-dynamic';

/**
 * GET /api/partner/available-orders
 * On-demand delivery partner marketplace (no TravellerTrip required).
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    ensureReservationExpiryWorkerStarted();

    const partnerAuth = await authorizeOperationalDeliveryPartner(session);
    if (!partnerAuth.authorized && partnerAuth.errorResponse) {
      return partnerAuth.errorResponse;
    }

    const url = new URL(req.url);
    const latRaw = url.searchParams.get('lat');
    const lngRaw = url.searchParams.get('lng');
    const partnerLat = latRaw !== null && latRaw !== '' ? Number(latRaw) : null;
    const partnerLng = lngRaw !== null && lngRaw !== '' ? Number(lngRaw) : null;
    const groupBy = url.searchParams.get('groupBy') || 'all';
    const destinationFilter = url.searchParams.get('destination') || undefined;
    const shopFilter = url.searchParams.get('shopId') || undefined;

    const data = await onDemandDeliveryService.getMarketplaceForPartner({
      partnerId: session.userId,
      partnerLat: Number.isFinite(partnerLat) ? partnerLat : null,
      partnerLng: Number.isFinite(partnerLng) ? partnerLng : null,
      groupBy,
      destinationFilter,
      shopFilter,
    });

    return NextResponse.json(
      { success: true, ...data },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Available orders API error:', err);
    return NextResponse.json(
      { error: 'Failed to load available delivery orders' },
      { status: 500 }
    );
  }
}
