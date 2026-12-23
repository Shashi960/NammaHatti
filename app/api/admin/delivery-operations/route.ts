import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { onDemandDeliveryService } from '@/services/OnDemandDeliveryService';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { PickupReservationModel } from '@/models/PickupReservation';
import { PartnerProfileModel } from '@/models/PartnerProfile';
import { verifyCsrfOrigin } from '@/lib/security';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';

export const dynamic = 'force-dynamic';

const updateOpsSettingsSchema = z.object({
  pickupReservationDurationSeconds: z.number().int().min(120).max(7200).optional(),
  maxSimultaneousReservations: z.number().int().min(1).max(10).optional(),
  pickupReminderThresholdsSeconds: z.array(z.number().int().min(10).max(3600)).max(5).optional(),
  reservationCooldownMinutes: z.number().int().min(0).max(1440).optional(),
  reservationAbuseExpiryThreshold: z.number().int().min(1).max(50).optional(),
  onDemandServiceAreaMode: z.enum(['CONFIGURED_SERVICE_AREA', 'STRICT_PARTNER_RADIUS']).optional(),
  standardDeliveryEnabled: z.boolean().optional(),
  expressDeliveryEnabled: z.boolean().optional(),
  urgentDeliveryEnabled: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    await connectDB();
    const now = onDemandDeliveryService.getNow();
    await onDemandDeliveryService.reconcileExpiredReservations({ now });

    const [
      rulesDoc,
      availableCount,
      activeReservations,
      expiredReservations,
      releasedReservations,
      collectedPackagesCount,
      activeDeliveriesCount,
      completedDeliveriesCount,
      adminResolutionCount,
      partnerStats,
    ]: [any, number, any[], any[], any[], number, number, number, number, any[]] = await Promise.all([
      BusinessRulesModel.findOne({}).lean(),
      OrderModel.countDocuments({
        orderStatus: 'READY_FOR_PICKUP',
        $or: [{ travellerId: null }, { travellerId: { $exists: false } }],
      }),
      PickupReservationModel.find({ status: { $in: ['ACTIVE', 'PARTIALLY_PICKED_UP'] } })
        .sort({ expiresAt: 1 })
        .limit(50)
        .lean(),
      PickupReservationModel.find({ status: 'EXPIRED' })
        .sort({ releasedAt: -1 })
        .limit(30)
        .lean(),
      PickupReservationModel.find({ status: 'RELEASED' })
        .sort({ releasedAt: -1 })
        .limit(30)
        .lean(),
      PackageModel.countDocuments({ custodyState: { $in: ['PICKED_UP', 'OUT_FOR_DELIVERY'] } }),
      OrderModel.countDocuments({ orderStatus: { $in: ['PICKED_UP', 'OUT_FOR_DELIVERY'] } }),
      OrderModel.countDocuments({ orderStatus: { $in: ['DELIVERED', 'COMPLETED'] } }),
      OrderModel.countDocuments({ requiresAdminResolution: true }),
      PartnerProfileModel.find({
        $or: [
          { reservationExpiryCount: { $gt: 0 } },
          { voluntaryReleaseCount: { $gt: 0 } },
        ],
      })
        .select('partnerId fullName verificationStatus reservationExpiryCount voluntaryReleaseCount reservationCooldownUntil')
        .sort({ reservationExpiryCount: -1 })
        .limit(30)
        .lean(),
    ]);

    return NextResponse.json(
      {
        success: true,
        serverNow: now.toISOString(),
        settings: {
          ...DEFAULT_BUSINESS_RULES,
          ...(rulesDoc || {}),
        },
        summary: {
          availableOrders: availableCount,
          activeReservations: activeReservations.length,
          expiredReservations: expiredReservations.length,
          releasedReservations: releasedReservations.length,
          collectedPackages: collectedPackagesCount,
          activeDeliveries: activeDeliveriesCount,
          completedDeliveries: completedDeliveriesCount,
          requiresAdminResolution: adminResolutionCount,
        },
        activeReservations: activeReservations.map((r) => ({
          ...r,
          remainingSeconds: Math.max(0, Math.floor((new Date(r.expiresAt).getTime() - now.getTime()) / 1000)),
        })),
        expiredReservations,
        releasedReservations,
        partnerAbuseStats: partnerStats,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    console.error('Admin delivery operations GET error:', err);
    return NextResponse.json({ error: 'Failed to load delivery operations' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const csrf = verifyCsrfOrigin(req);
    if (!csrf.ok && csrf.response) return csrf.response;

    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const parsed = updateOpsSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid operations settings' },
        { status: 400 }
      );
    }

    await connectDB();
    const { result } = await runWithTransaction(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      const existing: any = await BusinessRulesModel.findOne({}, null, opt);
      const nextVersion = (existing?.ruleVersion || 1) + 1;
      const updated = await BusinessRulesModel.findOneAndUpdate(
        {},
        {
          $set: {
            ...parsed.data,
            ruleVersion: nextVersion,
            updatedBy: session.userId,
          },
        },
        { ...opt, upsert: true, new: true }
      ).lean();
      return updated;
    });

    return NextResponse.json({
      success: true,
      message: 'Delivery operations settings updated (existing active reservations retain their original deadlines).',
      settings: result,
    });
  } catch (err: any) {
    console.error('Admin delivery operations PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update delivery operations settings' }, { status: 500 });
  }
}
