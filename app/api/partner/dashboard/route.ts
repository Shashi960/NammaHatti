import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { RoutePoolModel } from '@/models/RoutePool';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { OrderModel } from '@/models/Order';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toRoutePoolDTO, toTravellerOrderDTO, toTravellerTripDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const [trips, pools, kyc, locality] = await Promise.all([
      TravellerTripModel.find({ travellerId: session.userId }).sort({ createdAt: -1 }).limit(50).lean(),
      RoutePoolModel.find({ travellerId: session.userId }).sort({ createdAt: -1 }).limit(50).lean(),
      KYCVerificationModel.findOne({ partnerId: session.userId }).lean(),
      PartnerLocalityModel.findOne({ partnerId: session.userId }).lean(),
    ]);

    const allOrderIds = Array.from(
      new Set(pools.flatMap((p: any) => (Array.isArray(p.orderIds) ? p.orderIds : [])))
    );
    const poolOrders: any[] = allOrderIds.length
      ? await OrderModel.find({ _id: { $in: allOrderIds } }).lean()
      : [];
    const orderMap = new Map(poolOrders.map((o) => [o._id.toString(), toTravellerOrderDTO(o)]));

    return NextResponse.json({
      success: true,
      kyc: kyc
        ? {
            status: (kyc as any).status,
            providerName: (kyc as any).providerName,
            verifiedAt: (kyc as any).verifiedAt,
            rejectionReason: (kyc as any).rejectionReason,
          }
        : { status: 'PENDING', isMissing: true },
      locality: locality
        ? {
            localityName: (locality as any).localityName,
            city: (locality as any).city,
            district: (locality as any).district,
            state: (locality as any).state,
            postalCode: (locality as any).postalCode,
            radiusKm: (locality as any).radiusKm,
            verificationStatus: (locality as any).verificationStatus,
            pendingChange: (locality as any).pendingChange || null,
          }
        : null,
      trips: trips.map((t: any) => toTravellerTripDTO(t, { includePhone: true })),
      routePools: pools.map((p: any) =>
        toRoutePoolDTO(
          p,
          (p.orderIds || []).map((id: string) => orderMap.get(id)).filter(Boolean)
        )
      ),
    });
  } catch (err: any) {
    console.error('Partner dashboard API error:', err);
    return NextResponse.json({ error: 'Failed to load partner dashboard' }, { status: 500 });
  }
}
