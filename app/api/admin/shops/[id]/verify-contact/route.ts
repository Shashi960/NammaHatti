import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { AdminActionModel } from '@/models/AdminAction';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { getClientIp } from '@/lib/security';
import { notificationService } from '@/services/NotificationService';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const method = body?.method;
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 500) : '';
    const expectedReviewVersion = body?.expectedReviewVersion;

    if (method !== 'PHONE_CALL' && method !== 'IN_PERSON_VISIT') {
      return NextResponse.json(
        { error: 'method must be PHONE_CALL or IN_PERSON_VISIT' },
        { status: 400 }
      );
    }

    await connectDB();
    const filter: any = { _id: id };
    if (typeof expectedReviewVersion === 'number') {
      filter.reviewVersion = expectedReviewVersion;
    }

    const now = new Date();
    const updatedShop = await ShopModel.findOneAndUpdate(
      filter,
      {
        $set: {
          contactVerified: true,
          contactVerifiedBy: session.userId,
          contactVerifiedAt: now,
          contactVerificationMethod: method,
          contactVerificationNote: note,
        },
        $inc: { reviewVersion: 1 },
        $push: {
          verificationHistory: {
            status: 'CONTACT_VERIFIED',
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: 'ADMIN',
            reason: `Contact verified via ${method}${note ? `: ${note}` : ''}`,
            createdAt: now,
          },
        },
      },
      { returnDocument: 'after' }
    ).lean() as any;

    if (!updatedShop) {
      const exists = await ShopModel.exists({ _id: id });
      return NextResponse.json(
        { error: exists ? 'Optimistic concurrency conflict. Refresh and retry.' : 'Shop not found' },
        { status: exists ? 409 : 404 }
      );
    }

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'SHOP_CONTACT_VERIFIED',
      targetType: 'SHOP',
      targetId: id,
      previousStatus: updatedShop.verificationStatus,
      newStatus: updatedShop.verificationStatus,
      reason: note || `Manual contact verified via ${method}`,
      changedFields: ['contactVerified', 'contactVerificationMethod'],
      ipAddress: getClientIp(req),
      details: {
        method,
        note,
        phone: updatedShop.phone,
        shopName: updatedShop.businessName,
      },
    });

    await notificationService.notify({
      userId: updatedShop.ownerId,
      title: 'Store Contact Number Verified',
      message: `Your contact number for "${updatedShop.businessName}" was manually verified via ${method.replace(/_/g, ' ').toLowerCase()}.`,
      type: 'SYSTEM_ALERT',
      entityType: 'SHOP',
      entityId: id,
    });

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(updatedShop),
    });
  } catch (err: any) {
    console.error('Verify shop contact error:', err);
    return NextResponse.json({ error: 'Failed to record manual contact verification' }, { status: 500 });
  }
}
