import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { toBusinessRulesDTO } from '@/lib/dto';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await connectDB();
    let rules: any = await BusinessRulesModel.findOne().lean();
    if (!rules) {
      const created = await BusinessRulesModel.create(DEFAULT_BUSINESS_RULES);
      rules = created.toObject();
    }
    return NextResponse.json({ success: true, rules: toBusinessRulesDTO(rules) });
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

    if (body.baseDeliveryFee !== undefined) rules.baseDeliveryFee = Math.max(0, Number(body.baseDeliveryFee));
    if (body.expressDeliveryFee !== undefined) rules.expressDeliveryFee = Math.max(0, Number(body.expressDeliveryFee));
    if (body.platformCommissionPercent !== undefined) rules.platformCommissionPercent = Math.min(Math.max(0, Number(body.platformCommissionPercent)), 50);
    if (body.shopCommissionPercent !== undefined) rules.shopCommissionPercent = Math.min(Math.max(0, Number(body.shopCommissionPercent)), 50);
    if (body.travellerPayoutSharePercent !== undefined) rules.travellerPayoutSharePercent = Math.min(Math.max(0, Number(body.travellerPayoutSharePercent)), 100);
    if (body.partnerDefaultRadiusKm !== undefined) rules.partnerDefaultRadiusKm = Math.min(Math.max(1, Number(body.partnerDefaultRadiusKm)), 7);
    if (body.partnerMaxRadiusKm !== undefined) rules.partnerMaxRadiusKm = Math.min(Math.max(1, Number(body.partnerMaxRadiusKm)), 7);
    if (body.orderMatchRadiusKm !== undefined) rules.orderMatchRadiusKm = Math.max(1, Number(body.orderMatchRadiusKm));
    if (body.maxPackageCapacity !== undefined) rules.maxPackageCapacity = Math.max(1, Number(body.maxPackageCapacity));
    if (body.maxRouteDistanceKm !== undefined) rules.maxRouteDistanceKm = Math.max(1, Number(body.maxRouteDistanceKm));
    rules.updatedBy = session.email;

    await rules.save();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      action: 'UPDATE_BUSINESS_RULES',
      targetType: 'PLATFORM_SETTINGS',
      targetId: rules._id.toString(),
      details: body,
    });

    return NextResponse.json({ success: true, rules: toBusinessRulesDTO(rules.toObject()) });
  } catch (err: any) {
    console.error('Update business rules error:', err);
    return NextResponse.json({ error: 'Failed to update business rules' }, { status: 500 });
  }
}
