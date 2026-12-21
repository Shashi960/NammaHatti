import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { ShopModel } from '@/models/Shop';
import { ConsentRecordModel, CURRENT_LEGAL_CONSENT_VERSION } from '@/models/ConsentRecord';
import { requireAuthenticatedRequest } from '@/lib/auth';
import { authorizeBusinessStoreAccess } from '@/lib/storeAuth';
import {
  getShopSubmissionChecklist,
  OWNER_SUBMITTABLE_FROM,
} from '@/lib/shopVerification';
import { getClientIp } from '@/lib/security';
import { notificationService } from '@/services/NotificationService';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuthenticatedRequest(req, ['SHOP']);
    if (auth.errorResponse) return auth.errorResponse;
    const session = auth.session;

    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    await connectDB();

    const storeCheck = await authorizeBusinessStoreAccess(req, session, {
      pathStoreId: id,
      body,
    });
    if (storeCheck.errorResponse) return storeCheck.errorResponse;

    if (body?.consentAccepted !== true) {
      return NextResponse.json(
        { error: 'Please accept the Draft Shop Agreement before submitting your store for verification.' },
        { status: 400 }
      );
    }

    const shop = await ShopModel.findById(id);
    if (!shop) {
      return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
    }

    if (!OWNER_SUBMITTABLE_FROM.includes(shop.verificationStatus)) {
      return NextResponse.json(
        {
          error: `Store in status ${shop.verificationStatus} cannot be submitted by owner`,
        },
        { status: 400 }
      );
    }

    const checklist = getShopSubmissionChecklist(shop);
    if (!checklist.ready) {
      return NextResponse.json(
        {
          error: `Complete required checklist fields before submitting: ${checklist.missingFields.join(', ')}`,
          checklist,
        },
        { status: 400 }
      );
    }

    const previousStatus = shop.verificationStatus;
    const note =
      typeof body?.responseNote === 'string' && body.responseNote.trim()
        ? body.responseNote.trim().slice(0, 500)
        : previousStatus === 'ADDITIONAL_INFORMATION_REQUIRED'
        ? 'Owner submitted requested information'
        : 'Owner submitted store for verification';

    const now = new Date();
    const updatedShop = await ShopModel.findOneAndUpdate(
      {
        _id: id,
        ownerId: session.userId,
        verificationStatus: previousStatus,
      },
      {
        $set: {
          verificationStatus: 'PENDING_VERIFICATION',
          submittedAt: now,
          consentVersion: CURRENT_LEGAL_CONSENT_VERSION,
          consentAcceptedAt: now,
          additionalInfoRequest: '',
        },
        $inc: {
          reviewVersion: 1,
          submissionAttempts: 1,
        },
        $push: {
          verificationHistory: {
            status: 'PENDING_VERIFICATION',
            actorId: session.userId,
            actorEmail: session.email,
            actorRole: session.activeRole,
            reason: note,
            createdAt: now,
          },
        },
      },
      { returnDocument: 'after' }
    ).lean();

    if (!updatedShop) {
      return NextResponse.json(
        { error: 'Concurrent modification detected. Please refresh and try submitting again.' },
        { status: 409 }
      );
    }

    await ConsentRecordModel.create({
      userId: session.userId,
      consentType: 'SHOP_SUBMISSION',
      consentVersion: CURRENT_LEGAL_CONSENT_VERSION,
      targetId: id,
      ipAddress: getClientIp(req),
      acceptedAt: now,
    });

    await notificationService.notify({
      userId: session.userId,
      title: 'Store Application Submitted',
      message: `"${(updatedShop as any).businessName}" has been submitted for verification.`,
      type: 'SYSTEM_ALERT',
      entityType: 'SHOP',
      entityId: id,
    });

    return NextResponse.json({
      success: true,
      shop: toOwnerOrAdminShopDTO(updatedShop),
    });
  } catch (err: any) {
    console.error('Submit store verification error:', err);
    return NextResponse.json({ error: 'Failed to submit store for verification' }, { status: 500 });
  }
}
