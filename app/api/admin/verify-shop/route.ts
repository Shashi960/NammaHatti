import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { notificationService } from '@/services/NotificationService';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const body = await req.json();
    const { shopId, status, note } = body;

    if (!shopId || !['VERIFIED', 'REJECTED', 'SUSPENDED', 'PENDING'].includes(status)) {
      return NextResponse.json({ error: 'Valid shopId and status required' }, { status: 400 });
    }

    await connectDB();
    const shop = await ShopModel.findById(shopId);
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const previousStatus = shop.verificationStatus;
    shop.verificationStatus = status;
    await shop.save();

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      action: `SHOP_VERIFICATION_${status}`,
      targetType: 'SHOP',
      targetId: shopId,
      details: {
        previousStatus,
        newStatus: status,
        shopName: shop.businessName,
        note,
      },
    });

    await notificationService.notify({
      userId: shop.ownerId,
      title: `Shop Status Updated: ${status}`,
      message: `Your shop "${shop.businessName}" verification status is now ${status}. ${note || ''}`,
      type: 'SYSTEM_ALERT',
      entityType: 'SHOP',
      entityId: shopId,
    });

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(shop.toObject()),
    });
  } catch (err: any) {
    console.error('Verify shop error:', err);
    return NextResponse.json({ error: 'Failed to verify shop' }, { status: 500 });
  }
}
