import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ShoppingRequestModel } from '@/models/ShoppingRequest';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { AdminActionModel } from '@/models/AdminAction';
import { verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { id } = await context.params;
    const body = await req.json();
    const quotedItems = Array.isArray(body?.items) ? body.items : [];
    if (quotedItems.length === 0) {
      return NextResponse.json({ error: 'Quoted item updates are required' }, { status: 400 });
    }

    await connectDB();
    const doc = await ShoppingRequestModel.findById(id);
    if (!doc) return NextResponse.json({ error: 'Shopping request not found' }, { status: 404 });

    const quoteMap = new Map<string, any>();
    for (const qi of quotedItems) {
      if (qi?.itemId) quoteMap.set(String(qi.itemId), qi);
    }

    let subtotalPaise = 0;
    const distinctShops = new Set<string>();

    for (const item of doc.items) {
      const q = quoteMap.get(item.itemId);
      if (!q) continue;
      const status = q.status as 'AVAILABLE' | 'UNAVAILABLE' | 'ALTERNATIVE_PROPOSED';
      if (!['AVAILABLE', 'UNAVAILABLE', 'ALTERNATIVE_PROPOSED'].includes(status)) {
        return NextResponse.json({ error: `Invalid item quote status: ${status}` }, { status: 400 });
      }
      item.status = status;
      if (status !== 'UNAVAILABLE') {
        const unitPaise = Math.round(Number(q.unitPricePaise));
        if (!Number.isFinite(unitPaise) || unitPaise <= 0) {
          return NextResponse.json({ error: `Invalid unitPricePaise for ${item.productName}` }, { status: 400 });
        }
        item.confirmedUnitPricePaise = unitPaise;
        item.confirmedTotalPaise = unitPaise * item.quantity;
        item.selectedMerchantId = typeof q.selectedMerchantId === 'string' ? q.selectedMerchantId.trim() : '';
        item.selectedMerchantName = typeof q.selectedMerchantName === 'string' ? q.selectedMerchantName.trim() : 'Local Merchant';
        item.selectedMerchantType = q.selectedMerchantType || 'UNREGISTERED_MERCHANT';
        item.alternativeDescription = typeof q.alternativeDescription === 'string' ? q.alternativeDescription.trim() : '';
        item.estimatedReadiness = typeof q.estimatedReadiness === 'string' ? q.estimatedReadiness.trim() : '30 mins';
        subtotalPaise += item.confirmedTotalPaise;
        if (item.selectedMerchantId) distinctShops.add(item.selectedMerchantId);
      } else {
        item.confirmedUnitPricePaise = 0;
        item.confirmedTotalPaise = 0;
      }
    }

    const rules = (await BusinessRulesModel.findOne({}).lean()) || DEFAULT_BUSINESS_RULES;
    const limits = (rules as any)?.assistedShopping || DEFAULT_BUSINESS_RULES.assistedShopping || {};

    if (limits?.allowUnregisteredMerchants === false) {
      const hasUnregistered = doc.items.some(
        (it: any) => it.status !== 'UNAVAILABLE' && it.selectedMerchantType === 'UNREGISTERED_MERCHANT'
      );
      if (hasUnregistered) {
        return NextResponse.json(
          { error: 'Purchasing from unregistered merchants is currently disabled.' },
          { status: 403 }
        );
      }
    }

    if (distinctShops.size > (limits?.maxPickupShops || 3)) {
      return NextResponse.json(
        { error: `Combined delivery supports at most ${limits?.maxPickupShops || 3} pickup shops` },
        { status: 400 }
      );
    }

    const deliveryFeePaise =
      typeof body?.deliveryFeePaise === 'number' && body.deliveryFeePaise >= 0
        ? Math.round(body.deliveryFeePaise)
        : 3500;
    const assistedFeePaise =
      typeof body?.assistedFeePaise === 'number' && body.assistedFeePaise >= 0
        ? Math.round(body.assistedFeePaise)
        : (limits?.fixedFeePaise || 0) +
          Math.max(0, distinctShops.size - 1) * (limits?.additionalShopFeePaise || 0);

    const validityMins = Number(body?.validityMinutes || limits?.quotationValidityMinutes || 120);
    doc.quotationVersion = (doc.quotationVersion || 0) + 1;
    doc.quotationExpiresAt = new Date(Date.now() + validityMins * 60 * 1000);
    doc.quotedSubtotalPaise = subtotalPaise;
    doc.quotedDeliveryFeePaise = deliveryFeePaise;
    doc.quotedAssistedFeePaise = assistedFeePaise;
    doc.quotedGrandTotalPaise = subtotalPaise + deliveryFeePaise + assistedFeePaise + (doc.quotedTipPaise || 0);
    doc.status = subtotalPaise > 0 ? 'QUOTED' : 'UNFULFILLABLE';
    doc.markModified('items');
    await doc.save();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'ISSUE_ASSISTED_QUOTATION',
      targetType: 'SHOPPING_REQUEST',
      targetId: String(doc._id),
      details: { quotationVersion: doc.quotationVersion, subtotalPaise, grandTotalPaise: doc.quotedGrandTotalPaise },
    });

    return NextResponse.json({ request: doc.toObject() });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to issue quotation' }, { status: 500 });
  }
}
