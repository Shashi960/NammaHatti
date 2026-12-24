import { decryptOtp, decryptScopedPin } from './crypto';
import { toPackageLabelDTO } from './packageLabels';
import {
  buildGoogleMapsMultiStopUrl,
  buildGoogleMapsNavigationUrl,
  quantizeApproximateCoord,
} from './navigation';
import { analyzeOrderCapacity } from './routeCorridor';

function stringifyId(val: any): string {
  if (!val) return '';
  return typeof val === 'string' ? val : val.toString();
}

export function toPublicShopDTO(shop: any) {
  if (!shop) return null;
  const reviewCount = typeof shop.reviewCount === 'number' ? shop.reviewCount : 0;
  const rating =
    typeof shop.rating === 'number' && reviewCount > 0 ? shop.rating : null;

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
    rating,
    reviewCount,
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
    businessRegistrationNumber: shop.businessRegistrationNumber || '',
    reviewVersion: shop.reviewVersion ?? 0,
    submissionAttempts: shop.submissionAttempts ?? 0,
    submittedAt: shop.submittedAt || null,
    lastReviewedBy: shop.lastReviewedBy || undefined,
    lastReviewedAt: shop.lastReviewedAt || null,
    decisionReason: shop.decisionReason || '',
    additionalInfoRequest: shop.additionalInfoRequest || '',
    contactVerified: Boolean(shop.contactVerified),
    contactVerifiedBy: shop.contactVerifiedBy || undefined,
    contactVerifiedAt: shop.contactVerifiedAt || null,
    contactVerificationMethod: shop.contactVerificationMethod || '',
    contactVerificationNote: shop.contactVerificationNote || '',
    verificationEvidenceImages: Array.isArray(shop.verificationEvidenceImages)
      ? shop.verificationEvidenceImages
      : [],
    pendingChanges: shop.pendingChanges || null,
    verificationHistory: Array.isArray(shop.verificationHistory)
      ? shop.verificationHistory
      : [],
    consentVersion: shop.consentVersion || '',
    consentAcceptedAt: shop.consentAcceptedAt || null,
    updatedAt: shop.updatedAt,
  };
}

export function toProductDTO(
  product: any,
  extras?: {
    shopName?: string;
    shopRating?: number | null;
    shop?: ReturnType<typeof toPublicShopDTO> | ReturnType<typeof toOwnerOrAdminShopDTO> | null;
    distanceKm?: number | null;
    reservedStock?: number;
  }
) {
  if (!product) return null;
  return {
    _id: stringifyId(product._id),
    shopId: product.shopId,
    name: product.name,
    nameEn: product.nameEn || product.name,
    nameKn: product.nameKn || '',
    brand: product.brand || '',
    description: product.description || '',
    descriptionEn: product.descriptionEn || product.description || '',
    descriptionKn: product.descriptionKn || '',
    searchAliases: Array.isArray(product.searchAliases) ? product.searchAliases : [],
    transliterationAliases: Array.isArray(product.transliterationAliases) ? product.transliterationAliases : [],
    variant: product.variant || '',
    barcode: product.barcode || '',
    masterProductId: product.masterProductId || '',
    lowStockThreshold: product.lowStockThreshold ?? 5,
    categoryId: product.categoryId,
    categoryName: product.categoryName,
    price: product.price,
    discountPrice: product.discountPrice ?? undefined,
    stock: product.stock,
    unit: product.unit || 'piece',
    sku: product.sku || '',
    images: Array.isArray(product.images) ? product.images : [],
    weightKg: product.weightKg ?? 0.5,
    dimensions: product.dimensions
      ? {
          lengthCm: Number(product.dimensions.lengthCm ?? 10),
          widthCm: Number(product.dimensions.widthCm ?? 10),
          heightCm: Number(product.dimensions.heightCm ?? 10),
        }
      : { lengthCm: 10, widthCm: 10, heightCm: 10 },
    availability: product.availability,
    isArchived: Boolean(product.isArchived),
    archivedAt: product.archivedAt || null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    ...(extras?.shopName !== undefined ? { shopName: extras.shopName } : {}),
    ...(extras?.shopRating !== undefined ? { shopRating: extras.shopRating } : {}),
    ...(extras?.shop !== undefined ? { shop: extras.shop } : {}),
    ...(extras?.distanceKm !== undefined ? { distanceKm: extras.distanceKm } : {}),
    ...(extras?.reservedStock !== undefined ? { reservedStock: extras.reservedStock } : {}),
  };
}

