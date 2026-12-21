import { ShopVerificationStatus } from '@/types/shop';

/**
 * Single source of truth for public store visibility across public listings,
 * product search, checkout validation, and delivery pool matching.
 */
export const PUBLIC_VERIFIED_SHOP_FILTER = { verificationStatus: 'VERIFIED' } as const;

export function isStorePubliclyOrderable(
  shop: { verificationStatus?: string } | null | undefined
): boolean {
  return Boolean(shop && shop.verificationStatus === 'VERIFIED');
}

export const ALL_SHOP_STATUSES: readonly ShopVerificationStatus[] = [
  'DRAFT',
  'PENDING_VERIFICATION',
  'UNDER_REVIEW',
  'ADDITIONAL_INFORMATION_REQUIRED',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
];

export const OWNER_SUBMITTABLE_FROM: readonly ShopVerificationStatus[] = [
  'DRAFT',
  'ADDITIONAL_INFORMATION_REQUIRED',
  'REJECTED',
];

export const ADMIN_ALLOWED_SHOP_TRANSITIONS: Record<
  ShopVerificationStatus,
  readonly ShopVerificationStatus[]
> = {
  DRAFT: ['UNDER_REVIEW', 'VERIFIED', 'REJECTED'],
  PENDING_VERIFICATION: [
    'UNDER_REVIEW',
    'ADDITIONAL_INFORMATION_REQUIRED',
    'VERIFIED',
    'REJECTED',
    'SUSPENDED',
  ],
  UNDER_REVIEW: ['ADDITIONAL_INFORMATION_REQUIRED', 'VERIFIED', 'REJECTED', 'SUSPENDED'],
  ADDITIONAL_INFORMATION_REQUIRED: ['UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'SUSPENDED'],
  VERIFIED: ['SUSPENDED'],
  REJECTED: ['UNDER_REVIEW', 'VERIFIED'],
  SUSPENDED: ['VERIFIED'],
};

export function validateAdminShopTransition(
  currentStatus: string,
  nextStatus: ShopVerificationStatus
): { valid: boolean; error?: string } {
  // Normalize pre-Phase-4 'PENDING' seamlessly in memory if encountered before migration
  const normalizedCurrent = (
    currentStatus === 'PENDING' ? 'PENDING_VERIFICATION' : currentStatus
  ) as ShopVerificationStatus;

  const allowed = ADMIN_ALLOWED_SHOP_TRANSITIONS[normalizedCurrent];
  if (!allowed || !allowed.includes(nextStatus)) {
    return {
      valid: false,
      error: `Invalid store status transition from ${normalizedCurrent} to ${nextStatus}`,
    };
  }
  return { valid: true };
}

export function doesAdminTransitionRequireReason(
  currentStatus: string,
  nextStatus: ShopVerificationStatus
): boolean {
  if (
    nextStatus === 'REJECTED' ||
    nextStatus === 'SUSPENDED' ||
    nextStatus === 'ADDITIONAL_INFORMATION_REQUIRED'
  ) {
    return true;
  }
  // Restoring a suspended store explicitly requires a recorded reason
  if (currentStatus === 'SUSPENDED' && nextStatus === 'VERIFIED') {
    return true;
  }
  return false;
}

export interface ShopChecklistResult {
  ready: boolean;
  missingFields: string[];
  items: Array<{ key: string; label: string; complete: boolean }>;
}

export function getShopSubmissionChecklist(shop: any): ShopChecklistResult {
  const hasName = Boolean(shop?.businessName && String(shop.businessName).trim().length >= 2);
  const hasCategory = Boolean(shop?.category && String(shop.category).trim().length >= 1);
  const hasContactName = Boolean(shop?.contactName && String(shop.contactName).trim().length >= 2);
  const hasPhone = Boolean(shop?.phone && String(shop.phone).trim().length >= 8);
  const hasEmail = Boolean(shop?.email && String(shop.email).includes('@'));
  const hasAddress = Boolean(shop?.address && String(shop.address).trim().length >= 3);
  const hasCoords =
    typeof shop?.location?.latitude === 'number' &&
    typeof shop?.location?.longitude === 'number' &&
    Boolean(shop?.location?.city && String(shop.location.city).trim().length >= 1);

  const items = [
    { key: 'businessName', label: 'Business Name', complete: hasName },
    { key: 'category', label: 'Business Category', complete: hasCategory },
    {
      key: 'contact',
      label: 'Owner Contact Name, Phone & Email',
      complete: hasContactName && hasPhone && hasEmail,
    },
    { key: 'address', label: 'Physical Street Address', complete: hasAddress },
    { key: 'location', label: 'Locality & Map Coordinates', complete: hasCoords },
  ];

  const missingFields = items.filter((i) => !i.complete).map((i) => i.label);
  return {
    ready: missingFields.length === 0,
    missingFields,
    items,
  };
}
