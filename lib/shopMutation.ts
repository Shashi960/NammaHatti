import { NextResponse } from 'next/server';
import { AdminActionModel } from '@/models/AdminAction';
import { shopUpdateSchema } from '@/schemas/index';
import { createLocation } from '@/types/location';
import { UserSession } from '@/types/auth';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';
import { notificationService } from '@/services/NotificationService';

export function hasSignificantLocationChange(existingLoc: any, nextLoc: any): boolean {
  if (!nextLoc) return false;
  if (!existingLoc) return true;

  const latChanged =
    typeof nextLoc.latitude === 'number' &&
    Math.abs(nextLoc.latitude - Number(existingLoc.latitude || 0)) > 0.00001;
  const lngChanged =
    typeof nextLoc.longitude === 'number' &&
    Math.abs(nextLoc.longitude - Number(existingLoc.longitude || 0)) > 0.00001;
  const cityChanged =
    typeof nextLoc.city === 'string' &&
    nextLoc.city.trim() !== String(existingLoc.city || '').trim();
  const addressChanged =
    typeof nextLoc.formattedAddress === 'string' &&
    nextLoc.formattedAddress.trim() !== String(existingLoc.formattedAddress || '').trim();

  return latChanged || lngChanged || cityChanged || addressChanged;
}

export async function applySafeShopUpdate(opts: {
  shop: any;
  body: any;
  session: UserSession;
}): Promise<{ shopDto?: any; stagedPendingChanges?: boolean; errorResponse?: NextResponse }> {
  const { shop, body, session } = opts;
  const isAdmin = session.activeRole === 'ADMIN';

  // Non-admins can never mutate ownership or verificationStatus directly
  if (!isAdmin && body && (body.ownerId !== undefined || body.verificationStatus !== undefined)) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            'Forbidden: Ownership transfer and verification status transitions must be performed via authorized administrative workflows.',
        },
        { status: 403 }
      ),
    };
  }

  const parsed = shopUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return {
      errorResponse: NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid shop update payload' },
        { status: 400 }
      ),
    };
  }

  const data = parsed.data;
  const isVerifiedStagedWorkflow = !isAdmin && shop.verificationStatus === 'VERIFIED';
  let stagedPendingChanges = false;

  if (isVerifiedStagedWorkflow) {
    // Stage sensitive edits into pendingChanges while keeping currently approved live data intact
    const proposedFields: Record<string, any> = {};

    if (data.businessName !== undefined && data.businessName.trim() !== shop.businessName) {
      proposedFields.businessName = data.businessName.trim();
    }
    if (data.contactName !== undefined && data.contactName.trim() !== shop.contactName) {
      proposedFields.contactName = data.contactName.trim();
    }
    if (data.category !== undefined && data.category.trim() !== shop.category) {
      proposedFields.category = data.category.trim();
    }
    if (data.address !== undefined && data.address.trim() !== shop.address) {
      proposedFields.address = data.address.trim();
    }
    if (data.phone !== undefined && data.phone.trim() !== shop.phone) {
      proposedFields.phone = data.phone.trim();
    }
    if (data.email !== undefined && data.email.trim() !== shop.email) {
      proposedFields.email = data.email.trim();
    }
    if (
      data.businessRegistrationNumber !== undefined &&
      data.businessRegistrationNumber.trim() !== (shop.businessRegistrationNumber || '')
    ) {
      proposedFields.businessRegistrationNumber = data.businessRegistrationNumber.trim();
    }
    if (data.location && hasSignificantLocationChange(shop.location, data.location)) {
      const existingLoc =
        typeof shop.location?.toObject === 'function'
          ? shop.location.toObject()
          : shop.location || {};
      proposedFields.location = createLocation({
        ...existingLoc,
        ...data.location,
        landmark: data.landmark ?? data.location.landmark ?? existingLoc.landmark ?? '',
      });
    }

    if (Object.keys(proposedFields).length > 0) {
      stagedPendingChanges = true;
      const existingProposed = shop.pendingChanges?.proposedFields || {};
      shop.pendingChanges = {
        status: 'PENDING_REVIEW',
        proposedFields: { ...existingProposed, ...proposedFields },
        supportingEvidence: Array.isArray(body?.supportingEvidence)
          ? body.supportingEvidence.slice(0, 6)
          : shop.pendingChanges?.supportingEvidence || [],
        submissionNote:
          typeof body?.submissionNote === 'string'
            ? body.submissionNote.slice(0, 400)
            : shop.pendingChanges?.submissionNote || '',
        submittedAt: new Date(),
        submittedBy: session.userId,
      };
      shop.markModified('pendingChanges');
    }
  } else {
    // Unverified stores (DRAFT / PENDING_VERIFICATION / ADDITIONAL_INFORMATION_REQUIRED / REJECTED) or Admin edits
    if (data.businessName !== undefined) shop.businessName = data.businessName.trim();
    if (data.contactName !== undefined) shop.contactName = data.contactName.trim();
    if (data.category !== undefined) shop.category = data.category.trim();
    if (data.address !== undefined) shop.address = data.address.trim();
    if (data.phone !== undefined) {
      if (!isAdmin && data.phone.trim() !== shop.phone) {
        shop.contactVerified = false;
      }
      shop.phone = data.phone.trim();
    }
    if (data.email !== undefined) shop.email = data.email.trim();
    if (data.businessRegistrationNumber !== undefined) {
      shop.businessRegistrationNumber = data.businessRegistrationNumber.trim();
    }
    if (data.location) {
      const existingLoc =
        typeof shop.location?.toObject === 'function'
          ? shop.location.toObject()
          : shop.location || {};
      shop.location = createLocation({
        ...existingLoc,
        ...data.location,
        landmark: data.landmark ?? data.location.landmark ?? existingLoc.landmark ?? '',
      });
    }
  }

  // Operational fields safe to apply immediately
  if (data.description !== undefined) shop.description = data.description;
  if (data.landmark !== undefined) shop.landmark = data.landmark;
  if (data.openingTime !== undefined) shop.openingTime = data.openingTime;
  if (data.closingTime !== undefined) shop.closingTime = data.closingTime;
  if (data.minOrderAmount !== undefined) shop.minOrderAmount = data.minOrderAmount;
  if (data.images !== undefined) shop.images = data.images;
  if (Array.isArray(body?.verificationEvidenceImages)) {
    shop.verificationEvidenceImages = body.verificationEvidenceImages.slice(0, 6);
  }

  await shop.save();

  if (stagedPendingChanges) {
    await notificationService.notify({
      userId: shop.ownerId,
      title: 'Store Changes Submitted for Review',
      message: `Sensitive profile changes for "${shop.businessName}" have been staged for admin review. Your previously approved details stay live until approved.`,
      type: 'SYSTEM_ALERT',
      entityType: 'SHOP',
      entityId: shop._id.toString(),
    });
  }

  if (isAdmin) {
    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      actorRole: 'ADMIN',
      action: 'SHOP_DETAILS_UPDATED',
      targetType: 'SHOP',
      targetId: shop._id.toString(),
      changedFields: Object.keys(data),
      details: {
        shopName: shop.businessName,
        updatedFields: Object.keys(data),
      },
    });
  }

  return {
    shopDto: toOwnerOrAdminShopDTO(shop.toObject()),
    stagedPendingChanges,
  };
}
