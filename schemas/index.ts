import { z } from 'zod';

export const locationInputSchema = z.object({
  locationId: z.string().optional(),
  placeId: z.string().optional().default(''),
  formattedAddress: z.string().min(3, 'Address is required'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  city: z.string().min(1, 'City/Locality is required'),
  district: z.string().optional().default(''),
  state: z.string().optional().default(''),
  country: z.string().optional().default('DemoCountry'),
  postalCode: z.string().optional().default('000000'),
  landmark: z.string().optional().default(''),
}).refine(
  (v) => Number.isFinite(v.latitude) && Number.isFinite(v.longitude) && !(v.latitude === 0 && v.longitude === 0),
  { message: 'Valid delivery map coordinates are required' }
);

export const shopRegisterSchema = z.object({
  businessName: z.string().min(2, 'Business name is required'),
  businessNameKn: z.string().max(160).optional().default(''),
  contactName: z.string().min(2, 'Contact name is required'),
  phone: z.string().min(8, 'Phone number is required'),
  email: z.string().email('Invalid email address'),
  category: z.string().min(1, 'Category is required'),
  description: z.string().optional().default(''),
  address: z.string().min(3, 'Address is required'),
  landmark: z.string().optional().default(''),
  openingTime: z.string().default('08:00'),
  closingTime: z.string().default('21:00'),
  minOrderAmount: z.number().min(0).default(0),
  businessRegistrationNumber: z.string().max(64).optional().default(''),
  images: z.array(z.string().max(500)).max(8).optional().default([]),
  location: locationInputSchema,
});

export const RESTRICTED_VERIFIED_SHOP_FIELDS = [
  'ownerId',
  'businessName',
  'contactName',
  'category',
  'address',
  'location',
  'businessRegistrationNumber',
] as const;

export const productDimensionsSchema = z.object({
  lengthCm: z.number().min(0.1).max(500).default(10),
  widthCm: z.number().min(0.1).max(500).default(10),
  heightCm: z.number().min(0.1).max(500).default(10),
});

export const productSchema = z.object({
  storeId: z.string().optional(),
  shopId: z.string().optional(),
  name: z.string().min(2, 'Product name is required'),
  brand: z.string().max(120).optional().default(''),
  description: z.string().optional().default(''),
  categoryId: z.string().min(1, 'Category is required'),
  categoryName: z.string().min(1, 'Category name is required'),
  price: z.number().min(0.01, 'Price must be positive'),
  discountPrice: z.number().min(0).optional(),
  stock: z.number().int().min(0, 'Stock cannot be negative'),
  unit: z.string().default('piece'),
  sku: z.string().optional().default(''),
  images: z.array(z.string().max(500)).max(8).default([]),
  weightKg: z.number().min(0.01).default(0.5),
  dimensions: productDimensionsSchema.optional(),
  availability: z.enum(['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK', 'UNAVAILABLE']).default('IN_STOCK'),
  isArchived: z.boolean().optional(),
  nameEn: z.string().max(160).optional(),
  nameKn: z.string().max(160).optional(),
  descriptionEn: z.string().max(2000).optional(),
  descriptionKn: z.string().max(2000).optional(),
  searchAliases: z.array(z.string().max(80)).max(20).optional(),
  transliterationAliases: z.array(z.string().max(80)).max(20).optional(),
  variant: z.string().max(80).optional(),
  barcode: z.string().max(64).optional(),
  masterProductId: z.string().max(64).optional(),
  lowStockThreshold: z.number().int().min(0).max(1000).optional(),
});

export const travellerTripSchema = z.object({
  origin: locationInputSchema,
  destination: locationInputSchema,
  travelDate: z.string().min(10, 'Date format YYYY-MM-DD required'),
  departureTime: z.string().min(4, 'Departure time required'),
  estimatedArrivalTime: z.string().min(4, 'Estimated arrival required'),
  vehicleType: z
    .enum(['WALKING', 'BICYCLE', 'TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER'])
    .optional()
    .default('TWO_WHEELER'),
  maxPackageCapacity: z.number().int().min(1).max(20).default(5),
  maxWeightKg: z.number().min(1).max(50).default(15),
  maxDetourKm: z.number().min(0.5).max(30).optional().default(5),
  notes: z.string().optional().default(''),
});

export const productUpdateSchema = productSchema.partial();

export const shopUpdateSchema = shopRegisterSchema.partial();

export const localityChangeRequestSchema = z.object({
  localityName: z.string().min(2, 'Locality name is required'),
  city: z.string().min(1, 'City is required'),
  district: z.string().optional().default(''),
  state: z.string().optional().default(''),
  postalCode: z.string().optional().default('000000'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusKm: z.number().min(1).max(7).default(5),
  reason: z.string().optional().default('Partner requested locality verification'),
  supportingEvidenceUrls: z.array(z.string().max(300)).max(6).optional().default([]),
});

export const FORBIDDEN_PARTNER_SENSITIVE_KEYS = [
  'aadhaar',
  'aadhaarNumber',
  'aadhar',
  'aadharNumber',
  'pan',
  'panNumber',
  'drivingLicenceNumber',
  'drivingLicenseNumber',
  'licenceNumber',
  'licenseNumber',
  'dlNumber',
  'vehicleRegistrationNumber',
  'registrationNumber',
  'rcNumber',
  'dob',
  'dateOfBirth',
  'emergencyContact',
  'emergencyContactName',
  'emergencyContactPhone',
  'identityDocumentImage',
  'identityDocumentUrl',
  'aadhaarImage',
  'aadhaarImageUrl',
  'panImage',
  'dlImage',
  'vehiclePhoto',
  'vehiclePhotoUrl',
  'numberPlate',
  'licencePlate',
  'licensePlate',
  'idScreenshot',
  'videoRecordingUrl',
  'videoCheckRecording',
] as const;

export function findDisallowedSensitivePatterns(text: string | undefined | null): string | null {
  if (!text || typeof text !== 'string') return null;
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) {
    return '12-digit identity number pattern (e.g. Aadhaar) is not permitted';
  }
  if (/\b[A-Z]{5}\d{4}[A-Z]\b/i.test(text)) {
    return 'PAN format identifier is not permitted';
  }
  return null;
}

export function findForbiddenPartnerFields(payload: Record<string, unknown> | null | undefined): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const lowerForbidden = new Set(FORBIDDEN_PARTNER_SENSITIVE_KEYS.map((k) => k.toLowerCase()));
  const found: string[] = [];
  for (const key of Object.keys(payload)) {
    const val = payload[key];
    if (lowerForbidden.has(key.toLowerCase()) && val !== undefined && val !== null && val !== '') {
      found.push(key);
    }
  }
  return found;
}

