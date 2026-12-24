import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { ShopModel } from '@/models/Shop';
import { UserModel } from '@/models/User';
import { AdminActionModel } from '@/models/AdminAction';
import { createLocation } from '@/types/location';
import { verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const ownerUserId = typeof body?.ownerUserId === 'string' ? body.ownerUserId.trim() : '';
    const businessName = typeof body?.businessName === 'string' ? body.businessName.trim() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    const address = typeof body?.address === 'string' ? body.address.trim() : '';
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const authorizedByOwner = body?.authorizedByOwner === true;
    const allowedActions = Array.isArray(body?.allowedActions)
      ? body.allowedActions.map(String)
      : ['CATALOG', 'PRICES', 'STOCK', 'ORDERS'];

    if (!ownerUserId || !businessName || !category || !address || !phone) {
      return NextResponse.json({ error: 'ownerUserId, businessName, category, address, and phone are required' }, { status: 400 });
    }
    if (!authorizedByOwner) {
      return NextResponse.json({ error: 'Explicit shop owner authorization is required for assisted onboarding' }, { status: 400 });
    }

    await connectDB();
    const owner = await UserModel.findById(ownerUserId);
    if (!owner) {
      return NextResponse.json({ error: 'Real shop owner user account not found (fake owner accounts are prohibited)' }, { status: 404 });
    }

    const lat = Number(body?.latitude ?? 14.2798);
    const lng = Number(body?.longitude ?? 74.4439);
    const city = typeof body?.city === 'string' ? body.city.trim() : 'Honnavara';

    const shop = await ShopModel.create({
      ownerId: String(owner._id),
      businessName,
      contactName: owner.name,
      phone,
      email: owner.email,
      category,
      description: typeof body?.description === 'string' ? body.description.trim() : '',
      address,
      location: createLocation({
        formattedAddress: address,
        latitude: lat,
        longitude: lng,
        city,
        state: 'Karnataka',
        country: 'India',
      }),
      verificationStatus: 'PENDING_VERIFICATION',
      managementMode: 'ASSISTED',
      assistedAuthorization: {
        authorizedByOwner: true,
        authorizedAt: new Date(),
        adminUserId: session.userId,
        allowedActions,
        expiresAt: body?.expiresAt ? new Date(body.expiresAt) : null,
        revokedAt: null,
        revocationReason: '',
        history: [
          {
            action: 'GRANTED',
            at: new Date().toISOString(),
            adminId: session.userId,
            allowedActions,
          },
        ],
      },
    });

    if (!owner.roles?.includes('SHOP')) {
      owner.roles = Array.from(new Set([...(owner.roles || ['CUSTOMER']), 'SHOP'])) as any;
      await owner.save();
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'ASSISTED_SHOP_CREATE',
      targetType: 'SHOP',
      targetId: String(shop._id),
      details: { ownerUserId, allowedActions },
    });

    return NextResponse.json({ shop: { _id: String(shop._id), businessName: shop.businessName, managementMode: shop.managementMode, verificationStatus: shop.verificationStatus } }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Assisted shop creation failed' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.ok) return csrf.response!;
  const { session, errorResponse } = await requireAuthenticatedRequest(req, ['ADMIN', 'SHOP']);
  if (errorResponse || !session) return errorResponse!;

  try {
    const body = await req.json();
    const shopId = typeof body?.shopId === 'string' ? body.shopId.trim() : '';
    const action = body?.action as 'REVOKE' | 'TRANSITION_SELF_MANAGED';
    if (!shopId || !['REVOKE', 'TRANSITION_SELF_MANAGED'].includes(action)) {
      return NextResponse.json({ error: 'shopId and valid action (REVOKE | TRANSITION_SELF_MANAGED) are required' }, { status: 400 });
    }

    await connectDB();
    const shop = await ShopModel.findById(shopId);
    if (!shop) return NextResponse.json({ error: 'Shop not found' }, { status: 404 });

    const isAdmin = session.activeRole === 'ADMIN' || session.role === 'ADMIN';
    if (!isAdmin && String(shop.ownerId) !== String(session.userId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const authObj: any = shop.assistedAuthorization || { history: [] };
    if (action === 'REVOKE') {
      authObj.revokedAt = new Date();
      authObj.revocationReason = typeof body?.reason === 'string' ? body.reason.trim() : 'Revoked';
      authObj.history = [...(authObj.history || []), { action: 'REVOKED', at: new Date().toISOString(), by: session.userId }];
      shop.assistedAuthorization = authObj;
      shop.markModified('assistedAuthorization');
    } else if (action === 'TRANSITION_SELF_MANAGED') {
      shop.managementMode = 'SELF_MANAGED';
      authObj.history = [...(authObj.history || []), { action: 'TRANSITIONED_SELF_MANAGED', at: new Date().toISOString(), by: session.userId }];
      shop.assistedAuthorization = authObj;
      shop.markModified('assistedAuthorization');
    }

    await shop.save();
    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: isAdmin ? 'ADMIN' : 'SHOP',
      action: `ASSISTED_SHOP_${action}`,
      targetType: 'SHOP',
      targetId: String(shop._id),
    });

    return NextResponse.json({ shopId: String(shop._id), managementMode: shop.managementMode, revokedAt: shop.assistedAuthorization?.revokedAt || null });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to update assisted shop' }, { status: 500 });
  }
}
