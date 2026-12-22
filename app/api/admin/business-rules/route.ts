import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { PromotionRedemptionModel } from '@/models/PromotionRedemption';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest, getSessionFromRequest } from '@/lib/auth';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { toBusinessRulesDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    let rules: any = await BusinessRulesModel.findOne().lean();
    if (!rules) {
      const created = await BusinessRulesModel.create(DEFAULT_BUSINESS_RULES);
      rules = created.toObject();
    }

    const session = await getSessionFromRequest(req);
    let promotionStats: Record<string, any> | undefined;
    if (session?.activeRole === 'ADMIN') {
      const [firstOrderCount, aboveThresholdCount, totalSubsidyAgg] = await Promise.all([
        PromotionRedemptionModel.countDocuments({
          promotionType: 'FIRST_ORDER_FREE_DELIVERY',
          status: 'APPLIED',
        }),
        PromotionRedemptionModel.countDocuments({
          promotionType: 'FREE_DELIVERY_ABOVE_THRESHOLD',
          status: 'APPLIED',
        }),
        PromotionRedemptionModel.aggregate([
          { $match: { status: 'APPLIED' } },
          { $group: { _id: null, totalSubsidyPaise: { $sum: '$subsidyPaise' } } },
        ]),
      ]);
      promotionStats = {
        firstOrderRedemptions: firstOrderCount,
        aboveThresholdRedemptions: aboveThresholdCount,
        totalSubsidyExpenditurePaise: totalSubsidyAgg[0]?.totalSubsidyPaise || 0,
      };
    }

    return NextResponse.json({
      success: true,
      rules: toBusinessRulesDTO(rules),
      ...(promotionStats ? { promotionStats } : {}),
    });
  } catch (err: any) {
    console.error('Get business rules error:', err);
    return NextResponse.json({ error: 'Failed to retrieve business rules' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    await connectDB();

    let rules = await BusinessRulesModel.findOne();
    if (!rules) {
      rules = new BusinessRulesModel(DEFAULT_BUSINESS_RULES);
    }

    const prevVersion = Number(rules.ruleVersion) || 1;
    if (body.baseDeliveryFee !== undefined) rules.baseDeliveryFee = Math.max(0, Number(body.baseDeliveryFee));
    if (body.expressDeliveryFee !== undefined) rules.expressDeliveryFee = Math.max(0, Number(body.expressDeliveryFee));
    if (body.urgentMinFee !== undefined) rules.urgentMinFee = Math.max(0, Number(body.urgentMinFee));
    if (body.urgentMaxFee !== undefined) rules.urgentMaxFee = Math.max(0, Number(body.urgentMaxFee));
    if (rules.urgentMaxFee < rules.urgentMinFee) {
      return NextResponse.json(
        { error: 'urgentMaxFee must be greater than or equal to urgentMinFee' },
        { status: 400 }
      );
    }
    if (body.urgentPerKmFee !== undefined) rules.urgentPerKmFee = Math.max(0, Number(body.urgentPerKmFee));
    if (body.urgentPartnerSharePercent !== undefined) {
      rules.urgentPartnerSharePercent = Math.min(Math.max(0, Number(body.urgentPartnerSharePercent)), 100);
    }
    if (body.distanceFreeKm !== undefined) rules.distanceFreeKm = Math.max(0, Number(body.distanceFreeKm));
    if (body.distancePerExtraKmFee !== undefined) {
      rules.distancePerExtraKmFee = Math.max(0, Number(body.distancePerExtraKmFee));
    }
    if (body.weightFreeKg !== undefined) rules.weightFreeKg = Math.max(0, Number(body.weightFreeKg));
    if (body.weightPerExtraKgFee !== undefined) {
      rules.weightPerExtraKgFee = Math.max(0, Number(body.weightPerExtraKgFee));
    }
    if (body.platformCommissionPercent !== undefined) {
      rules.platformCommissionPercent = Math.min(Math.max(0, Number(body.platformCommissionPercent)), 50);
    }
    if (body.shopCommissionPercent !== undefined) {
      rules.shopCommissionPercent = Math.min(Math.max(0, Number(body.shopCommissionPercent)), 50);
    }
    if (body.travellerPayoutSharePercent !== undefined) {
      rules.travellerPayoutSharePercent = Math.min(Math.max(0, Number(body.travellerPayoutSharePercent)), 100);
    }
    if (body.firstOrderFreeDeliveryEnabled !== undefined) {
      rules.firstOrderFreeDeliveryEnabled = Boolean(body.firstOrderFreeDeliveryEnabled);
    }
    if (body.freeDeliveryAboveSubtotalEnabled !== undefined) {
      rules.freeDeliveryAboveSubtotalEnabled = Boolean(body.freeDeliveryAboveSubtotalEnabled);
    }
    if (body.freeDeliveryThresholdRupees !== undefined) {
      rules.freeDeliveryThresholdRupees = Math.max(0, Number(body.freeDeliveryThresholdRupees));
    }
    if (body.promotionBudgetRupees !== undefined) {
      rules.promotionBudgetRupees = Math.max(0, Number(body.promotionBudgetRupees));
    }
    if (body.promotionValidFrom !== undefined) {
      rules.promotionValidFrom = body.promotionValidFrom ? new Date(body.promotionValidFrom) : null;
    }
    if (body.promotionValidUntil !== undefined) {
      rules.promotionValidUntil = body.promotionValidUntil ? new Date(body.promotionValidUntil) : null;
    }
    if (Array.isArray(body.tipSuggestionsRupees)) {
      const cleaned = body.tipSuggestionsRupees
        .map((n: any) => Math.round(Number(n)))
        .filter((n: number) => Number.isFinite(n) && n >= 0 && n <= 5000)
        .slice(0, 6);
      if (cleaned.length > 0) rules.tipSuggestionsRupees = cleaned;
    }
    if (body.maxOrderTotalPaise !== undefined) {
      rules.maxOrderTotalPaise = Math.max(10000, Math.round(Number(body.maxOrderTotalPaise)));
    }
    if (body.settlementMinEligibleHours !== undefined) {
      rules.settlementMinEligibleHours = Math.max(0, Number(body.settlementMinEligibleHours));
    }
    if (body.partnerDefaultRadiusKm !== undefined) {
      rules.partnerDefaultRadiusKm = Math.min(Math.max(1, Number(body.partnerDefaultRadiusKm)), 7);
    }
    if (body.partnerMaxRadiusKm !== undefined) {
      rules.partnerMaxRadiusKm = Math.min(Math.max(1, Number(body.partnerMaxRadiusKm)), 7);
    }
    if (body.orderMatchRadiusKm !== undefined) {
      rules.orderMatchRadiusKm = Math.max(1, Number(body.orderMatchRadiusKm));
    }
    if (body.maxPackageCapacity !== undefined) {
      rules.maxPackageCapacity = Math.max(1, Number(body.maxPackageCapacity));
    }
    if (body.maxRouteDistanceKm !== undefined) {
      rules.maxRouteDistanceKm = Math.max(1, Number(body.maxRouteDistanceKm));
    }
    if (body.serviceableLocalitiesNote !== undefined) {
      rules.serviceableLocalitiesNote = String(body.serviceableLocalitiesNote || '').trim().slice(0, 500);
    }
    if (body.enforceServiceableZones !== undefined) {
      rules.enforceServiceableZones = Boolean(body.enforceServiceableZones);
    }
    if (Array.isArray(body.serviceableZones)) {
      rules.serviceableZones = body.serviceableZones
        .slice(0, 50)
        .map((z: any) => ({
          zoneId: String(z?.zoneId || `zone-${Date.now()}`).trim().slice(0, 48),
          name: String(z?.name || 'Service Zone').trim().slice(0, 80),
          centerLat: Number(z?.centerLat),
          centerLng: Number(z?.centerLng),
          radiusKm: Math.min(Math.max(1, Number(z?.radiusKm) || 10), 100),
          isActive: z?.isActive !== false,
        }))
        .filter(
          (z: any) =>
            Number.isFinite(z.centerLat) &&
            z.centerLat >= -90 &&
            z.centerLat <= 90 &&
            Number.isFinite(z.centerLng) &&
            z.centerLng >= -180 &&
            z.centerLng <= 180
        );
    }
    if (body.shopOnboardingEnabled !== undefined) {
      rules.shopOnboardingEnabled = Boolean(body.shopOnboardingEnabled);
    }
    if (body.partnerOnboardingEnabled !== undefined) {
      rules.partnerOnboardingEnabled = Boolean(body.partnerOnboardingEnabled);
    }
    if (body.customerOrderingEnabled !== undefined) {
      rules.customerOrderingEnabled = Boolean(body.customerOrderingEnabled);
    }
    if (body.urgentDeliveryEnabled !== undefined) {
      rules.urgentDeliveryEnabled = Boolean(body.urgentDeliveryEnabled);
    }
    if (body.emergencyOrderingPause !== undefined) {
      rules.emergencyOrderingPause = Boolean(body.emergencyOrderingPause);
    }
    if (body.emergencyPauseMessage !== undefined) {
      rules.emergencyPauseMessage = String(body.emergencyPauseMessage || '').trim().slice(0, 300);
    }
    if (body.maxActiveOrdersPerCustomer !== undefined) {
      const v = Math.floor(Number(body.maxActiveOrdersPerCustomer));
      rules.maxActiveOrdersPerCustomer = Number.isFinite(v) ? Math.min(Math.max(0, v), 100) : 20;
    }
    if (body.maxActiveOrdersPerPartner !== undefined) {
      const v = Math.floor(Number(body.maxActiveOrdersPerPartner));
      rules.maxActiveOrdersPerPartner = Number.isFinite(v) ? Math.min(Math.max(0, v), 100) : 15;
    }
    if (body.supportEmail !== undefined) {
      rules.supportEmail = String(body.supportEmail || '').trim().slice(0, 120);
    }
    if (body.supportPhone !== undefined) {
      rules.supportPhone = String(body.supportPhone || '').trim().slice(0, 60);
    }
    if (body.supportHours !== undefined) {
      rules.supportHours = String(body.supportHours || '').trim().slice(0, 80);
    }

    rules.ruleVersion = prevVersion + 1;
    rules.updatedBy = session.email;
    await rules.save();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      action: 'UPDATE_BUSINESS_RULES',
      targetType: 'PLATFORM_SETTINGS',
      targetId: rules._id.toString(),
      previousStatus: `v${prevVersion}`,
      newStatus: `v${rules.ruleVersion}`,
      reason: body.reason || `Updated pricing & promotion rules to v${rules.ruleVersion}`,
      details: body,
    });

    return NextResponse.json({ success: true, rules: toBusinessRulesDTO(rules.toObject()) });
  } catch (err: any) {
    console.error('Update business rules error:', err);
    return NextResponse.json({ error: 'Failed to update business rules' }, { status: 500 });
  }
}