export const partnerApplicationSchema = z.object({
  fullName: z.string().min(2, 'Full name is required').max(120).optional().default(''),
  email: z.string().email('Valid email address required').max(160).optional(),
  phone: z.string().min(7, 'Valid mobile number required').max(32).optional().default(''),
  profilePhotoUrl: z.string().max(300).optional().default(''),
  residentialAddress: z.string().max(400).optional().default(''),
  vehicleType: z
    .enum(['WALKING', 'BICYCLE', 'TWO_WHEELER', 'THREE_WHEELER', 'FOUR_WHEELER'])
    .default('BICYCLE'),
  hasValidDrivingLicenceDeclared: z.boolean().optional().default(false),
  hasVehicleEligibilityDeclared: z.boolean().optional().default(false),
  maxPackageCapacity: z.coerce.number().int().min(1).max(20).default(5),
  maxWeightKg: z.coerce.number().min(1).max(50).default(15),
  preferredTravelAreas: z.array(z.string().min(1).max(120)).max(15).optional().default([]),
  supportingEvidenceUrls: z.array(z.string().max(300)).max(6).optional().default([]),
  age18PlusDeclared: z.boolean().optional().default(false),
  consentAccepted: z.boolean().optional().default(false),
  locality: localityChangeRequestSchema.optional(),
  responseNote: z.string().max(500).optional().default(''),
});

export const checkoutSchema = z.object({
  idempotencyKey: z.string().min(8).max(128).optional(),
  deliveryLocation: locationInputSchema,
  deliveryType: z.enum(['STANDARD', 'EXPRESS', 'URGENT']).default('STANDARD'),
  paymentMethod: z.enum(['COD', 'DEMO_ONLINE']).default('COD'),
  tipRupees: z.number().min(0).max(5000).optional(),
  tipPaise: z.number().int().min(0).max(500000).optional(),
  expectedRuleVersion: z.number().int().positive().optional(),
  expectedGrandTotalPaise: z.number().int().nonnegative().optional(),
  multiJourneyConfirmed: z.boolean().optional(),
  locationConfirmed: z.boolean().optional(),
  locationSelectionMethod: z.enum(['GPS', 'MAP_PIN', 'SAVED_ADDRESS', 'MANUAL']).optional(),
  deliveryRecipientName: z.string().trim().max(120).optional(),
  deliveryContactPhone: z.string().trim().max(32).optional(),
  deliveryHouseNameOrNumber: z.string().trim().max(120).optional(),
  deliveryInstructions: z.string().trim().max(300).optional(),
  items: z.array(
    z.object({
      productId: z.string().min(1),
      shopId: z.string().optional(),
      shopName: z.string().optional(),
      name: z.string().optional(),
      price: z.number().positive().optional(),
      quantity: z.number().int().positive().max(100),
      unit: z.string().optional(),
      weightKg: z.number().positive().optional(),
      imageUrl: z.string().optional(),
    })
  ).min(1, 'Cart cannot be empty').max(50, 'Too many distinct line items in checkout'),
});

export const postDeliveryTipSchema = z.object({
  tipRupees: z.number().positive().max(5000).optional(),
  tipPaise: z.number().int().positive().max(500000).optional(),
});

export const updateOrderStatusSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum([
    'PENDING',
    'SHOP_CONFIRMED',
    'PREPARING',
    'READY_FOR_PICKUP',
    'ROUTE_MATCHING',
    'TRAVELLER_ASSIGNED',
    'PICKED_UP',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'COMPLETED',
    'CANCELLED',
    'FAILED',
    'REFUNDED',
    'DISPUTED',
  ]),
  note: z.string().optional(),
});

