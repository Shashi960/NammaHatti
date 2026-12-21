import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { TravellerTripModel } from '@/models/TravellerTrip';
import { RoutePoolModel } from '@/models/RoutePool';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { OrderModel } from '@/models/Order';
import { UserModel } from '@/models/User';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeOperationalDeliveryPartner } from '@/lib/partnerAuth';
import { getPartnerApplicationChecklist } from '@/lib/partnerVerification';
import {
  toPartnerLocalityDTO,
  toPartnerProfileDTO,
  toRoutePoolDTO,
  toTravellerOrderDTO,
  toTravellerTripDTO,
} from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['TRAVELLER']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    await connectDB();
    const [dbUser, profile, kyc, locality, partnerAuth]: [any, any, any, any, any] = await Promise.all([
      UserModel.findById(session.userId).select('name email phone status').lean(),
      PartnerProfileModel.findOne({ partnerId: session.userId }).lean(),
      KYCVerificationModel.findOne({ partnerId: session.userId }).lean(),
      PartnerLocalityModel.findOne({ partnerId: session.userId }).lean(),
      authorizeOperationalDeliveryPartner(session),
    ]);

    const operationalAuthorized = Boolean(partnerAuth?.authorized);
    const completedOrdersCount = await OrderModel.countDocuments({
      travellerId: session.userId,
      orderStatus: { $in: ['DELIVERED', 'COMPLETED'] },
    });
    const completedPools: any[] = await RoutePoolModel.find({
      travellerId: session.userId,
      status: 'COMPLETED',
    })
      .select('estimatedEarnings')
      .lean();
    const historicalEarnings = completedPools.reduce(
      (sum, p) => sum + (Number(p.estimatedEarnings) || 0),
      0
    );

    const profileView =
      profile || {
        partnerId: session.userId,
        verificationStatus: kyc?.status === 'REJECTED' || kyc?.status === 'SUSPENDED' ? kyc.status : 'DRAFT',
        fullName: dbUser?.name || session.name,
        email: dbUser?.email || session.email,
        phone: dbUser?.phone || session.phone || '',
      };

    const checklist = getPartnerApplicationChecklist(profileView, locality);

    // Unverified / rejected / suspended partners NEVER receive operational route pools, live orders, or customer addresses
    let tripsDto: any[] = [];
    let poolsDto: any[] = [];
    if (operationalAuthorized) {
      const [trips, pools]: [any[], any[]] = await Promise.all([
        TravellerTripModel.find({ travellerId: session.userId })
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
        RoutePoolModel.find({ travellerId: session.userId })
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
      ]);

      const allOrderIds = Array.from(
        new Set(pools.flatMap((p: any) => (Array.isArray(p.orderIds) ? p.orderIds : [])))
      );
      const poolOrders: any[] = allOrderIds.length
        ? await OrderModel.find({ _id: { $in: allOrderIds } }).lean()
        : [];
      const orderMap = new Map(poolOrders.map((o) => [o._id.toString(), toTravellerOrderDTO(o)]));

      tripsDto = trips.map((t: any) => toTravellerTripDTO(t, { includePhone: true }));
      poolsDto = pools.map((p: any) =>
        toRoutePoolDTO(
          p,
          (p.orderIds || []).map((id: string) => orderMap.get(id)).filter(Boolean)
        )
      );
    }

    return NextResponse.json({
      success: true,
      operationalAuthorized,
      authorizationError: operationalAuthorized ? undefined : partnerAuth?.error,
      profile: profile ? toPartnerProfileDTO(profile) : toPartnerProfileDTO(profileView),
      checklist,
      kyc: {
        status: profile?.verificationStatus || kyc?.status || 'DRAFT',
        identityChecked: Boolean(profile?.identityChecked),
        contactVerified: Boolean(profile?.contactVerified),
        age18PlusConfirmed: Boolean(profile?.age18PlusConfirmed),
        rejectionReason: profile?.decisionReason || kyc?.rejectionReason || '',
        verifiedAt: profile?.lastReviewedAt || kyc?.verifiedAt || null,
      },
      locality: locality ? toPartnerLocalityDTO(locality) : null,
      historicalSummary: {
        completedDeliveriesCount: completedOrdersCount,
        historicalEarnings,
      },
      trips: tripsDto,
      routePools: poolsDto,
    });
  } catch (err: any) {
    console.error('Partner dashboard API error:', err);
    return NextResponse.json({ error: 'Failed to load partner dashboard' }, { status: 500 });
  }
}
