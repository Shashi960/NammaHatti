import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { OrderModel } from '@/models/Order';
import { PickupReservationModel } from '@/models/PickupReservation';
import { ProductModel } from '@/models/Product';
import { ProblemReportModel } from '@/models/ProblemReport';
import { MasterProductModel } from '@/models/MasterProduct';
import { ShopModel } from '@/models/Shop';
import { PartnerProfileModel } from '@/models/PartnerProfile';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    await connectDB();

    const [
      totalOrders,
      deliveredOrders,
      cancelledOrders,
      totalReservations,
      expiredReservations,
      unavailableProducts,
      totalShopProducts,
      openComplaints,
      verifiedMasters,
      pendingMasters,
      verifiedShops,
      verifiedPartners,
      repeatCustomerAgg,
      financeAgg,
    ] = await Promise.all([
      OrderModel.countDocuments({}),
      OrderModel.countDocuments({ orderStatus: { $in: ['DELIVERED', 'COMPLETED'] } }),
      OrderModel.countDocuments({ orderStatus: 'CANCELLED' }),
      PickupReservationModel.countDocuments({}),
      PickupReservationModel.countDocuments({ status: 'EXPIRED' }),
      ProductModel.countDocuments({ isArchived: { $ne: true }, isDraft: { $ne: true }, availability: { $in: ['OUT_OF_STOCK', 'UNAVAILABLE'] } }),
      ProductModel.countDocuments({ isArchived: { $ne: true }, isDraft: { $ne: true } }),
      ProblemReportModel.countDocuments({ status: { $in: ['OPEN', 'IN_REVIEW'] } }),
      MasterProductModel.countDocuments({ verificationStatus: 'VERIFIED' }),
      MasterProductModel.countDocuments({ verificationStatus: 'PENDING_REVIEW' }),
      ShopModel.countDocuments({ verificationStatus: 'VERIFIED' }),
      PartnerProfileModel.countDocuments({ verificationStatus: 'VERIFIED' }),
      OrderModel.aggregate([
        { $group: { _id: '$customerId', count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $count: 'repeatCustomers' },
      ]),
      OrderModel.aggregate([
        { $match: { orderStatus: { $in: ['DELIVERED', 'COMPLETED'] } } },
        {
          $group: {
            _id: null,
            partnerEarningsPaise: { $sum: { $ifNull: ['$partnerCompensationPaise', 0] } },
            subsidyPaise: { $sum: { $ifNull: ['$deliverySubsidyPaise', 0] } },
            platformFeePaise: { $sum: { $ifNull: ['$platformFeePaise', 0] } },
          },
        },
      ]),
    ]);

    const fin = financeAgg[0] || { partnerEarningsPaise: 0, subsidyPaise: 0, platformFeePaise: 0 };
    const repeatCustomers = repeatCustomerAgg[0]?.repeatCustomers || 0;

    return NextResponse.json({
      orders: {
        total: totalOrders,
        delivered: deliveredOrders,
        cancelled: cancelledOrders,
      },
      reservations: {
        total: totalReservations,
        expired: expiredReservations,
        expiryRatePercent: totalReservations > 0 ? Math.round((expiredReservations / totalReservations) * 10000) / 100 : 0,
      },
      catalog: {
        verifiedMasters,
        pendingMasters,
        totalShopProducts,
        unavailableProducts,
        unavailabilityRatePercent: totalShopProducts > 0 ? Math.round((unavailableProducts / totalShopProducts) * 10000) / 100 : 0,
      },
      participants: {
        verifiedShops,
        verifiedPartners,
        repeatCustomers,
      },
      economicsPaise: {
        partnerEarningsPaise: fin.partnerEarningsPaise,
        deliverySubsidyPaise: fin.subsidyPaise,
        platformFeePaise: fin.platformFeePaise,
      },
      openComplaints,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to compute pilot metrics' }, { status: 500 });
  }
}
