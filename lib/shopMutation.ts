import { NextResponse } from 'next/server';
import { AdminActionModel } from '@/models/AdminAction';
import { shopUpdateSchema } from '@/schemas/index';
import { createLocation } from '@/types/location';
import { UserSession } from '@/types/auth';
import { toOwnerOrAdminShopDTO } from '@/lib/dto';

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
}): Promise<{ shopDto?: any; errorResponse?: NextResponse }> {
  const { shop, body, session } = opts;
  const isAdmin = session.activeRole === 'ADMIN';

  // Non-admins can never reassign ownership or mutate verificationStatus
  if (!isAdmin && body && (body.ownerId !== undefined || body.verificationStatus !== undefined)) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            'Forbidden: Ownership and verification status can only be managed by platform administration.',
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
  const isVerifiedLock = !isAdmin && shop.verificationStatus === 'VERIFIED';

  if (isVerifiedLock) {
    const restrictedAttempts: string[] = [];
    if (data.businessName !== undefined && data.businessName.trim() !== shop.businessName) {
      restrictedAttempts.push('businessName');
    }
    if (data.contactName !== undefined && data.contactName.trim() !== shop.contactName) {
      restrictedAttempts.push('contactName');
    }
    if (data.category !== undefined && data.category.trim() !== shop.category) {
      restrictedAttempts.push('category');
    }
    if (data.address !== undefined && data.address.trim() !== shop.address) {
      restrictedAttempts.push('address');
    }
    if (
      data.businessRegistrationNumber !== undefined &&
      data.businessRegistrationNumber.trim() !== (shop.businessRegistrationNumber || '')
    ) {
      restrictedAttempts.push('businessRegistrationNumber');
    }
    if (data.location && hasSignificantLocationChange(shop.location, data.location)) {
      restrictedAttempts.push('location');
    }

    if (restrictedAttempts.length > 0) {
      return {
        errorResponse: NextResponse.json(
          {
            error: `Sensitive approved store details (${restrictedAttempts.join(', ')}) are locked until admin change requests are available. Please contact WayBasket Support to request changes.`,
            lockedFields: restrictedAttempts,
          },
          { status: 403 }
        ),
      };
    }
  }

  if (!isVerifiedLock) {
    if (data.businessName !== undefined) shop.businessName = data.businessName.trim();
    if (data.contactName !== undefined) shop.contactName = data.contactName.trim();
    if (data.category !== undefined) shop.category = data.category.trim();
    if (data.address !== undefined) shop.address = data.address.trim();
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

  // Operational fields allowed even on verified stores
  if (data.phone !== undefined) shop.phone = data.phone.trim();
  if (data.email !== undefined) shop.email = data.email.trim();
  if (data.description !== undefined) shop.description = data.description;
  if (data.landmark !== undefined) shop.landmark = data.landmark;
  if (data.openingTime !== undefined) shop.openingTime = data.openingTime;
  if (data.closingTime !== undefined) shop.closingTime = data.closingTime;
  if (data.minOrderAmount !== undefined) shop.minOrderAmount = data.minOrderAmount;
  if (data.images !== undefined) shop.images = data.images;

  await shop.save();

  if (isAdmin) {
    await AdminActionModel.create({
      adminId: session.userId,
      adminEmail: session.email,
      action: 'SHOP_DETAILS_UPDATED',
      targetType: 'SHOP',
      targetId: shop._id.toString(),
      details: {
        shopName: shop.businessName,
        updatedFields: Object.keys(data),
      },
    });
  }

  return {
    shopDto: toOwnerOrAdminShopDTO(shop.toObject()),
  };
}
