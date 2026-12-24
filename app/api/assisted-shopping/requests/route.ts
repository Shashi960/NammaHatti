import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ShoppingRequestModel } from '@/models/ShoppingRequest';
import { MissingProductCandidateModel } from '@/models/MissingProductCandidate';
import { MasterProductModel } from '@/models/MasterProduct';
import { ProductModel } from '@/models/Product';
import { CategoryAttributeModel } from '@/models/CategoryAttribute';
import { BusinessRulesModel } from '@/models/BusinessRules';
import { DEFAULT_BUSINESS_RULES } from '@/types/businessRules';
import { checkRestrictedProductPolicy } from '@/lib/catalog/restrictedProducts';
import { validateProductAttributes } from '@/lib/catalog/attributeEngine';
import { normalizeSearchTerm } from '@/lib/bilingualSearch';
import { checkSharedRateLimit } from '@/lib/rateLimit';
import { getClientIp, verifyCsrfOrigin } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuthenticatedRequest(req);
  if (errorResponse || !session) return errorResponse!;

  await connectDB();
  const page = Math.max(1, Number(new URL(req.url).searchParams.get('page') || 1));
  const limit = Math.min(50, Math.max(1, Number(new URL(req.url).searchParams.get('limit') || 20)));
  const filter = { customerId: session.userId };

  const [total, requests] = await Promise.all([
    ShoppingRequestModel.countDocuments(filter),
    ShoppingRequestModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  return NextResponse.json({ requests, total, page, limit });
}

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req);
  if (errorResponse || !session) return errorResponse!;

  const ip = getClientIp(req);
  const rate = await checkSharedRateLimit(`assisted-req:${session.userId}:${ip}`, 15, 10 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many shopping requests. Please wait.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    await connectDB();

    const idempotencyKey =
      req.headers.get('idempotency-key')?.trim() ||
      (typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '');

    if (idempotencyKey) {
      const existing = await ShoppingRequestModel.findOne({
        customerId: session.userId,
        idempotencyKey,
      }).lean();
      if (existing) {
        return NextResponse.json({ request: existing, idempotentReplay: true }, { status: 200 });
      }
    }

    const rules: any = (await BusinessRulesModel.findOne({}).lean()) || DEFAULT_BUSINESS_RULES;
    const limits = rules?.assistedShopping ||
      DEFAULT_BUSINESS_RULES.assistedShopping || {
        enabled: false,
        maxItemsPerRequest: 15,
        maxImagesPerItem: 3,
        maxPickupShops: 3,
        maxPurchaseAmountPaise: 500000,
        maxOutstandingRequests: 3,
      };
    if (limits.enabled !== true) {
      return NextResponse.json(
        { error: 'Assisted shopping is currently disabled by administrator configuration.' },
        { status: 403 }
      );
    }
    if (rules?.emergencyOrderingPaused) {
      return NextResponse.json(
        { error: 'Ordering is temporarily paused for maintenance.' },
        { status: 503 }
      );
    }

    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'At least one item is required in the shopping list' }, { status: 400 });
    }
    if (rawItems.length > (limits?.maxItemsPerRequest || 15)) {
      return NextResponse.json(
        { error: `Maximum ${limits.maxItemsPerRequest || 15} items allowed per request` },
        { status: 400 }
      );
    }

    const submit = body?.submit !== false;
    if (submit) {
      const outstanding = await ShoppingRequestModel.countDocuments({
        customerId: session.userId,
        status: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'SOURCING', 'QUOTED', 'CUSTOMER_APPROVED', 'READY_FOR_FULFILLMENT', 'IN_FULFILLMENT'] },
      });
      if (outstanding >= (limits.maxOutstandingRequests || 3)) {
        return NextResponse.json(
          { error: `Maximum ${limits.maxOutstandingRequests || 3} active requests allowed at once` },
          { status: 400 }
        );
      }
    }

    const maxTotalBudgetPaise =
      typeof body?.maxTotalBudgetPaise === 'number' && body.maxTotalBudgetPaise >= 0
        ? Math.round(body.maxTotalBudgetPaise)
        : undefined;
    if (
      maxTotalBudgetPaise !== undefined &&
      limits.maxPurchaseAmountPaise > 0 &&
      maxTotalBudgetPaise > limits.maxPurchaseAmountPaise
    ) {
      return NextResponse.json(
        { error: `Maximum purchase budget cannot exceed ₹${Math.round(limits.maxPurchaseAmountPaise / 100)}` },
        { status: 400 }
      );
    }

    let hasListed = false;
    let hasUnlisted = false;
    const processedItems: any[] = [];
    const locality =
      typeof body?.deliveryLocation?.city === 'string' && body.deliveryLocation.city.trim()
        ? body.deliveryLocation.city.trim()
        : 'Local';

    for (const raw of rawItems) {
      const productName = typeof raw?.productName === 'string' ? raw.productName.trim() : '';
      const categoryId = typeof raw?.categoryId === 'string' ? raw.categoryId.trim().toLowerCase() : 'general';
      const quantity = Number(raw?.quantity);
      const refImgs = Array.isArray(raw?.referenceImageUrls)
        ? raw.referenceImageUrls.map(String).filter(Boolean)
        : [];

      if (!productName && refImgs.length === 0) {
        return NextResponse.json(
          { error: 'Each item must have either a productName or at least one reference photograph' },
          { status: 400 }
        );
      }
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 500) {
        return NextResponse.json({ error: 'Each item quantity must be between 1 and 500' }, { status: 400 });
      }
      if (refImgs.length > (limits.maxImagesPerItem || 3)) {
        return NextResponse.json(
          { error: `Maximum ${limits.maxImagesPerItem || 3} reference images allowed per item` },
          { status: 400 }
        );
      }

      const policy = checkRestrictedProductPolicy(`${productName} ${raw?.specifications || ''}`);
      if (policy.restricted) {
        return NextResponse.json({ error: policy.reason }, { status: 400 });
      }

      let sanitizedAttrs: Record<string, unknown> = {};
      if (raw?.attributes && typeof raw.attributes === 'object') {
        const defs = await CategoryAttributeModel.find({ categorySlug: categoryId, isActive: true }).lean();
        const attrRes = validateProductAttributes(defs as any[], raw.attributes, { allowMissingRequired: true });
        if (!attrRes.valid) {
          return NextResponse.json({ error: attrRes.errors[0] || 'Invalid item attributes' }, { status: 400 });
        }
        sanitizedAttrs = attrRes.sanitized;
      }

      let productId = typeof raw?.productId === 'string' ? raw.productId.trim() : '';
      let masterProductId = typeof raw?.masterProductId === 'string' ? raw.masterProductId.trim() : '';
      let candidateId = '';

      if (productId) {
        const prod = await ProductModel.findById(productId).select('_id masterProductId').lean();
        if (prod) {
          hasListed = true;
          if (!masterProductId && prod.masterProductId) masterProductId = prod.masterProductId;
        } else {
          productId = '';
        }
      }

      if (!productId) {
        hasUnlisted = true;
        if (!masterProductId && productName) {
          const norm = normalizeSearchTerm(productName);
          const matchedMaster = await MasterProductModel.findOne({
            verificationStatus: 'VERIFIED',
            normalizedName: norm,
            categoryId,
          })
            .select('masterProductId')
            .lean();
          if (matchedMaster) {
            masterProductId = matchedMaster.masterProductId;
          } else if (submit) {
            const candKey = `${norm}|${categoryId}|${normalizeSearchTerm(raw?.brand || '')}`;
            const cand = await MissingProductCandidateModel.findOneAndUpdate(
              { normalizedKey: candKey },
              {
                $setOnInsert: {
                  candidateId: `MPC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
                  normalizedKey: candKey,
                  proposedNameEn: productName,
                  categoryId,
                  subcategory: typeof raw?.subcategory === 'string' ? raw.subcategory.trim() : '',
                  brand: typeof raw?.brand === 'string' ? raw.brand.trim() : '',
                  unit: typeof raw?.unit === 'string' && raw.unit.trim() ? raw.unit.trim() : 'piece',
                  attributes: sanitizedAttrs,
                  reviewStatus: 'PENDING_REVIEW',
                  firstRequestedAt: new Date(),
                },
                $set: { lastRequestedAt: new Date() },
                $inc: { demandCount: 1 },
                $addToSet: {
                  ...(refImgs.length ? { referenceImageUrls: { $each: refImgs } } : {}),
                  serviceLocalities: locality,
                },
              },
              { upsert: true, returnDocument: 'after' }
            ).lean();
            candidateId = cand.candidateId;
          }
        }
      }

      processedItems.push({
        itemId: `ITM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        productId: productId || undefined,
        masterProductId: masterProductId || undefined,
        candidateId: candidateId || undefined,
        productName: productName || 'Unidentified Item (See Photo)',
        categoryId,
        subcategory: typeof raw?.subcategory === 'string' ? raw.subcategory.trim() : '',
        quantity: Math.floor(quantity),
        unit: typeof raw?.unit === 'string' && raw.unit.trim() ? raw.unit.trim() : 'piece',
        brand: typeof raw?.brand === 'string' ? raw.brand.trim() : '',
        attributes: sanitizedAttrs,
        specifications: typeof raw?.specifications === 'string' ? raw.specifications.trim() : '',
        referenceImageUrls: refImgs,
        preferredShopId: typeof raw?.preferredShopId === 'string' ? raw.preferredShopId.trim() : '',
        allowAlternative: raw?.allowAlternative !== false,
        maxItemBudgetPaise:
          typeof raw?.maxItemBudgetPaise === 'number' && raw.maxItemBudgetPaise >= 0
            ? Math.round(raw.maxItemBudgetPaise)
            : undefined,
        instructions: typeof raw?.instructions === 'string' ? raw.instructions.trim() : '',
        status: 'PENDING_CONFIRMATION',
      });
    }

    const requestCode = `NP-REQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const created = await ShoppingRequestModel.create({
      requestCode,
      customerId: session.userId,
      customerName: session.name,
      requestType: hasListed && hasUnlisted ? 'MIXED' : 'CUSTOM_ONLY',
      status: submit ? 'SUBMITTED' : 'DRAFT',
      items: processedItems,
      preferredShopId: typeof body?.preferredShopId === 'string' ? body.preferredShopId.trim() : '',
      maxTotalBudgetPaise,
      deliveryLocation: body?.deliveryLocation || undefined,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });

    if (submit) {
      const candIds = processedItems.map((i) => i.candidateId).filter(Boolean);
      if (candIds.length > 0) {
        await MissingProductCandidateModel.updateMany(
          { candidateId: { $in: candIds } },
          { $addToSet: { sourceRequestIds: String(created._id) } }
        );
      }
    }

    return NextResponse.json({ request: created.toObject() }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 11000) {
      return NextResponse.json({ error: 'Duplicate shopping request submission' }, { status: 409 });
    }
    return NextResponse.json({ error: err?.message || 'Failed to create shopping request' }, { status: 500 });
  }
}
