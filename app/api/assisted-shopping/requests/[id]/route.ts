import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB, runWithTransaction } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ShoppingRequestModel } from '@/models/ShoppingRequest';
import { AssistedTaskModel } from '@/models/AssistedTask';
import { ProductModel } from '@/models/Product';
import { ShopModel } from '@/models/Shop';
import { UnregisteredMerchantModel } from '@/models/UnregisteredMerchant';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { generateSecureOtp, hashScopedPin, encryptScopedPin } from '@/lib/crypto';
import { createLocation } from '@/types/location';
import { verifyCsrfOrigin } from '@/lib/security';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req);
  if (errorResponse || !session) return errorResponse!;

  const { id } = await context.params;
  await connectDB();
  const doc = await ShoppingRequestModel.findById(id).lean();
  if (!doc) return NextResponse.json({ error: 'Shopping request not found' }, { status: 404 });

  const isAdmin = session.activeRole === 'ADMIN' || session.role === 'ADMIN';
  if (!isAdmin && doc.customerId !== session.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  return NextResponse.json({ request: doc });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req);
  if (errorResponse || !session) return errorResponse!;

  try {
    const { id } = await context.params;
    const body = await req.json();
    const action = body?.action as 'SUBMIT_DRAFT' | 'CANCEL' | 'APPROVE_QUOTATION';

    await connectDB();
    const doc = await ShoppingRequestModel.findById(id);
    if (!doc) return NextResponse.json({ error: 'Shopping request not found' }, { status: 404 });
    if (doc.customerId !== session.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'CANCEL') {
      if (['IN_FULFILLMENT', 'COMPLETED', 'CANCELLED'].includes(doc.status)) {
        return NextResponse.json({ error: `Cannot cancel request in status ${doc.status}` }, { status: 400 });
      }
      doc.status = 'CANCELLED';
      doc.cancellationReason = typeof body?.reason === 'string' ? body.reason.trim() : 'Customer cancelled';
      await doc.save();
      return NextResponse.json({ request: doc.toObject() });
    }

    if (action === 'SUBMIT_DRAFT') {
      if (doc.status !== 'DRAFT') {
        return NextResponse.json({ error: 'Only DRAFT requests can be submitted' }, { status: 400 });
      }
      doc.status = 'SUBMITTED';
      await doc.save();
      return NextResponse.json({ request: doc.toObject() });
    }

    if (action === 'APPROVE_QUOTATION') {
      if (doc.status !== 'QUOTED') {
        return NextResponse.json({ error: `Request in status ${doc.status} cannot be approved` }, { status: 409 });
      }
      const expectedVersion = Number(body?.approvedQuotationVersion);
      if (!Number.isInteger(expectedVersion) || expectedVersion !== doc.quotationVersion) {
        return NextResponse.json(
          { error: 'Stale quotation version. Please review the latest quotation before approving.' },
          { status: 409 }
        );
      }
      const now = new Date();
      if (doc.quotationExpiresAt && doc.quotationExpiresAt <= now) {
        doc.status = 'EXPIRED';
        await doc.save();
        return NextResponse.json({ error: 'Quotation has expired. Request a refreshed quote.' }, { status: 400 });
      }

      const approvedIds: Set<string> | null = Array.isArray(body?.approvedItemIds)
        ? new Set(body.approvedItemIds.map(String))
        : null;

      const rules = (await BusinessRulesModel.findOne({}).lean()) || DEFAULT_BUSINESS_RULES;
      const limits = (rules as any)?.assistedShopping || DEFAULT_BUSINESS_RULES.assistedShopping || {};

      const { result } = await runWithTransaction(async (dbSession) => {
        // Atomic conditional status guard against concurrent quotation approval
        const locked = await ShoppingRequestModel.findOneAndUpdate(
          { _id: doc._id, status: 'QUOTED', quotationVersion: expectedVersion },
          {
            $set: {
              status: 'READY_FOR_FULFILLMENT',
              approvedQuotationVersion: expectedVersion,
              approvedAt: now,
            },
          },
          { session: dbSession, returnDocument: 'after' }
        );
        if (!locked) {
          throw new Error('CONFLICT: Quotation already approved or updated concurrently');
        }

        let approvedSubtotalPaise = 0;
        const stopMap = new Map<string, any>();

        for (const item of locked.items) {
          const eligible = item.status === 'AVAILABLE' || item.status === 'ALTERNATIVE_PROPOSED';
          const selected = approvedIds ? approvedIds.has(item.itemId) : eligible;
          if (!eligible || !selected) {
            item.status = item.status === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'CUSTOMER_REJECTED';
            continue;
          }

          // Revalidate listed registered-shop stock & price if productId is present
          if (item.productId) {
            const prod = await ProductModel.findOneAndUpdate(
              {
                _id: item.productId,
                isArchived: { $ne: true },
                isDraft: { $ne: true },
                stock: { $gte: item.quantity },
              },
              { $inc: { stock: -item.quantity } },
              { session: dbSession, returnDocument: 'after' }
            );
            if (!prod) {
              throw new Error(`Listed product "${item.productName}" is out of stock or unavailable`);
            }
            const currentUnitPaise = Math.round(Number((prod as any).pricePaise ?? (prod as any).price * 100));
            if (Number.isFinite(currentUnitPaise) && currentUnitPaise > 0 && item.confirmedUnitPricePaise && currentUnitPaise > item.confirmedUnitPricePaise) {
              throw new Error(`Listed product "${item.productName}" price increased; please request a refreshed quote.`);
            }
          }

          item.status = 'CUSTOMER_APPROVED';
          const lineTotal = item.confirmedTotalPaise || (item.confirmedUnitPricePaise || 0) * item.quantity;
          approvedSubtotalPaise += lineTotal;

          const merchantKey = item.selectedMerchantId || 'ASSISTED-GENERAL';
          if (!stopMap.has(merchantKey)) {
            let loc = locked.deliveryLocation || createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', state: 'Karnataka', country: 'India' });
            let locality = 'Honnavara';
            if (item.selectedMerchantType === 'UNREGISTERED_MERCHANT' && item.selectedMerchantId) {
              const um = await UnregisteredMerchantModel.findOne({ merchantRefId: item.selectedMerchantId }).session(dbSession).lean();
              if (um) {
                loc = um.location;
                locality = um.locality;
              }
            } else if (item.selectedMerchantId) {
              const sh = await ShopModel.findById(item.selectedMerchantId).session(dbSession).lean();
              if (sh) {
                loc = sh.location;
                locality = sh.location?.city || 'Honnavara';
              }
            }

            stopMap.set(merchantKey, {
              stopId: `STP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
              merchantId: merchantKey,
              merchantName: item.selectedMerchantName || 'Local Merchant',
              merchantType: item.selectedMerchantType || 'UNREGISTERED_MERCHANT',
              locality,
              location: loc,
              items: [],
              approvedSpendPaise: 0,
              status: 'PENDING',
            });
          }

          const stop = stopMap.get(merchantKey);
          stop.items.push({
            itemId: item.itemId,
            productName: item.productName,
            quantity: item.quantity,
            unit: item.unit,
            approvedTotalPaise: lineTotal,
            referenceImageUrls: item.referenceImageUrls || [],
            specifications: item.specifications || '',
          });
          stop.approvedSpendPaise += lineTotal;
        }

        if (stopMap.size === 0) {
          throw new Error('At least one available item must be approved');
        }
        if (
          typeof locked.maxTotalBudgetPaise === 'number' &&
          locked.maxTotalBudgetPaise > 0 &&
          approvedSubtotalPaise > locked.maxTotalBudgetPaise &&
          body?.confirmBudgetOverride !== true
        ) {
          throw new Error(
            `Approved subtotal (₹${Math.round(approvedSubtotalPaise / 100)}) exceeds your max budget (₹${Math.round(locked.maxTotalBudgetPaise / 100)})`
          );
        }

        const deliveryPin = generateSecureOtp();
        const taskId = `ATSK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const task = await AssistedTaskModel.create(
          [
            {
              taskId,
              requestId: String(locked._id),
              requestCode: locked.requestCode,
              customerId: locked.customerId,
              customerName: locked.customerName,
              destinationLocality: locked.deliveryLocation?.city || 'Honnavara',
              deliveryLocation:
                locked.deliveryLocation ||
                createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', state: 'Karnataka', country: 'India' }),
              shopStops: Array.from(stopMap.values()),
              status: 'OPEN',
              deadlineMinutes: limits?.assistedCollectionDeadlineMinutes || 60,
              partnerCompensationPaise: locked.quotedDeliveryFeePaise || 3500,
              fundingArrangement: 'COMPANY_ADVANCE',
              deliveryPinHash: hashScopedPin('DELIVERY', taskId, deliveryPin),
              deliveryPinEncrypted: encryptScopedPin('DELIVERY', deliveryPin),
            },
          ],
          { session: dbSession }
        );

        locked.quotedSubtotalPaise = approvedSubtotalPaise;
        locked.quotedGrandTotalPaise =
          approvedSubtotalPaise +
          (locked.quotedDeliveryFeePaise || 0) +
          (locked.quotedAssistedFeePaise || 0) +
          (locked.quotedTipPaise || 0);
        locked.linkedTaskId = task[0].taskId;
        locked.markModified('items');
        await locked.save({ session: dbSession });

        return { request: locked.toObject(), task: task[0].toObject() };
      });

      return NextResponse.json(result);
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    if (err?.message?.startsWith('CONFLICT:')) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json({ error: err?.message || 'Failed to update request' }, { status: 400 });
  }
}
