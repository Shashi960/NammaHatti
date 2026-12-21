import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { UserModel } from '@/models/User';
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
    const newOwnerEmail = typeof body?.newOwnerEmail === 'string' ? body.newOwnerEmail.toLowerCase().trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const expectedReviewVersion = body?.expectedReviewVersion;

    if (!newOwnerEmail || !reason) {
      return NextResponse.json(
        { error: 'newOwnerEmail and a recorded reason are required for ownership transfer' },
        { status: 400 }
      );
    }

    await connectDB();
    const targetUser: any = await UserModel.findOne({ email: newOwnerEmail, status: 'ACTIVE' }).lean();
    if (!targetUser || targetUser.role === 'ADMIN' || (targetUser.roles || []).includes('ADMIN')) {
      return NextResponse.json(
        { error: 'Valid active non-admin user account required for ownership transfer' },
        { status: 400 }
      );
    }

    const filter: any = { _id: id };
    if (typeof expectedReviewVersion === 'number') {
      filter.reviewVersion = expectedReviewVersion;
    }

    const previousShop: any = await ShopModel.findById(id).lean();
    if (!previousShop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    const newOwnerId = targetUser._id.toString();
    const now = new Date();
    const updatedShop: any = await ShopModel.findOneAndUpdate(
      filter,
      {
        $set: { ownerId: newOwnerId, lastReviewedBy: session.userId, lastReviewedAt: now },
        $inc: { reviewVersion: 1 },
        $push: {
          verificationHistory: {
            status: 'OWNERSHIP_TRANSFERRED',
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: 'ADMIN',
            reason: `Transferred from ${previousShop.ownerId} to ${newOwnerId}: ${reason}`,
            createdAt: now,
          },
        },
      },
      { returnDocument: 'after' }
    ).lean();

    if (!updatedShop) {
      return NextResponse.json({ error: 'Optimistic concurrency conflict' }, { status: 409 });
    }

    await UserModel.updateOne({ _id: targetUser._id }, { $addToSet: { roles: 'SHOP' } });

    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'SHOP_OWNERSHIP_TRANSFERRED',
      targetType: 'SHOP',
      targetId: id,
      previousStatus: previousShop.verificationStatus,
      newStatus: updatedShop.verificationStatus,
      reason,
      changedFields: ['ownerId'],
      ipAddress: getClientIp(req),
      details: { previousOwnerId: previousShop.ownerId, newOwnerId, reason },
    });

    await Promise.all([
      notificationService.notify({
        userId: previousShop.ownerId,
        title: 'Store Ownership Transferred',
        message: `Ownership of "${updatedShop.businessName}" was transferred by platform administration.`,
        type: 'SYSTEM_ALERT',
        entityType: 'SHOP',
        entityId: id,
      }),
      notificationService.notify({
        userId: newOwnerId,
        title: 'Store Ownership Assigned',
        message: `You are now the registered owner of "${updatedShop.businessName}".`,
        type: 'SYSTEM_ALERT',
        entityType: 'SHOP',
        entityId: id,
      }),
    ]);

    return NextResponse.json({ success: true, shop: toOwnerOrAdminShopDTO(updatedShop) });
  } catch (err: any) {
    console.error('Ownership transfer error:', err);
    return NextResponse.json({ error: 'Failed to transfer shop ownership' }, { status: 500 });
  }
}
