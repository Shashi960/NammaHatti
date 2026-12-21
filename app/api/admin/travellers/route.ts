import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { UserModel } from '@/models/User';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { toSafeUserDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();

    const travellers: any[] = await UserModel.find({
      $or: [{ role: 'TRAVELLER' }, { roles: 'TRAVELLER' }],
    })
      .select('-passwordHash')
      .sort({ createdAt: -1 })
      .lean();

    const ids = travellers.map((t) => t._id.toString());
    const [kycs, localities]: [any[], any[]] = await Promise.all([
      KYCVerificationModel.find({ partnerId: { $in: ids } }).lean(),
      PartnerLocalityModel.find({ partnerId: { $in: ids } }).lean(),
    ]);

    const kycMap = new Map<string, any>(kycs.map((k) => [k.partnerId, k]));
    const locMap = new Map<string, any>(localities.map((l) => [l.partnerId, l]));

    const result = travellers.map((t) => {
      const id = t._id.toString();
      return {
        user: toSafeUserDTO(t),
        kyc: kycMap.get(id) || { status: 'PENDING', isMissing: true },
        locality: locMap.get(id) || null,
      };
    });

    return NextResponse.json({ success: true, count: result.length, travellers: result });
  } catch (err: any) {
    console.error('Get admin travellers error:', err);
    return NextResponse.json({ error: 'Failed to retrieve travellers' }, { status: 500 });
  }
}
