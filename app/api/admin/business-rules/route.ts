import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { PromotionRedemptionModel } from '@/models/PromotionRedemption';
import { AdminActionModel } from '@/models/AdminAction';
import { PricingAuditLogModel } from '@/models/PricingAuditLog';
import { requireAuthenticatedRequest, getSessionFromRequest } from '@/lib/auth';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { toBusinessRulesDTO } from '@/lib/dto';
import { validateDistanceSlabs } from '@/services/PricingService';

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
    let pricingAuditLogs: any[] | undefined;
    if (session?.activeRole === 'ADMIN') {
      const [firstOrderCount, aboveThresholdCount, totalSubsidyAgg, auditDocs] = await Promise.all([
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
        PricingAuditLogModel.find().sort({ createdAt: -1 }).limit(20).lean(),
      ]);
      promotionStats = {
        firstOrderRedemptions: firstOrderCount,
        aboveThresholdRedemptions: aboveThresholdCount,
        totalSubsidyExpenditurePaise: totalSubsidyAgg[0]?.totalSubsidyPaise || 0,
      };
      pricingAuditLogs = auditDocs;
    }

    return NextResponse.json({
      success: true,
      rules: toBusinessRulesDTO(rules),
      ...(promotionStats ? { promotionStats } : {}),
      ...(pricingAuditLogs ? { pricingAuditLogs } : {}),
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
    if (
      body.expectedRuleVersion !== undefined &&
      Number(body.expectedRuleVersion) !== prevVersion
    ) {
      return NextResponse.json(
        {
          error: `Concurrent pricing update conflict: expected v${body.expectedRuleVersion}, current is v${prevVersion}. Refresh before saving.`,
        },
        { status: 409 }
      );
    }

    const previousSnapshot = toBusinessRulesDTO(rules.toObject());

    if (body.pricingBasis !== undefined) {
      if (!['PER_CHECKOUT_JOURNEY', 'PER_SHOP_LEGACY'].includes(body.pricingBasis)) {
        return NextResponse.json({ error: 'Invalid pricingBasis' }, { status: 400 });
      }
      rules.pricingBasis = body.pricingBasis;
    }
    if (body.distanceBasedPricingEnabled !== undefined) {
      rules.distanceBasedPricingEnabled = Boolean(body.distanceBasedPricingEnabled);
    }
    if (body.standardDeliveryEnabled !== undefined) {
      rules.standardDeliveryEnabled = Boolean(body.standardDeliveryEnabled);
    }
    if (body.expressDeliveryEnabled !== undefined) {
      rules.expressDeliveryEnabled = Boolean(body.expressDeliveryEnabled);
    }
    if (body.urgentDeliveryEnabled !== undefined) {
      rules.urgentDeliveryEnabled = Boolean(body.urgentDeliveryEnabled);
    }
    if (body.maxStandardDistanceKm !== undefined) {
      const v = Number(body.maxStandardDistanceKm);
      if (!Number.isFinite(v) || v < 0) {
        return NextResponse.json({ error: 'Invalid maxStandardDistanceKm' }, { status: 400 });
      }
      rules.maxStandardDistanceKm = v;
    }
    if (body.maxExpressDistanceKm !== undefined) {
      const v = Number(body.maxExpressDistanceKm);
      if (!Number.isFinite(v) || v < 0) {
        return NextResponse.json({ error: 'Invalid maxExpressDistanceKm' }, { status: 400 });
      }
      rules.maxExpressDistanceKm = v;
    }
    if (body.maxUrgentDistanceKm !== undefined) {
      const v = Number(body.maxUrgentDistanceKm);
      if (!Number.isFinite(v) || v < 0) {
        return NextResponse.json({ error: 'Invalid maxUrgentDistanceKm' }, { status: 400 });
      }
      rules.maxUrgentDistanceKm = v;
    }
    if (Array.isArray(body.distanceSlabs)) {
      const normalizedSlabs = body.distanceSlabs.map((s: any, i: number) => ({
        slabId: String(s?.slabId || `slab-${i + 1}`).trim().slice(0, 48),
        label: String(s?.label || `Slab ${i + 1}`).trim().slice(0, 64),
        minKm: Number(s?.minKm),
        maxKm: s?.maxKm === null || s?.maxKm === '' || s?.maxKm === undefined ? null : Number(s.maxKm),
        standardFeePaise:
          s?.standardFeePaise === null || s?.standardFeePaise === '' || s?.standardFeePaise === undefined
            ? null
            : Math.round(Number(s.standardFeePaise)),
        expressFeePaise:
          s?.expressFeePaise === null || s?.expressFeePaise === '' || s?.expressFeePaise === undefined
            ? null
            : Math.round(Number(s.expressFeePaise)),
        urgentFeePaise:
          s?.urgentFeePaise === null || s?.urgentFeePaise === '' || s?.urgentFeePaise === undefined
            ? null
            : Math.round(Number(s.urgentFeePaise)),
        isActive: s?.isActive !== false,
      }));
      const slabErr = validateDistanceSlabs(normalizedSlabs);
      if (slabErr) {
        return NextResponse.json({ error: slabErr }, { status: 400 });
      }
      rules.distanceSlabs = normalizedSlabs;
    }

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

    // Commercial fee configs with strict validation
    if (body.customerPlatformFee && typeof body.customerPlatformFee === 'object') {
      const pf = body.customerPlatformFee;
      const fixedPaise = Math.round(Number(pf.fixedPaise ?? 0));
      const percent = Number(pf.percent ?? 0);
      const minPaise = Math.round(Number(pf.minPaise ?? 0));
      const maxPaise = Math.round(Number(pf.maxPaise ?? 0));
      if (fixedPaise < 0 || percent < 0 || percent > 50 || minPaise < 0 || (maxPaise > 0 && maxPaise < minPaise)) {
        return NextResponse.json({ error: 'Invalid customerPlatformFee configuration' }, { status: 400 });
      }
      rules.customerPlatformFee = {
        enabled: Boolean(pf.enabled),
        mode: pf.mode === 'PERCENT' ? 'PERCENT' : 'FIXED',
        fixedPaise,
        percent,
        minPaise,
        maxPaise,
        description: String(pf.description || 'Platform service fee').trim().slice(0, 120),
      };
    }

    if (body.additionalPickupFee && typeof body.additionalPickupFee === 'object') {
      const ap = body.additionalPickupFee;
      const feePerExtraPickupPaise = Math.round(Number(ap.feePerExtraPickupPaise ?? 0));
      const maxAdditionalPickupPaise = Math.round(Number(ap.maxAdditionalPickupPaise ?? 0));
      if (feePerExtraPickupPaise < 0 || maxAdditionalPickupPaise < 0) {
        return NextResponse.json({ error: 'Invalid additionalPickupFee configuration' }, { status: 400 });
      }
      rules.additionalPickupFee = {
        enabled: Boolean(ap.enabled),
        feePerExtraPickupPaise,
        maxAdditionalPickupPaise,
        description: String(ap.description || 'Additional shop pickup fee').trim().slice(0, 120),
      };
    }

    if (body.shopCommission && typeof body.shopCommission === 'object') {
      const sc = body.shopCommission;
      const defaultPercent = Number(sc.defaultPercent ?? 0);
      const defaultFixedPaise = Math.round(Number(sc.defaultFixedPaise ?? 0));
      if (defaultPercent < 0 || defaultPercent > 50 || defaultFixedPaise < 0) {
        return NextResponse.json({ error: 'Invalid shopCommission configuration' }, { status: 400 });
      }
      const storeOverrides = Array.isArray(sc.storeOverrides)
        ? sc.storeOverrides
            .filter((o: any) => o?.shopId)
            .map((o: any) => ({
              shopId: String(o.shopId).trim(),
              mode: o.mode === 'FIXED' ? 'FIXED' : 'PERCENT',
              percent: Math.min(Math.max(0, Number(o.percent ?? 0)), 50),
              fixedPaise: Math.max(0, Math.round(Number(o.fixedPaise ?? 0))),
            }))
        : rules.shopCommission?.storeOverrides || [];
      rules.shopCommission = {
        enabled: Boolean(sc.enabled),
        mode: sc.mode === 'FIXED' ? 'FIXED' : 'PERCENT',
        defaultPercent,
        defaultFixedPaise,
        storeOverrides,
      };
    }

    if (body.packagingFee && typeof body.packagingFee === 'object') {
      const pk = body.packagingFee;
      const defaultFixedPaise = Math.round(Number(pk.defaultFixedPaise ?? 0));
      if (defaultFixedPaise < 0 || defaultFixedPaise > 50000) {
        return NextResponse.json({ error: 'Invalid packagingFee configuration' }, { status: 400 });
      }
      const shopOverrides = Array.isArray(pk.shopOverrides)
        ? pk.shopOverrides
            .filter((o: any) => o?.shopId)
            .map((o: any) => ({
              shopId: String(o.shopId).trim(),
              enabled: o.enabled !== false,
              fixedPaise: Math.max(0, Math.round(Number(o.fixedPaise ?? 0))),
            }))
        : rules.packagingFee?.shopOverrides || [];
      rules.packagingFee = {
        enabled: Boolean(pk.enabled),
        defaultFixedPaise,
        shopOverrides,
        description: String(pk.description || 'Packaging fee').trim().slice(0, 120),
      };
    }

    if (body.smallOrderFee && typeof body.smallOrderFee === 'object') {
      const sm = body.smallOrderFee;
      const minSubtotalPaise = Math.round(Number(sm.minSubtotalPaise ?? 0));
      const feePaise = Math.round(Number(sm.feePaise ?? 0));
      if (minSubtotalPaise < 0 || feePaise < 0 || feePaise > 50000) {
        return NextResponse.json({ error: 'Invalid smallOrderFee configuration' }, { status: 400 });
      }
      rules.smallOrderFee = {
        enabled: Boolean(sm.enabled),
        minSubtotalPaise,
        feePaise,
        description: String(sm.description || 'Small-order fee').trim().slice(0, 120),
      };
    }

    if (Array.isArray(body.additionalFees)) {
      const cleanedFees: any[] = [];
      for (const af of body.additionalFees.slice(0, 20)) {
        const amountPaise = Math.round(Number(af?.amountPaise ?? 0));
        const percent = Number(af?.percent ?? 0);
        const minPaise = Math.round(Number(af?.minPaise ?? 0));
        const maxPaise = Math.round(Number(af?.maxPaise ?? 0));
        if (amountPaise < 0 || percent < 0 || percent > 50 || minPaise < 0 || (maxPaise > 0 && maxPaise < minPaise)) {
          return NextResponse.json({ error: `Invalid additional fee "${af?.name || ''}"` }, { status: 400 });
        }
        cleanedFees.push({
          feeId: String(af?.feeId || `fee-${Date.now()}`).trim().slice(0, 48),
          name: String(af?.name || 'Additional Fee').trim().slice(0, 64),
          description: String(af?.description || '').trim().slice(0, 140),
          calculationBasis: af?.calculationBasis === 'PERCENT' ? 'PERCENT' : 'FIXED',
          amountPaise,
          percent,
          minPaise,
          maxPaise,
          enabled: Boolean(af?.enabled),
          effectiveFrom: af?.effectiveFrom ? new Date(af.effectiveFrom) : null,
        });
      }
      rules.additionalFees = cleanedFees;
    }

    if (body.partnerCompensation && typeof body.partnerCompensation === 'object') {
      const pc = body.partnerCompensation;
      const fields = [
        'baseJourneyPayPaise',
        'perDeliveryPayPaise',
        'additionalPickupPayPaise',
        'perKmPayPaise',
        'detourPerKmPayPaise',
        'perExtraKgPayPaise',
        'expressBonusPaise',
        'urgentBasePayPaise',
        'urgentPerKmPayPaise',
      ];
      for (const f of fields) {
        if (pc[f] !== undefined && Number(pc[f]) < 0) {
          return NextResponse.json({ error: `Negative partnerCompensation.${f} is invalid` }, { status: 400 });
        }
      }
      rules.partnerCompensation = {
        ...rules.partnerCompensation,
        ...pc,
        enabled: Boolean(pc.enabled),
      };
    }

    if (body.firstOrderFreeDeliveryEnabled !== undefined) {
      rules.firstOrderFreeDeliveryEnabled = Boolean(body.firstOrderFreeDeliveryEnabled);
    }
    if (body.freeDeliveryAboveSubtotalEnabled !== undefined) {
      rules.freeDeliveryAboveSubtotalEnabled = Boolean(body.freeDeliveryAboveSubtotalEnabled);
    }
    if (body.freeDeliveryThresholdOperator !== undefined) {
      if (!['GT', 'GTE'].includes(body.freeDeliveryThresholdOperator)) {
        return NextResponse.json({ error: 'Invalid freeDeliveryThresholdOperator' }, { status: 400 });
      }
      rules.freeDeliveryThresholdOperator = body.freeDeliveryThresholdOperator;
    }
    if (body.freeDeliveryThresholdRupees !== undefined) {
      rules.freeDeliveryThresholdRupees = Math.max(0, Number(body.freeDeliveryThresholdRupees));
    }
    if (body.expressPromoEnabled !== undefined) {
      rules.expressPromoEnabled = Boolean(body.expressPromoEnabled);
    }
    if (body.urgentPromoEnabled !== undefined) {
      rules.urgentPromoEnabled = Boolean(body.urgentPromoEnabled);
    }
    if (body.maxPromoEligibleDistanceKm !== undefined) {
      rules.maxPromoEligibleDistanceKm = Math.max(0, Number(body.maxPromoEligibleDistanceKm));
    }
    if (body.maxPromoSubsidyPaise !== undefined) {
      rules.maxPromoSubsidyPaise = Math.max(0, Math.round(Number(body.maxPromoSubsidyPaise)));
    }
    if (body.maxPromoEligibleShopCount !== undefined) {
      rules.maxPromoEligibleShopCount = Math.max(0, Math.round(Number(body.maxPromoEligibleShopCount)));
    }
    if (body.dailyPromotionBudgetPaise !== undefined) {
      rules.dailyPromotionBudgetPaise = Math.max(0, Math.round(Number(body.dailyPromotionBudgetPaise)));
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

    const nextSnapshot = toBusinessRulesDTO(rules.toObject());
    const effectiveReason =
      String(body.reason || '').trim().slice(0, 300) ||
      `Updated pricing & promotion rules to v${rules.ruleVersion}`;

    await Promise.all([
      AdminActionModel.create({
        adminId: session.userId,
        adminEmail: session.email,
        action: 'UPDATE_BUSINESS_RULES',
        targetType: 'PLATFORM_SETTINGS',
        targetId: rules._id.toString(),
        previousStatus: `v${prevVersion}`,
        newStatus: `v${rules.ruleVersion}`,
        reason: effectiveReason,
        details: body,
      }),
      PricingAuditLogModel.create({
        ruleVersion: rules.ruleVersion,
        adminId: session.userId,
        adminEmail: session.email,
        reason: effectiveReason,
        effectiveDate: new Date(),
        previousValues: previousSnapshot || {},
        newValues: nextSnapshot || {},
      }),
    ]);

    return NextResponse.json({ success: true, rules: nextSnapshot });
  } catch (err: any) {
    console.error('Update business rules error:', err);
    return NextResponse.json({ error: 'Failed to update business rules' }, { status: 500 });
  }
}
