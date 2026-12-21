import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { OrderModel } from '@/models/Order';
import { RoutePoolModel } from '@/models/RoutePool';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toPartnerLocalityDTO, toPartnerProfileDTO, toSafeUserDTO } from '@/lib/dto';
import { computePartnerRiskIndicators } from '@/lib/partnerRiskIndicators';
import { getAdminPartnerApprovalReadiness } from '@/lib/partnerVerification';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();

    const url = new URL(req.url);
    const statusFilter = url.searchParams.get('status') || '';
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const localityPendingOnly = url.searchParams.get('localityPending') === 'true';

    const travellers: any[] = await UserModel.find({
      $or: [{ role: 'TRAVELLER' }, { roles: 'TRAVELLER' }],
    })
      .select('-passwordHash')
      .sort({ createdAt: -1 })
      .lean();

    const ids = travellers.map((t) => t._id.toString());
    const [profiles, kycs, localities, flaggedOrders, flaggedPools]: [
      any[],
      any[],
      any[],
      any[],
      any[],
    ] = await Promise.all([
      PartnerProfileModel.find({ partnerId: { $in: ids } }).lean(),
      KYCVerificationModel.find({ partnerId: { $in: ids } }).lean(),
      PartnerLocalityModel.find({ partnerId: { $in: ids } }).lean(),
      OrderModel.aggregate([
        { $match: { travellerId: { $in: ids }, requiresAdminResolution: true } },
        { $group: { _id: '$travellerId', count: { $sum: 1 } } },
      ]),
      RoutePoolModel.aggregate([
        { $match: { travellerId: { $in: ids }, requiresAdminResolution: true } },
        { $group: { _id: '$travellerId', count: { $sum: 1 } } },
      ]),
    ]);

    const profileMap = new Map<string, any>(profiles.map((p) => [p.partnerId, p]));
    const kycMap = new Map<string, any>(kycs.map((k) => [k.partnerId, k]));
    const locMap = new Map<string, any>(localities.map((l) => [l.partnerId, l]));
    const flaggedOrderMap = new Map<string, number>(
      flaggedOrders.map((r) => [String(r._id), Number(r.count || 0)])
    );
    const flaggedPoolMap = new Map<string, number>(
      flaggedPools.map((r) => [String(r._id), Number(r.count || 0)])
    );

    const enriched = await Promise.all(
      travellers.map(async (t) => {
        const id = t._id.toString();
        const rawProfile = profileMap.get(id) || null;
        const rawKyc = kycMap.get(id) || null;
        const rawLoc = locMap.get(id) || null;

        const profileDto = rawProfile
          ? toPartnerProfileDTO(rawProfile)
          : toPartnerProfileDTO({
              partnerId: id,
              verificationStatus:
                rawKyc?.status === 'REJECTED' || rawKyc?.status === 'SUSPENDED'
                  ? rawKyc.status
                  : 'DRAFT',
              fullName: t.name,
              email: t.email,
              phone: t.phone || '',
            });
        const localityDto = rawLoc ? toPartnerLocalityDTO(rawLoc) : null;
        const riskIndicators = await computePartnerRiskIndicators(profileDto, localityDto);
        const approvalReadiness = getAdminPartnerApprovalReadiness(profileDto, localityDto);

        return {
          user: toSafeUserDTO(t),
          profile: profileDto,
          kyc: rawKyc
            ? {
                status: rawProfile?.verificationStatus || rawKyc.status,
                providerName: rawKyc.providerName,
                verifiedAt: rawKyc.verifiedAt,
                rejectionReason: rawProfile?.decisionReason || rawKyc.rejectionReason,
              }
            : { status: profileDto?.verificationStatus || 'DRAFT', isMissing: true },
          locality: localityDto,
          riskIndicators,
          approvalReadiness,
          flaggedOrdersCount: flaggedOrderMap.get(id) || 0,
          flaggedPoolsCount: flaggedPoolMap.get(id) || 0,
        };
      })
    );

    const filtered = enriched.filter((item) => {
      const st = item.profile?.verificationStatus || 'DRAFT';
      if (statusFilter && statusFilter !== 'ALL' && st !== statusFilter) {
        return false;
      }
      if (
        localityPendingOnly &&
        item.locality?.pendingChange?.status !== 'PENDING_VERIFICATION'
      ) {
        return false;
      }
      if (q) {
        const hay = `${item.user?.name || ''} ${item.user?.email || ''} ${item.user?.phone || ''} ${
          item.profile?.fullName || ''
        } ${item.locality?.localityName || ''} ${item.locality?.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return NextResponse.json({
      success: true,
      count: filtered.length,
      travellers: filtered,
    });
  } catch (err: any) {
    console.error('Get admin travellers error:', err);
    return NextResponse.json({ error: 'Failed to retrieve travellers' }, { status: 500 });
  }
}
