import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { OrderModel } from '@/models/Order';
import { ShopModel } from '@/models/Shop';
import { UserModel } from '@/models/User';
import { RoutePoolModel } from '@/models/RoutePool';
import { KYCVerificationModel } from '@/models/KYCVerification';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { PartnerLocalityModel } from '@/models/PartnerLocality';
import { ProblemReportModel } from '@/models/ProblemReport';
import { requireAuthenticatedRequest } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();

    const [
      totalOrders,
      completedOrders,
      flaggedOrders,
      totalCustomers,
      totalShopOwners,
      totalShops,
      draftShops,
      verifiedShops,
      pendingShops,
      underReviewShops,
      additionalInfoShops,
      rejectedShops,
      suspendedShops,
      pendingShopChanges,
      totalTravellers,
      draftPartners,
      pendingPartners,
      underReviewPartners,
      additionalInfoPartners,
      verifiedPartners,
      rejectedPartners,
      suspendedPartners,
      pendingLocalityChanges,
      flaggedPools,
      activePools,
      pendingReports,
    ] = await Promise.all([
      OrderModel.countDocuments(),
      OrderModel.countDocuments({ orderStatus: 'COMPLETED' }),
      OrderModel.countDocuments({ requiresAdminResolution: true }),
      UserModel.countDocuments({ $or: [{ roles: 'CUSTOMER' }, { role: 'CUSTOMER' }] }),
      UserModel.countDocuments({ $or: [{ roles: 'SHOP' }, { role: 'SHOP' }] }),
      ShopModel.countDocuments(),
      ShopModel.countDocuments({ verificationStatus: 'DRAFT' }),
      ShopModel.countDocuments({ verificationStatus: 'VERIFIED' }),
      ShopModel.countDocuments({ verificationStatus: { $in: ['PENDING', 'PENDING_VERIFICATION'] } }),
      ShopModel.countDocuments({ verificationStatus: 'UNDER_REVIEW' }),
      ShopModel.countDocuments({ verificationStatus: 'ADDITIONAL_INFORMATION_REQUIRED' }),
      ShopModel.countDocuments({ verificationStatus: 'REJECTED' }),
      ShopModel.countDocuments({ verificationStatus: 'SUSPENDED' }),
      ShopModel.countDocuments({ 'pendingChanges.status': 'PENDING_REVIEW' }),
      UserModel.countDocuments({ $or: [{ roles: 'TRAVELLER' }, { role: 'TRAVELLER' }] }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'DRAFT' }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'PENDING_VERIFICATION' }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'UNDER_REVIEW' }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'ADDITIONAL_INFORMATION_REQUIRED' }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'VERIFIED' }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'REJECTED' }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'SUSPENDED' }),
      PartnerLocalityModel.countDocuments({ 'pendingChange.status': 'PENDING_VERIFICATION' }),
      RoutePoolModel.countDocuments({ requiresAdminResolution: true }),
      RoutePoolModel.countDocuments({ status: { $in: ['OPEN', 'ACCEPTED', 'IN_PROGRESS'] } }),
      ProblemReportModel.countDocuments({ status: { $in: ['PENDING', 'INVESTIGATING'] } }),
    ]);

    const financialAggregate = await OrderModel.aggregate([
      {
        $group: {
          _id: null,
          totalGMV: { $sum: '$total' },
          totalPlatformRevenue: { $sum: '$platformFee' },
          totalTravellerPayouts: { $sum: '$travellerEarnings' },
        },
      },
    ]);

    const financials = financialAggregate[0] || {
      totalGMV: 0,
      totalPlatformRevenue: 0,
      totalTravellerPayouts: 0,
    };

    const completionRate =
      totalOrders > 0 ? Math.round((completedOrders / totalOrders) * 100) : 100;

    const ordersByStatus = await OrderModel.aggregate([
      { $group: { _id: '$orderStatus', count: { $sum: 1 } } },
    ]);

    return NextResponse.json({
      success: true,
      stats: {
        totalOrders,
        completedOrders,
        flaggedOrders,
        completionRate,
        totalCustomers,
        totalShopOwners,
        totalShops,
        draftShops,
        verifiedShops,
        pendingShops,
        underReviewShops,
        additionalInfoShops,
        rejectedShops,
        suspendedShops,
        pendingShopChanges,
        totalTravellers,
        totalPartnerApplicants: totalTravellers,
        draftPartners,
        pendingPartners,
        underReviewPartners,
        additionalInfoPartners,
        verifiedPartners,
        rejectedPartners,
        suspendedPartners,
        verifiedTravellers: verifiedPartners,
        pendingKYCs: pendingPartners + underReviewPartners + additionalInfoPartners,
        rejectedTravellers: rejectedPartners,
        suspendedTravellers: suspendedPartners,
        pendingLocalityChanges,
        flaggedPools,
        activePools,
        pendingReports,
        ...financials,
        ordersByStatus: ordersByStatus.map((s) => ({ status: s._id, count: s.count })),
      },
    });
  } catch (err: any) {
    console.error('Admin stats error:', err);
    return NextResponse.json({ error: 'Failed to retrieve admin stats' }, { status: 500 });
  }
}
