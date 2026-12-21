import { decryptOtp } from './crypto';

function stringifyId(val: any): string {
  if (!val) return '';
  return typeof val === 'string' ? val : val.toString();
}

export function toPublicShopDTO(shop: any) {
  if (!shop) return null;
  return {
    _id: stringifyId(shop._id),
    businessName: shop.businessName,
    category: shop.category,
    description: shop.description || '',
    address: shop.address,
    landmark: shop.landmark || '',
    openingTime: shop.openingTime,
    closingTime: shop.closingTime,
    images: Array.isArray(shop.images) ? shop.images : [],
    verificationStatus: shop.verificationStatus,
    minOrderAmount: shop.minOrderAmount || 0,
    location: shop.location,
    rating: shop.rating ?? 4.5,
    reviewCount: shop.reviewCount ?? 0,
    distanceKm: shop.distanceKm ?? undefined,
    productCount: shop.productCount ?? undefined,
    createdAt: shop.createdAt,
  };
}

export function toOwnerOrAdminShopDTO(shop: any) {
  if (!shop) return null;
  return {
    ...toPublicShopDTO(shop),
    ownerId: shop.ownerId,
    contactName: shop.contactName,
    phone: shop.phone,
    email: shop.email,
    updatedAt: shop.updatedAt,
  };
}

export function toSafeUserDTO(user: any) {
  if (!user) return null;
  return {
    _id: stringifyId(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    status: user.status,
    shopId: user.shopId,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function resolveOrderOtpForAuthorizedRole(order: any): string | undefined {
  if (order.deliveryOtpEncrypted) {
    const dec = decryptOtp(order.deliveryOtpEncrypted);
    if (dec) return dec;
  }
  return order.deliveryOtp || undefined;
}

function stripSensitiveOrderFields(order: any) {
  const {
    deliveryOtp: _otp,
    deliveryOtpHash: _hash,
    deliveryOtpEncrypted: _enc,
    ...rest
  } = order;
  return {
    ...rest,
    _id: stringifyId(order._id),
  };
}

export function toCustomerOrderDTO(order: any) {
  const base = stripSensitiveOrderFields(order);
  return {
    ...base,
    deliveryOtp: resolveOrderOtpForAuthorizedRole(order),
  };
}

export function toAdminOrderDTO(order: any) {
  const base = stripSensitiveOrderFields(order);
  return {
    ...base,
    deliveryOtp: resolveOrderOtpForAuthorizedRole(order),
  };
}

export function toShopOrderDTO(order: any) {
  const base = stripSensitiveOrderFields(order);
  return {
    ...base,
    customerPhone: undefined,
  };
}

export function toTravellerOrderDTO(order: any) {
  const base = stripSensitiveOrderFields(order);
  const firstName = String(order.customerName || 'Customer').trim().split(/\s+/)[0];
  return {
    ...base,
    customerName: `${firstName} (Customer)`,
    customerPhone: undefined,
    platformFee: undefined,
  };
}