export function toSafeUserDTO(user: any) {
  if (!user) return null;
  const role = user.activeRole || user.role;
  const roles =
    Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role || role];
  return {
    _id: stringifyId(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role,
    activeRole: role,
    roles,
    status: user.status,
    shopId: user.shopId,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function toCategoryDTO(cat: any) {
  if (!cat) return null;
  return {
    _id: stringifyId(cat._id),
    name: cat.name,
    nameEn: cat.nameEn || cat.name,
    nameKn: cat.nameKn || '',
    slug: cat.slug,
    description: cat.description || '',
    iconName: cat.iconName || 'Package',
    imageUrl: cat.imageUrl || '',
    parentSlug: cat.parentSlug || null,
    displayOrder: typeof cat.displayOrder === 'number' ? cat.displayOrder : 100,
    searchAliases: Array.isArray(cat.searchAliases) ? cat.searchAliases : [],
    applicableTemplateIds: Array.isArray(cat.applicableTemplateIds) ? cat.applicableTemplateIds : [],
    attributeSchemaVersion: cat.attributeSchemaVersion || 1,
    isActive: Boolean(cat.isActive),
  };
}

export function toReviewDTO(review: any) {
  if (!review) return null;
  return {
    _id: stringifyId(review._id),
    orderId: review.orderId,
    authorId: review.authorId,
    authorName: review.authorName,
    authorRole: review.authorRole,
    targetType: review.targetType,
    targetId: review.targetId,
    rating: review.rating,
    comment: review.comment || '',
    createdAt: review.createdAt,
  };
}

export function toReportDTO(report: any) {
  if (!report) return null;
  return {
    _id: stringifyId(report._id),
    reportNumber: report.reportNumber,
    reporterId: report.reporterId,
    reporterName: report.reporterName,
    reporterRole: report.reporterRole,
    orderId: report.orderId || undefined,
    shopId: report.shopId || undefined,
    shopName: report.shopName || undefined,
    category: report.category,
    description: report.description,
    status: report.status,
    resolutionNote: report.resolutionNote || '',
    resolvedBy: report.resolvedBy || undefined,
    resolvedAt: report.resolvedAt || undefined,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  };
}

export function toNotificationDTO(notif: any) {
  if (!notif) return null;
  return {
    _id: stringifyId(notif._id),
    userId: notif.userId,
    title: notif.title,
    message: notif.message,
    type: notif.type,
    entityType: notif.entityType,
    entityId: notif.entityId,
    isRead: Boolean(notif.isRead),
    createdAt: notif.createdAt,
  };
}

export function toTravellerTripDTO(trip: any, options?: { includePhone?: boolean }) {
  if (!trip) return null;
  const maxPkg = trip.maxPackageCapacity ?? 5;
  const usedPkg = trip.currentPackageCount ?? 0;
  const maxWt = trip.maxWeightKg ?? 15;
  const usedWt = trip.currentWeightKg ?? 0;
  return {
    _id: stringifyId(trip._id),
    travellerId: trip.travellerId,
    travellerName: trip.travellerName,
    ...(options?.includePhone ? { travellerPhone: trip.travellerPhone || '' } : {}),
    origin: trip.origin,
    destination: trip.destination,
    travelDate: trip.travelDate,
    departureTime: trip.departureTime,
    estimatedArrivalTime: trip.estimatedArrivalTime,
    vehicleType: trip.vehicleType || 'TWO_WHEELER',
    maxPackageCapacity: maxPkg,
    currentPackageCount: usedPkg,
    remainingPackageCapacity: Math.max(0, maxPkg - usedPkg),
    maxWeightKg: maxWt,
    currentWeightKg: usedWt,
    remainingWeightKg: Math.max(0, Math.round((maxWt - usedWt) * 100) / 100),
    maxDetourKm: trip.maxDetourKm ?? 5,
    routeDistanceKm: trip.routeDistanceKm ?? null,
    routeDurationMinutes: trip.routeDurationMinutes ?? null,
    routeIsEstimate: trip.routeIsEstimate ?? true,
    status: trip.status,
    notes: trip.notes || '',
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
  };
}

export function toRoutePoolDTO(pool: any, ordersDto?: any[]) {
  if (!pool) return null;
  const stops = Array.isArray(pool.pickupStops)
    ? pool.pickupStops.map((s: any) => ({
        ...s,
        googleMapsNavigationUrl: buildGoogleMapsNavigationUrl(
          s?.location?.latitude,
          s?.location?.longitude
        ),
      }))
    : [];
  const vehicleMode = pool.vehicleType || 'TWO_WHEELER';
  return {
    _id: stringifyId(pool._id),
    poolCode: pool.poolCode,
    travellerTripId: pool.travellerTripId,
    travellerId: pool.travellerId,
    travellerName: pool.travellerName,
    origin: pool.origin,
    destination: pool.destination,
    destinationLocalityKey: pool.destinationLocalityKey || '',
    destinationLabel: pool.destinationLabel || pool.destination?.city || '',
    orderIds: Array.isArray(pool.orderIds) ? pool.orderIds : [],
    pickupStops: stops,
    packageCount: pool.packageCount,
    totalWeightKg: pool.totalWeightKg,
    status: pool.status,
    estimatedExtraTimeMinutes: pool.estimatedExtraTimeMinutes,
    estimatedRouteDistanceKm: pool.estimatedRouteDistanceKm ?? null,
    estimatedDetourKm: pool.estimatedDetourKm ?? null,
    routeIsEstimate: pool.routeIsEstimate ?? true,
    estimatedEarnings: pool.estimatedEarnings,
    googleMapsRouteUrl: buildGoogleMapsMultiStopUrl(
      pool.origin,
      stops.map((s: any) => s.location || {}),
      pool.destination,
      vehicleMode
    ),
    requiresAdminResolution: Boolean(pool.requiresAdminResolution),
    suspensionFlagReason: pool.suspensionFlagReason || '',
    acceptedAt: pool.acceptedAt,
    completedAt: pool.completedAt,
    createdAt: pool.createdAt,
    updatedAt: pool.updatedAt,
    ...(ordersDto !== undefined ? { orders: ordersDto } : {}),
  };
}

export function toPartnerProfileDTO(profile: any) {
  if (!profile) return null;
  return {
    _id: stringifyId(profile._id),
    partnerId: String(profile.partnerId || ''),
    verificationStatus: profile.verificationStatus || 'DRAFT',
    fullName: profile.fullName || '',
    email: profile.email || '',
    phone: profile.phone || '',
    profilePhotoUrl: profile.profilePhotoUrl || '',
    residentialAddress: profile.residentialAddress || '',
    vehicleType: profile.vehicleType || 'BICYCLE',
    requiresLicence: Boolean(profile.requiresLicence),
    hasValidDrivingLicenceDeclared: Boolean(profile.hasValidDrivingLicenceDeclared),
    hasVehicleEligibilityDeclared: Boolean(profile.hasVehicleEligibilityDeclared),
    maxPackageCapacity: profile.maxPackageCapacity ?? 5,
    maxWeightKg: profile.maxWeightKg ?? 15,
    preferredTravelAreas: Array.isArray(profile.preferredTravelAreas)
      ? profile.preferredTravelAreas
      : [],
    supportingEvidenceUrls: Array.isArray(profile.supportingEvidenceUrls)
      ? profile.supportingEvidenceUrls
      : [],
    age18PlusDeclared: Boolean(profile.age18PlusDeclared),
    age18PlusConfirmed: Boolean(profile.age18PlusConfirmed),
    ageConfirmedBy: profile.ageConfirmedBy || '',
    ageConfirmedAt: profile.ageConfirmedAt || null,
    identityChecked: Boolean(profile.identityChecked),
    identityCheckedBy: profile.identityCheckedBy || '',
    identityCheckedAt: profile.identityCheckedAt || null,
    identityCheckMethod: profile.identityCheckMethod || '',
    identityCheckNote: profile.identityCheckNote || '',
    contactVerified: Boolean(profile.contactVerified),
    contactVerifiedBy: profile.contactVerifiedBy || '',
    contactVerifiedAt: profile.contactVerifiedAt || null,
    contactVerificationMethod: profile.contactVerificationMethod || '',
    contactVerificationNote: profile.contactVerificationNote || '',
    drivingLicenceChecked: Boolean(profile.drivingLicenceChecked),
    vehicleDocsChecked: Boolean(profile.vehicleDocsChecked),
    vehicleCheckNote: profile.vehicleCheckNote || '',
    isDevelopmentMockVerification: Boolean(profile.isDevelopmentMockVerification),
    requiresManualLegacyReview: Boolean(profile.requiresManualLegacyReview),
    reviewVersion: profile.reviewVersion ?? 0,
    submissionAttempts: profile.submissionAttempts ?? 0,
    submittedAt: profile.submittedAt || null,
    lastReviewedBy: profile.lastReviewedBy || '',
    lastReviewedAt: profile.lastReviewedAt || null,
    decisionReason: profile.decisionReason || '',
    additionalInfoRequest: profile.additionalInfoRequest || '',
    consentVersion: profile.consentVersion || '',
    consentAcceptedAt: profile.consentAcceptedAt || null,
    verificationHistory: Array.isArray(profile.verificationHistory)
      ? profile.verificationHistory
      : [],
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export function toPartnerLocalityDTO(loc: any) {
  if (!loc) return null;
  return {
    _id: stringifyId(loc._id),
    partnerId: String(loc.partnerId || ''),
    localityName: loc.localityName || '',
    city: loc.city || '',
    district: loc.district || '',
    state: loc.state || '',
    postalCode: loc.postalCode || '',
    centroid: loc.centroid,
    radiusKm: loc.radiusKm ?? 5,
    verifiedAt: loc.verifiedAt || null,
    verifiedBy: loc.verifiedBy || '',
    verificationStatus: loc.verificationStatus || 'PENDING_VERIFICATION',
    reviewVersion: loc.reviewVersion ?? 0,
    pendingChange: loc.pendingChange || null,
    history: Array.isArray(loc.history) ? loc.history : [],
    createdAt: loc.createdAt,
    updatedAt: loc.updatedAt,
  };
}

export function toBusinessRulesDTO(rules: any) {
  if (!rules) return null;
  return {
    _id: stringifyId(rules._id),
    ruleVersion: rules.ruleVersion ?? 1,
    pricingBasis: rules.pricingBasis || 'PER_CHECKOUT_JOURNEY',
    distanceBasedPricingEnabled: Boolean(rules.distanceBasedPricingEnabled),
    standardDeliveryEnabled: rules.standardDeliveryEnabled ?? true,
    expressDeliveryEnabled: rules.expressDeliveryEnabled ?? true,
    urgentDeliveryEnabled: rules.urgentDeliveryEnabled ?? true,
    maxStandardDistanceKm: rules.maxStandardDistanceKm ?? 25,
    maxExpressDistanceKm: rules.maxExpressDistanceKm ?? 15,
    maxUrgentDistanceKm: rules.maxUrgentDistanceKm ?? 10,
    distanceSlabs: Array.isArray(rules.distanceSlabs) ? rules.distanceSlabs : [],
    baseDeliveryFee: rules.baseDeliveryFee,
    expressDeliveryFee: rules.expressDeliveryFee,
    urgentMinFee: rules.urgentMinFee ?? 50,
    urgentMaxFee: rules.urgentMaxFee ?? 100,
    urgentPerKmFee: rules.urgentPerKmFee ?? 10,
    urgentPartnerSharePercent: rules.urgentPartnerSharePercent ?? 85,
    distanceFreeKm: rules.distanceFreeKm ?? 5,
    distancePerExtraKmFee: rules.distancePerExtraKmFee ?? 5,
    weightFreeKg: rules.weightFreeKg ?? 3,
    weightPerExtraKgFee: rules.weightPerExtraKgFee ?? 5,
    platformCommissionPercent: rules.platformCommissionPercent,
    shopCommissionPercent: rules.shopCommissionPercent,
    travellerPayoutSharePercent: rules.travellerPayoutSharePercent,
    customerPlatformFee: rules.customerPlatformFee || {
      enabled: false,
      mode: 'FIXED',
      fixedPaise: 0,
      percent: 0,
      minPaise: 0,
      maxPaise: 0,
      description: 'Platform service fee',
    },
    additionalPickupFee: rules.additionalPickupFee || {
      enabled: false,
      feePerExtraPickupPaise: 0,
      maxAdditionalPickupPaise: 0,
      description: 'Additional shop pickup fee',
    },
    shopCommission: rules.shopCommission || {
      enabled: false,
      mode: 'PERCENT',
      defaultPercent: 0,
      defaultFixedPaise: 0,
      storeOverrides: [],
    },
    packagingFee: rules.packagingFee || {
      enabled: false,
      defaultFixedPaise: 0,
      shopOverrides: [],
      description: 'Packaging fee',
    },
    smallOrderFee: rules.smallOrderFee || {
      enabled: false,
      minSubtotalPaise: 0,
      feePaise: 0,
      description: 'Small-order fee',
    },
    additionalFees: Array.isArray(rules.additionalFees) ? rules.additionalFees : [],
    partnerCompensation: rules.partnerCompensation || {
      enabled: false,
      baseJourneyPayPaise: 2000,
      perDeliveryPayPaise: 500,
      additionalPickupPayPaise: 500,
      freeKmIncluded: 3,
      perKmPayPaise: 300,
      detourPerKmPayPaise: 400,
      freeKgIncluded: 5,
      perExtraKgPayPaise: 200,
      expressBonusPaise: 1000,
      urgentBasePayPaise: 4500,
      urgentPerKmPayPaise: 600,
    },
    firstOrderFreeDeliveryEnabled: rules.firstOrderFreeDeliveryEnabled ?? false,
    freeDeliveryAboveSubtotalEnabled: rules.freeDeliveryAboveSubtotalEnabled ?? false,
    freeDeliveryThresholdOperator: rules.freeDeliveryThresholdOperator || 'GT',
    freeDeliveryThresholdRupees: rules.freeDeliveryThresholdRupees ?? 100,
    expressPromoEnabled: Boolean(rules.expressPromoEnabled),
    urgentPromoEnabled: Boolean(rules.urgentPromoEnabled),
    maxPromoEligibleDistanceKm: rules.maxPromoEligibleDistanceKm ?? 0,
    maxPromoSubsidyPaise: rules.maxPromoSubsidyPaise ?? 0,
    maxPromoEligibleShopCount: rules.maxPromoEligibleShopCount ?? 0,
    dailyPromotionBudgetPaise: rules.dailyPromotionBudgetPaise ?? 0,
    dailyPromotionSpendPaise: rules.dailyPromotionSpendPaise ?? 0,
    dailyPromotionSpendDate: rules.dailyPromotionSpendDate || '',
    promotionBudgetRupees: rules.promotionBudgetRupees ?? 0,
    promotionSpendPaise: rules.promotionSpendPaise ?? 0,
    promotionValidFrom: rules.promotionValidFrom ?? null,
    promotionValidUntil: rules.promotionValidUntil ?? null,
    tipSuggestionsRupees: Array.isArray(rules.tipSuggestionsRupees)
      ? rules.tipSuggestionsRupees
      : [10, 20, 30, 50],
    maxOrderTotalPaise: rules.maxOrderTotalPaise ?? 10000000,
    settlementMinEligibleHours: rules.settlementMinEligibleHours ?? 0,
    partnerDefaultRadiusKm: rules.partnerDefaultRadiusKm,
    partnerMaxRadiusKm: rules.partnerMaxRadiusKm,
    orderMatchRadiusKm: rules.orderMatchRadiusKm,
    maxPackageCapacity: rules.maxPackageCapacity,
    maxRouteDistanceKm: rules.maxRouteDistanceKm,
    serviceableLocalitiesNote:
      rules.serviceableLocalitiesNote ||
      'Serviceable areas are dynamically determined by verified stores and approved partner residential localities.',
    enforceServiceableZones: Boolean(rules.enforceServiceableZones),
    serviceableZones: Array.isArray(rules.serviceableZones)
      ? rules.serviceableZones.map((z: any) => ({
          zoneId: String(z.zoneId || ''),
          name: String(z.name || ''),
          centerLat: Number(z.centerLat),
          centerLng: Number(z.centerLng),
          radiusKm: Number(z.radiusKm),
          isActive: z.isActive !== false,
        }))
      : [],
    shopOnboardingEnabled: rules.shopOnboardingEnabled ?? true,
    partnerOnboardingEnabled: rules.partnerOnboardingEnabled ?? true,
    customerOrderingEnabled: rules.customerOrderingEnabled ?? true,
    emergencyOrderingPause: Boolean(rules.emergencyOrderingPause),
    emergencyPauseMessage:
      rules.emergencyPauseMessage || 'Ordering is temporarily paused by platform operations.',
    maxActiveOrdersPerCustomer: rules.maxActiveOrdersPerCustomer ?? 20,
    maxActiveOrdersPerPartner: rules.maxActiveOrdersPerPartner ?? 15,
    supportEmail: rules.supportEmail || 'support@nammapete.local',
    supportPhone: rules.supportPhone || 'In-app Support Center',
    supportHours: rules.supportHours || '08:00 - 20:00 Local Time',
    updatedBy: rules.updatedBy || '',
    updatedAt: rules.updatedAt,
  };
}

export function toAdminActionDTO(log: any) {
  if (!log) return null;
  return {
    _id: stringifyId(log._id),
    adminId: log.adminId,
    adminEmail: log.adminEmail,
    actorRole: log.actorRole || 'ADMIN',
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    previousStatus: log.previousStatus || '',
    newStatus: log.newStatus || '',
    reason: log.reason || '',
    changedFields: Array.isArray(log.changedFields) ? log.changedFields : [],
    details: log.details,
    createdAt: log.createdAt,
  };
}

/**
 * Decrypts AES-256-GCM order OTP for authorized Customer display.
 * Legacy plaintext `order.deliveryOtp` read fallback removed in Phase 7 following Migration 007.
 */
export function resolveOrderOtpForAuthorizedRole(order: any): string | undefined {
  if (order.deliveryOtpEncrypted) {
    const dec = decryptOtp(order.deliveryOtpEncrypted);
    if (dec) return dec;
  }
  return undefined;
}

function stripSensitiveOrderFields(order: any) {
  const {
    deliveryOtp: _otp,
    deliveryOtpHash: _hash,
    deliveryOtpEncrypted: _enc,
    __v: _v,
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

/**
 * Admins never receive customer delivery PINs/OTPs or secret credentials.
 */
export function toAdminOrderDTO(order: any) {
  return stripSensitiveOrderFields(order);
}

export function toShopOrderDTO(order: any) {
  const base = stripSensitiveOrderFields(order);
  const loc = order.deliveryLocation || {};
  return {
    ...base,
    customerPhone: undefined,
    deliveryLocation: {
      city: loc.city || 'Customer Locality',
      district: loc.district || '',
      state: loc.state || '',
      country: loc.country || '',
      postalCode: loc.postalCode || '',
    },
  };
}

/**
 * Pre-assignment masked order summary for delivery partner opportunity discovery.
 * Strictly strips exact house address, landmark, phone numbers, exact customer coordinates,
 * customer full name, OTPs, and unrelated order metadata until assignment completes.
 */
export function toTravellerOrderSummaryDTO(
  order: any,
  extras?: {
    estimatedDetourKm?: number;
    lateralDeviationKm?: number;
    estimatedRoadDetourKm?: number | null;
    pickupDistanceFromOriginKm?: number;
    deliveryLocalityDistanceKm?: number;
    routeIsEstimate?: boolean;
  }
) {
  const cap = analyzeOrderCapacity(order);
  const loc = order.deliveryLocation || {};
  return {
    _id: stringifyId(order._id),
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus,
    deliveryType: order.deliveryType,
    isUrgentDedicated: Boolean(order.isUrgentDedicated || order.deliveryType === 'URGENT'),
    allowRoutePooling: order.deliveryType !== 'URGENT' && order.allowRoutePooling !== false,
    deliveryDeadlineAt: order.deliveryDeadlineAt || null,
    shopId: order.shopId,
    shopName: order.shopName,
    packageCount: cap.packageCount,
    totalWeightKg: cap.weightKg,
    missingCapacityInfo: !cap.valid,
    travellerEarnings: order.travellerEarnings ?? 0,
    createdAt: order.createdAt,
    items: (Array.isArray(order.items) ? order.items : []).map((it: any) => ({
      name: it.name,
      quantity: it.quantity,
      unit: it.unit || 'piece',
      weightKg: it.weightKg ?? null,
    })),
    deliveryArea: {
      city: loc.city || 'Destination Area',
      district: loc.district || '',
      state: loc.state || '',
      postalCode: loc.postalCode || '',
      approximateLat: quantizeApproximateCoord(loc.latitude),
      approximateLng: quantizeApproximateCoord(loc.longitude),
    },
    ...(extras?.estimatedDetourKm !== undefined ? { estimatedDetourKm: extras.estimatedDetourKm } : {}),
    ...(extras?.lateralDeviationKm !== undefined ? { lateralDeviationKm: extras.lateralDeviationKm } : {}),
    ...(extras?.estimatedRoadDetourKm !== undefined
      ? { estimatedRoadDetourKm: extras.estimatedRoadDetourKm }
      : {}),
    ...(extras?.pickupDistanceFromOriginKm !== undefined
      ? { pickupDistanceFromOriginKm: extras.pickupDistanceFromOriginKm }
      : {}),
    ...(extras?.deliveryLocalityDistanceKm !== undefined
      ? { deliveryLocalityDistanceKm: extras.deliveryLocalityDistanceKm }
      : {}),
    ...(extras?.routeIsEstimate !== undefined ? { routeIsEstimate: extras.routeIsEstimate } : {}),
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
    shopNavigationUrl: buildGoogleMapsNavigationUrl(
      order?.shopLocation?.latitude,
      order?.shopLocation?.longitude
    ),
    navigationUrl: buildGoogleMapsNavigationUrl(
      order?.deliveryLocation?.latitude,
      order?.deliveryLocation?.longitude
    ),
  };
}

export function toCustodyEventDTO(evt: any) {
  if (!evt) return null;
  return {
    eventId: evt.eventId,
    packageId: evt.packageId,
    orderId: evt.orderId,
    orderReference: evt.orderReference,
    checkoutCode: evt.checkoutCode || '',
    previousState: evt.previousState,
    newState: evt.newState,
    actorId: evt.actorId,
    actorRole: evt.actorRole,
    assignmentId: evt.assignmentId || '',
    verificationMethod: evt.verificationMethod,
    reason: evt.reason || '',
    timestamp: evt.timestamp,
  };
}

function basePackageDTO(pkg: any, events: any[] = []) {
  return {
    _id: stringifyId(pkg._id),
    packageId: pkg.packageId,
    checkoutSessionId: pkg.checkoutSessionId,
    checkoutCode: pkg.checkoutCode,
    orderId: pkg.orderId,
    shopOrderCode: pkg.shopOrderCode,
    orderNumber: pkg.orderNumber,
    sequenceNumber: pkg.sequenceNumber,
    totalOrderPackages: pkg.totalOrderPackages,
    shopId: pkg.shopId,
    shopName: pkg.shopName,
    destinationLocality: pkg.destinationLocality || {
      city: 'Destination Area',
      district: '',
      state: '',
      postalCode: '',
    },
    assignedPartnerId: pkg.assignedPartnerId || undefined,
    assignedPartnerName: pkg.assignedPartnerName || undefined,
    routePoolId: pkg.routePoolId || undefined,
    weightKg: pkg.weightKg,
    custodyState: pkg.custodyState,
    itemSummary: Array.isArray(pkg.itemSummary) ? pkg.itemSummary : [],
    exceptionReason: pkg.exceptionReason || '',
    packedAt: pkg.packedAt || null,
    readyAt: pkg.readyAt || null,
    assignedAt: pkg.assignedAt || null,
    pickedUpAt: pkg.pickedUpAt || null,
    outForDeliveryAt: pkg.outForDeliveryAt || null,
    deliveredAt: pkg.deliveredAt || null,
    pickupPinVerified: Boolean(pkg.pickupPinVerifiedAt),
    deliveryPinVerified: Boolean(pkg.deliveryPinVerifiedAt),
    custodyEvents: events.map((e) => toCustodyEventDTO(e)),
  };
}

/**
 * Customer view: reveals Delivery PIN (when active), NEVER Pickup PINs or hashes.
 */
export function toCustomerPackageDTO(pkg: any, events: any[] = []) {
  const canRevealDeliveryPin =
    Boolean(pkg.deliveryPinEncrypted) &&
    !pkg.deliveryPinVerifiedAt &&
    !['DELIVERED', 'RETURNED_TO_SHOP', 'ADMIN_RESOLVED'].includes(pkg.custodyState);
  return {
    ...basePackageDTO(pkg, events),
    deliveryPin: canRevealDeliveryPin
      ? decryptScopedPin('DELIVERY', pkg.deliveryPinEncrypted) || undefined
      : undefined,
    deliveryPinExpiresAt: pkg.deliveryPinExpiresAt || null,
  };
}

/**
 * Shop Owner view: includes printable label data (QR payload has opaque ID only),
 * NEVER reveals expected Pickup PIN, Delivery PIN, hashes, customer phone, or street address.
 */
export function toShopPackageDTO(pkg: any, events: any[] = []) {
  return {
    ...basePackageDTO(pkg, events),
    label: toPackageLabelDTO(pkg),
  };
}

/**
 * Delivery Partner view: reveals Pickup PIN ONLY to the currently assigned operational partner
 * while the package is in ASSIGNED state awaiting pickup. NEVER exposes Delivery PIN.
 */
export function toPartnerPackageDTO(
  pkg: any,
  events: any[] = [],
  options: { currentPartnerId?: string; includePickupPin?: boolean } = {}
) {
  const canRevealPickupPin =
    Boolean(options.includePickupPin) &&
    Boolean(options.currentPartnerId) &&
    pkg.assignedPartnerId === options.currentPartnerId &&
    pkg.custodyState === 'ASSIGNED' &&
    !pkg.pickupPinVerifiedAt &&
    Boolean(pkg.pickupPinEncrypted);

  return {
    ...basePackageDTO(pkg, events),
    pickupPin: canRevealPickupPin
      ? decryptScopedPin('PICKUP', pkg.pickupPinEncrypted) || undefined
      : undefined,
    pickupPinExpiresAt: pkg.pickupPinExpiresAt || null,
    label: toPackageLabelDTO(pkg),
  };
}

/**
 * Admin view: full custody history & attempt metadata, STRICTLY zero raw Pickup/Delivery PINs,
 * hashes, or assignment nonces (`AGENTS.md` Admin Privacy non-negotiable).
 */
export function toAdminPackageDTO(pkg: any, events: any[] = []) {
  return {
    ...basePackageDTO(pkg, events),
    pickupPinAttempts: pkg.pickupPinAttempts ?? 0,
    pickupPinMaxAttempts: pkg.pickupPinMaxAttempts ?? 5,
    pickupPinLockedUntil: pkg.pickupPinLockedUntil || null,
    pickupPinVerifiedAt: pkg.pickupPinVerifiedAt || null,
    pickupPinExpiresAt: pkg.pickupPinExpiresAt || null,
    deliveryPinAttempts: pkg.deliveryPinAttempts ?? 0,
    deliveryPinMaxAttempts: pkg.deliveryPinMaxAttempts ?? 5,
    deliveryPinLockedUntil: pkg.deliveryPinLockedUntil || null,
    deliveryPinVerifiedAt: pkg.deliveryPinVerifiedAt || null,
    deliveryPinExpiresAt: pkg.deliveryPinExpiresAt || null,
    label: toPackageLabelDTO(pkg),
  };
}

export function toRecurringCommuteDTO(doc: any) {
  if (!doc) return null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const computedStatus =
    doc.status === 'ACTIVE' && doc.endDate && doc.endDate < todayStr ? 'EXPIRED' : doc.status;
  return {
    _id: stringifyId(doc._id),
    partnerId: doc.partnerId,
    partnerName: doc.partnerName || '',
    title: doc.title || '',
    origin: doc.origin,
    destination: doc.destination,
    routeGeometryPoints: Array.isArray(doc.routeGeometryPoints) ? doc.routeGeometryPoints : [],
    routeDistanceKm: doc.routeDistanceKm ?? null,
    routeDurationMinutes: doc.routeDurationMinutes ?? null,
    routeIsEstimate: doc.routeIsEstimate ?? true,
    weekdays: Array.isArray(doc.weekdays) ? doc.weekdays : [],
    departureTime: doc.departureTime,
    estimatedArrivalTime: doc.estimatedArrivalTime,
    vehicleType: doc.vehicleType || 'TWO_WHEELER',
    maxPackageCapacity: doc.maxPackageCapacity,
    maxWeightKg: doc.maxWeightKg,
    maxDetourKm: doc.maxDetourKm,
    startDate: doc.startDate,
    endDate: doc.endDate,
    status: computedStatus,
    autoAcceptEnabled: false,
    lastActivatedDate: doc.lastActivatedDate || '',
    activatedTripsCount: doc.activatedTripsCount || 0,
    notes: doc.notes || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Privacy-safe Product Request DTO.
 * Shops NEVER see customerId, customer phone, customer email, or exact residential street address.
 */
export function toProductRequestDTO(
  doc: any,
  viewer: { role: 'CUSTOMER' | 'SHOP' | 'ADMIN'; shopId?: string }
) {
  if (!doc) return null;
  const now = Date.now();
  const isExpired =
    doc.status === 'OPEN' && doc.expiresAt && new Date(doc.expiresAt).getTime() <= now;
  const effectiveStatus = isExpired ? 'EXPIRED' : doc.status;

  const rawOffers: any[] = Array.isArray(doc.offers) ? doc.offers : [];
  const visibleOffers =
    viewer.role === 'SHOP' && viewer.shopId
      ? rawOffers.filter((o) => o.shopId === viewer.shopId)
      : rawOffers;

  const offers = visibleOffers.map((o) => {
    const offerExpired =
      o.status === 'ACTIVE' && o.expiresAt && new Date(o.expiresAt).getTime() <= now;
    return {
      offerId: o.offerId,
      shopId: o.shopId,
      shopName: o.shopName,
      availability: o.availability,
      confirmedPricePaise: o.confirmedPricePaise,
      confirmedPriceRupees: Number((o.confirmedPricePaise / 100).toFixed(2)),
      availableQuantity: o.availableQuantity,
      prepTimeMinutes: o.prepTimeMinutes,
      note: o.note || '',
      expiresAt: o.expiresAt,
      status: offerExpired ? 'EXPIRED' : o.status,
      linkedProductId: o.linkedProductId || '',
      createdAt: o.createdAt,
    };
  });

  return {
    _id: stringifyId(doc._id),
    ...(viewer.role === 'CUSTOMER' || viewer.role === 'ADMIN'
      ? { customerId: doc.customerId }
      : {}),
    customerLocality: doc.customerLocality,
    productName: doc.productName,
    category: doc.category,
    requiredQuantity: doc.requiredQuantity,
    unit: doc.unit || 'unit',
    brand: doc.brand || '',
    referenceImageUrl: doc.referenceImageUrl || '',
    description: doc.description || '',
    status: effectiveStatus,
    expiresAt: doc.expiresAt,
    selectedOfferId: doc.selectedOfferId || '',
    reportCount: viewer.role === 'ADMIN' ? doc.reportCount || 0 : undefined,
    offersCount: rawOffers.length,
    offers,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
