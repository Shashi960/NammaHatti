import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { ShopModel } from '@/models/Shop';
import { UserSession } from '@/types/auth';

export interface StoreAuthOptions {
  pathStoreId?: string;
  body?: any;
  requireExplicitStore?: boolean;
  allowAdmin?: boolean;
  /** Allow rejecting any storeId field when calling an endpoint that creates a brand-new store. */
  rejectStoreSelection?: boolean;
}

export interface StoreAuthResult {
  shop: any | null;
  ownedShops: any[];
  errorResponse?: NextResponse;
}

function normalizeCandidateId(val: unknown): { present: boolean; value?: string; invalid?: boolean } {
  if (val === undefined || val === null || val === '') {
    return { present: false };
  }
  if (typeof val !== 'string') {
    return { present: true, invalid: true };
  }
  const trimmed = val.trim();
  if (!trimmed) {
    return { present: false };
  }
  return { present: true, value: trimmed };
}

/**
 * Authorizes business store access strictly via `Shop.ownerId === session.userId` (never `JWT.shopId`).
 * Inspects path param, query string (`storeId`/`shopId`), headers (`x-store-id`/`x-shop-id`),
 * and request body (`storeId`/`shopId`) to block store-ID spoofing or parameter pollution.
 */
export async function authorizeBusinessStoreAccess(
  req: NextRequest,
  session: UserSession,
  opts: StoreAuthOptions = {}
): Promise<StoreAuthResult> {
  const url = new URL(req.url);
  const rawSources = [
    normalizeCandidateId(opts.pathStoreId),
    normalizeCandidateId(url.searchParams.get('storeId')),
    normalizeCandidateId(url.searchParams.get('shopId')),
    normalizeCandidateId(req.headers.get('x-store-id')),
    normalizeCandidateId(req.headers.get('x-shop-id')),
    normalizeCandidateId(opts.body?.storeId),
    normalizeCandidateId(opts.body?.shopId),
  ];

  if (rawSources.some((s) => s.invalid)) {
    return {
      shop: null,
      ownedShops: [],
      errorResponse: NextResponse.json({ error: 'Invalid storeId parameter' }, { status: 400 }),
    };
  }

  const candidateIds = Array.from(
    new Set(rawSources.filter((s) => s.present && s.value).map((s) => s.value!))
  );

  // Even on create-store endpoints, reject any spoofed cross-owner storeId supplied via query/header/body
  for (const candidateId of candidateIds) {
    if (!mongoose.Types.ObjectId.isValid(candidateId)) {
      return {
        shop: null,
        ownedShops: [],
        errorResponse: NextResponse.json({ error: 'Invalid storeId format' }, { status: 400 }),
      };
    }

    const storeDoc: any = await ShopModel.findById(candidateId).lean();
    const isAdminAllowed = Boolean(opts.allowAdmin && session.activeRole === 'ADMIN');
    if (!storeDoc || (storeDoc.ownerId !== session.userId && !isAdminAllowed)) {
      return {
        shop: null,
        ownedShops: [],
        errorResponse: NextResponse.json(
          { error: 'Forbidden: Store does not exist or is not owned by your account' },
          { status: 403 }
        ),
      };
    }
  }

  if (candidateIds.length > 1) {
    return {
      shop: null,
      ownedShops: [],
      errorResponse: NextResponse.json(
        { error: 'Conflicting storeId values across request sources' },
        { status: 400 }
      ),
    };
  }

  if (opts.rejectStoreSelection && candidateIds.length > 0) {
    return {
      shop: null,
      ownedShops: [],
      errorResponse: NextResponse.json(
        { error: 'Unexpected storeId on store creation request' },
        { status: 400 }
      ),
    };
  }

  const ownedShops: any[] = await ShopModel.find({ ownerId: session.userId })
    .sort({ createdAt: 1 })
    .lean();

  if (candidateIds.length === 1) {
    const targetId = candidateIds[0];
    const matched =
      ownedShops.find((s) => s._id.toString() === targetId) ||
      (opts.allowAdmin && session.activeRole === 'ADMIN'
        ? await ShopModel.findById(targetId).lean()
        : null);
    if (!matched) {
      return {
        shop: null,
        ownedShops,
        errorResponse: NextResponse.json(
          { error: 'Forbidden: You do not own this store' },
          { status: 403 }
        ),
      };
    }
    return { shop: matched, ownedShops };
  }

  if (opts.requireExplicitStore) {
    if (ownedShops.length === 0) {
      return {
        shop: null,
        ownedShops,
        errorResponse: NextResponse.json(
          { error: 'Please register your store first' },
          { status: 400 }
        ),
      };
    }
    if (ownedShops.length > 1) {
      return {
        shop: null,
        ownedShops,
        errorResponse: NextResponse.json(
          { error: 'storeId is required when managing multiple stores' },
          { status: 400 }
        ),
      };
    }
  }

  return {
    shop: ownedShops[0] || null,
    ownedShops,
  };
}
