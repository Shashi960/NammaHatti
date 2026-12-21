import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ProductModel } from '@/models/Product';
import { AdminActionModel } from '@/models/AdminAction';
import { getAuthenticatedSession, requireAuthenticatedRequest } from '@/lib/auth';
import { shopUpdateSchema } from '@/schemas/index';
import { toOwnerOrAdminShopDTO, toPublicShopDTO } from '@/lib/dto';
import { createLocation } from '@/types/location';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await connectDB();

    const shop: any = await ShopModel.findById(id).lean();
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const session = await getAuthenticatedSession(req);
    const isAdminOrOwner =
      session?.role === 'ADMIN' || (session && shop.ownerId === session.userId);

    if (shop.verificationStatus !== 'VERIFIED' && !isAdminOrOwner) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const products = await ProductModel.find({ shopId: id }).sort({ createdAt: -1 }).lean();

    return NextResponse.json({
      success: true,
      shop: isAdminOrOwner ? toOwnerOrAdminShopDTO(shop) : toPublicShopDTO(shop),
      products: products.map((p: any) => ({ ...p, _id: p._id.toString() })),
    });
  } catch (err: any) {
    console.error('Get shop detail error:', err);
    return NextResponse.json({ error: 'Failed to retrieve shop' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP', 'ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    await connectDB();

    const shop = await ShopModel.findById(id);
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    if (shop.ownerId !== session.userId && session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: You do not own this shop' }, { status: 403 });
    }

    const body = await req.json();
    const parsed = shopUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid shop update payload' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (data.businessName !== undefined) shop.businessName = data.businessName;
    if (data.contactName !== undefined) shop.contactName = data.contactName;
    if (data.phone !== undefined) shop.phone = data.phone;
    if (data.email !== undefined) shop.email = data.email;
    if (data.description !== undefined) shop.description = data.description;
    if (data.category !== undefined) shop.category = data.category;
    if (data.address !== undefined) shop.address = data.address;
    if (data.landmark !== undefined) shop.landmark = data.landmark;
    if (data.openingTime !== undefined) shop.openingTime = data.openingTime;
    if (data.closingTime !== undefined) shop.closingTime = data.closingTime;
    if (data.minOrderAmount !== undefined) shop.minOrderAmount = data.minOrderAmount;

    if (data.location) {
      const existingLoc =
        typeof (shop.location as any)?.toObject === 'function'
          ? (shop.location as any).toObject()
          : shop.location || {};
      shop.location = createLocation({
        ...existingLoc,
        ...data.location,
        landmark: data.landmark ?? data.location.landmark ?? existingLoc.landmark ?? '',
      });
    }

    await shop.save();

    if (session.role === 'ADMIN') {
      await AdminActionModel.create({
        adminId: session.userId,
        adminEmail: session.email,
        action: 'SHOP_DETAILS_UPDATED',
        targetType: 'SHOP',
        targetId: id,
        details: {
          shopName: shop.businessName,
          updatedFields: Object.keys(data),
        },
      });
    }

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(shop.toObject()),
    });
  } catch (err: any) {
    console.error('Update shop error:', err);
    return NextResponse.json({ error: 'Failed to update shop' }, { status: 500 });
  }
}