export const verifyOtpSchema = z.object({
  orderId: z.string().min(1),
  otp: z.string().length(6, 'OTP must be 6 digits'),
});

export const reportProblemSchema = z
  .object({
    orderId: z.string().optional(),
    shopId: z.string().optional(),
    category: z.enum([
      'ORDER_NOT_RECEIVED',
      'WRONG_PRODUCT',
      'DAMAGED_ITEM',
      'SHOP_ISSUE',
      'TRAVELLER_ISSUE',
      'PAYMENT_ISSUE',
      'FAKE_SHOP',
      'INCORRECT_INFO',
      'MISLEADING_LISTING',
      'SUSPICIOUS_PRICE',
      'SHOP_MISCONDUCT',
      'OTHER',
    ]),
    description: z.string().min(10, 'Description must be at least 10 characters').max(1500),
  })
  .refine((d) => Boolean(d.orderId || d.shopId), {
    message: 'Either an order or shop reference is required to submit a report',
  });

export const reviewSchema = z.object({
  orderId: z.string().min(1),
  targetType: z.enum(['SHOP', 'TRAVELLER', 'CUSTOMER']),
  targetId: z.string().min(1),
  rating: z.number().min(1).max(5),
  comment: z.string().optional().default(''),
});

export const recurringCommuteSchema = z
  .object({
    title: z.string().trim().max(120).optional().default(''),
    origin: locationInputSchema,
    destination: locationInputSchema,
    weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Select at least one weekday').max(7),
    departureTime: z.string().regex(/^\d{2}:\d{2}$/, 'Departure time must be HH:MM'),
    estimatedArrivalTime: z.string().regex(/^\d{2}:\d{2}$/, 'Arrival time must be HH:MM'),
    vehicleType: z
      .enum(['WALKING', 'BICYCLE', 'TWO_WHEELER', 'FOUR_WHEELER', 'PUBLIC_TRANSIT'])
      .default('TWO_WHEELER'),
    maxPackageCapacity: z.number().int().min(1).max(25).default(5),
    maxWeightKg: z.number().min(1).max(100).default(10),
    maxDetourKm: z.number().min(1).max(20).default(5),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be YYYY-MM-DD'),
    notes: z.string().trim().max(300).optional().default(''),
  })
  .refine((d) => d.estimatedArrivalTime > d.departureTime, {
    message: 'Expected arrival time must be after departure time',
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'Schedule end date must be on or after start date',
  });

export const recurringCommutePatchSchema = z.object({
  action: z.enum(['PAUSE', 'RESUME', 'EDIT']).default('EDIT'),
  title: z.string().trim().max(120).optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  estimatedArrivalTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  vehicleType: z
    .enum(['WALKING', 'BICYCLE', 'TWO_WHEELER', 'FOUR_WHEELER', 'PUBLIC_TRANSIT'])
    .optional(),
  maxPackageCapacity: z.number().int().min(1).max(25).optional(),
  maxWeightKg: z.number().min(1).max(100).optional(),
  maxDetourKm: z.number().min(1).max(20).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const activateRecurringCommuteSchema = z.object({
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'travelDate must be YYYY-MM-DD'),
});

export const productRequestCreateSchema = z.object({
  productName: z.string().trim().min(2, 'Product name must be at least 2 characters').max(140),
  category: z.string().trim().min(2, 'Category is required').max(80),
  requiredQuantity: z.number().int().min(1).max(1000),
  unit: z.string().trim().min(1).max(32).optional().default('unit'),
  brand: z.string().trim().max(80).optional().default(''),
  referenceImageUrl: z
    .string()
    .trim()
    .max(400)
    .optional()
    .default('')
    .refine(
      (v) => !v || v.startsWith('/api/uploads/') || v.startsWith('https://'),
      'Reference image must be a valid uploaded asset or https URL'
    ),
  description: z.string().trim().max(600).optional().default(''),
  approximateLocality: z.string().trim().min(2, 'Approximate locality is required').max(120),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  expiresInDays: z.number().int().min(1).max(14).optional().default(5),
});

export const productRequestOfferSchema = z.object({
  storeId: z.string().min(1, 'storeId is required'),
  availability: z
    .enum(['IN_STOCK', 'AVAILABLE_ON_ORDER', 'LIMITED_STOCK'])
    .default('IN_STOCK'),
  confirmedPriceRupees: z.number().positive('Confirmed price must be positive').max(500000).optional(),
  confirmedPricePaise: z.number().int().min(100).max(50000000).optional(),
  availableQuantity: z.number().int().min(1).max(1000),
  prepTimeMinutes: z.number().int().min(5).max(10080).default(30),
  note: z.string().trim().max(300).optional().default(''),
  expiresInHours: z.number().int().min(1).max(168).optional().default(48),
});

export const productRequestReportSchema = z.object({
  reason: z.string().trim().min(10, 'Provide a clear reason (at least 10 characters)').max(500),
});
