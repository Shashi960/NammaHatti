/**
 * NammaPete — Isolated Founder Testing & Demonstration Seed Script
 * Usage: npm run seed:founder
 *
 * Strictly restricted to development / local rs0 testing.
 * Seeds a dedicated `nammapete_founder_demo` database with fictional accounts,
 * verified stores across grocery, electrical, bakery, and automobile categories,
 * an assisted shop, an unregistered merchant reference, verified master products,
 * variants, shop offers, serviceable localities, and simulated assisted-shopping rules.
 */
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { CategoryModel } from '../models/Category';
import { CategoryAttributeModel } from '../models/CategoryAttribute';
import { MasterProductModel } from '../models/MasterProduct';
import { ProductModel } from '../models/Product';
import { ShopOfferModel } from '../models/ShopOffer';
import { UnregisteredMerchantModel } from '../models/UnregisteredMerchant';
import { MissingProductCandidateModel } from '../models/MissingProductCandidate';
import { ShopSuggestionModel } from '../models/ShopSuggestion';
import { ShoppingRequestModel } from '../models/ShoppingRequest';
import { AssistedTaskModel } from '../models/AssistedTask';
import { PurchaseAdvanceModel } from '../models/PurchaseAdvance';
import { PurchaseBudgetBucketModel } from '../models/PurchaseBudgetBucket';
import { OrderModel } from '../models/Order';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { TravellerTripModel } from '../models/TravellerTrip';
import { BusinessRulesModel } from '../models/BusinessRules';
import { createLocation } from '../types/location';
import {
  UNIVERSAL_CATEGORIES,
  UNIVERSAL_CATEGORY_ATTRIBUTES,
} from '../lib/catalog/universalCategories';
import {
  DEFAULT_BUSINESS_RULES,
  DEFAULT_FOUNDER_DEMO_RULES,
} from '../types/businessRules';

const DEMO_URI =
  process.env.FOUNDER_DEMO_MONGODB_URI ||
  'mongodb://127.0.0.1:27018/nammapete_founder_demo?replicaSet=rs0';

async function seedFounderDemo() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run founder demo seed with NODE_ENV=production.');
  }
  if (!DEMO_URI.includes('demo') && !process.argv.includes('--force')) {
    throw new Error(
      `Refusing to wipe non-demo database (${DEMO_URI}). Use nammapete_founder_demo or pass --force.`
    );
  }

  console.log('Connecting to isolated founder demo DB:', DEMO_URI);
  await mongoose.connect(DEMO_URI);

  await Promise.all([
    UserModel.deleteMany({}),
    ShopModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    CategoryAttributeModel.deleteMany({}),
    MasterProductModel.deleteMany({}),
    ProductModel.deleteMany({}),
    ShopOfferModel.deleteMany({}),
    UnregisteredMerchantModel.deleteMany({}),
    MissingProductCandidateModel.deleteMany({}),
    ShopSuggestionModel.deleteMany({}),
    ShoppingRequestModel.deleteMany({}),
    AssistedTaskModel.deleteMany({}),
    PurchaseAdvanceModel.deleteMany({}),
    PurchaseBudgetBucketModel.deleteMany({}),
    OrderModel.deleteMany({}),
    PartnerProfileModel.deleteMany({}),
    PartnerLocalityModel.deleteMany({}),
    TravellerTripModel.deleteMany({}),
    BusinessRulesModel.deleteMany({}),
  ]);

  const demoPassword = 'FounderDemo123!';
  const passwordHash = await hashPassword(demoPassword);

  const [adminUser, shopOwner, partnerUser, customerUser]: any[] = await UserModel.insertMany([
    {
      name: 'NammaPete Founder Admin',
      email: 'admin@nammapete.demo',
      passwordHash,
      phone: '+91 9000100001',
      role: 'ADMIN',
      roles: ['ADMIN'],
      activeRole: 'ADMIN',
      status: 'ACTIVE',
      consentAcceptedAt: new Date(),
    },
    {
      name: 'Kaveri Local Merchant',
      email: 'shop@nammapete.demo',
      passwordHash,
      phone: '+91 9000100002',
      role: 'SHOP',
      roles: ['CUSTOMER', 'SHOP'],
      activeRole: 'SHOP',
      status: 'ACTIVE',
      consentAcceptedAt: new Date(),
    },
    {
      name: 'Suresh Commuter Partner',
      email: 'partner@nammapete.demo',
      passwordHash,
      phone: '+91 9000100003',
      role: 'TRAVELLER',
      roles: ['CUSTOMER', 'TRAVELLER'],
      activeRole: 'TRAVELLER',
      status: 'ACTIVE',
      consentAcceptedAt: new Date(),
    },
    {
      name: 'Ananya Demo Customer',
      email: 'customer@nammapete.demo',
      passwordHash,
      phone: '+91 9000100004',
      role: 'CUSTOMER',
      roles: ['CUSTOMER'],
      activeRole: 'CUSTOMER',
      status: 'ACTIVE',
      consentAcceptedAt: new Date(),
    },
  ]);

  await CategoryModel.insertMany(
    UNIVERSAL_CATEGORIES.map((c) => ({ ...c, isActive: true, attributeSchemaVersion: 1 }))
  );
  await CategoryAttributeModel.insertMany(
    UNIVERSAL_CATEGORY_ATTRIBUTES.map((a) => ({ ...a, isActive: true, schemaVersion: 1 }))
  );

  const originLoc = createLocation({
    formattedAddress: '12 Main Market Road, Town Center',
    latitude: 14.281,
    longitude: 74.442,
    city: 'Town Center',
    district: 'Coastal District',
    state: 'Karnataka',
    country: 'India',
    postalCode: '581334',
  });

  const midCorridorLoc = createLocation({
    formattedAddress: '45 Junction Cross, Coastal Highway',
    latitude: 14.265,
    longitude: 74.458,
    city: 'Junction Cross',
    district: 'Coastal District',
    state: 'Karnataka',
    country: 'India',
    postalCode: '581334',
  });

  const destLocalityLoc = createLocation({
    formattedAddress: '88 Riverbank Colony, Destination Village',
    latitude: 14.236,
    longitude: 74.482,
    city: 'Riverbank Colony',
    district: 'Coastal District',
    state: 'Karnataka',
    country: 'India',
    postalCode: '581348',
  });

  // Isolated Demo BusinessRules: enables assisted shopping & simulated purchase funding ONLY in demo DB
  await BusinessRulesModel.create({
    ...DEFAULT_BUSINESS_RULES,
    ...DEFAULT_FOUNDER_DEMO_RULES,
    version: 1,
    isActive: true,
    supportEmail: 'support@nammapete.local',
    supportPhone: '+91 9000100001',
    customerOrderingEnabled: true,
    shopOnboardingEnabled: true,
    partnerOnboardingEnabled: true,
    emergencyOrderingPause: false,
    enforceServiceableZones: true,
    serviceableZones: [
      {
        zoneId: 'pilot-zone-1',
        name: 'Founder Demo Corridor Zone',
        centerLat: 14.26,
        centerLng: 74.46,
        radiusKm: 25,
        isActive: true,
      },
    ],
    assistedShopping: {
      ...DEFAULT_BUSINESS_RULES.assistedShopping,
      enabled: true,
      allowUnregisteredMerchants: true,
      dailyPurchaseBudgetPaise: 500000, // ₹5,000 simulated daily advance pool
      maxPerTaskAdvancePaise: 200000, // ₹2,000 simulated per-task advance cap
      directCallingEnabled: true,
    },
    updatedBy: adminUser._id.toString(),
  });

  // 4 Verified Shops across Grocery, Bakery, Electrical, and Automobile Spare Parts (including 1 ASSISTED shop)
  const [shop1, shop2, shop3, shop4]: any[] = await ShopModel.insertMany([
    {
      ownerId: shopOwner._id.toString(),
      shopCode: 'SHP-DEMO-GROC',
      businessName: 'Malnad Provisions & Groceries',
      ownerName: shopOwner.name,
      contactName: shopOwner.name,
      phone: '+91 9000100002',
      email: shopOwner.email,
      category: 'groceries',
      description: 'Fresh grains, cold-pressed oils, and daily household essentials.',
      address: originLoc.formattedAddress,
      location: originLoc,
      operatingHours: { open: '07:30', close: '21:00' },
      verificationStatus: 'VERIFIED',
      managementMode: 'SELF_MANAGED',
      isVerified: true,
      isActive: true,
      acceptingOrders: true,
      verifiedBy: adminUser._id.toString(),
      verifiedAt: new Date(),
      consentAcceptedAt: new Date(),
    },
    {
      ownerId: shopOwner._id.toString(),
      shopCode: 'SHP-DEMO-BAKE',
      businessName: 'Coastal Spice & Bakery House',
      ownerName: shopOwner.name,
      contactName: shopOwner.name,
      phone: '+91 9000100002',
      email: shopOwner.email,
      category: 'bakery',
      description: 'Local spices, jaggery, and fresh baked goods.',
      address: midCorridorLoc.formattedAddress,
      location: midCorridorLoc,
      operatingHours: { open: '08:00', close: '20:30' },
      verificationStatus: 'VERIFIED',
      managementMode: 'SELF_MANAGED',
      isVerified: true,
      isActive: true,
      acceptingOrders: true,
      verifiedBy: adminUser._id.toString(),
      verifiedAt: new Date(),
      consentAcceptedAt: new Date(),
    },
    {
      ownerId: shopOwner._id.toString(),
      shopCode: 'SHP-DEMO-ELEC',
      businessName: 'Karavali Electricals & Hardware',
      ownerName: shopOwner.name,
      contactName: shopOwner.name,
      phone: '+91 9000100002',
      email: shopOwner.email,
      category: 'electrical',
      description: 'LED bulbs, switches, extension boards, and home wiring.',
      address: originLoc.formattedAddress,
      location: originLoc,
      operatingHours: { open: '09:00', close: '20:00' },
      verificationStatus: 'VERIFIED',
      managementMode: 'SELF_MANAGED',
      isVerified: true,
      isActive: true,
      acceptingOrders: true,
      verifiedBy: adminUser._id.toString(),
      verifiedAt: new Date(),
      consentAcceptedAt: new Date(),
    },
    {
      ownerId: shopOwner._id.toString(),
      shopCode: 'SHP-DEMO-AUTO',
      businessName: 'Ganesh Auto Spares & Service (Assisted)',
      ownerName: shopOwner.name,
      contactName: shopOwner.name,
      phone: '+91 9000100002',
      email: shopOwner.email,
      category: 'automobile',
      description: 'Two-wheeler clutch cables, brake shoes, and lubricants (NammaPete-assisted catalog).',
      address: midCorridorLoc.formattedAddress,
      location: midCorridorLoc,
      operatingHours: { open: '09:00', close: '19:30' },
      verificationStatus: 'VERIFIED',
      managementMode: 'ASSISTED',
      assistedAuthorization: {
        authorizedByOwner: true,
        authorizedAt: new Date(),
        adminUserId: adminUser._id.toString(),
        allowedActions: ['CATALOG', 'PRICES', 'STOCK', 'ORDERS'],
        history: [
          {
            action: 'GRANTED',
            at: new Date().toISOString(),
            adminId: adminUser._id.toString(),
            allowedActions: ['CATALOG', 'PRICES', 'STOCK', 'ORDERS'],
          },
        ],
      },
      isVerified: true,
      isActive: true,
      acceptingOrders: true,
      verifiedBy: adminUser._id.toString(),
      verifiedAt: new Date(),
      consentAcceptedAt: new Date(),
    },
  ]);

  // Verified Master Products with Variants
  await MasterProductModel.insertMany([
    {
      masterProductId: 'MP-DEMO-RICE-1KG',
      nameEn: 'Unpolished Sona Masoori Rice (1 kg)',
      nameKn: 'ಪಾಲಿಶ್ ರಹಿತ ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ (1 ಕೆಜಿ)',
      brand: 'Malnad Harvest',
      categoryId: 'groceries',
      categoryName: 'Grocery & Provisions',
      unit: 'kg',
      packageSize: '1 kg',
      variant: '1 kg Pack',
      attributes: { net_weight: 1, weight_unit: 'kg' },
      source: 'ADMIN_CURATED',
      verificationStatus: 'VERIFIED',
      normalizedName: 'unpolished sona masoori rice 1 kg',
      normalizedBrand: 'malnad harvest',
      normalizedSize: '1 kg',
      normalizedVariant: '1 kg pack',
      createdBy: adminUser._id.toString(),
      updatedBy: adminUser._id.toString(),
    },
    {
      masterProductId: 'MP-DEMO-LED-9W',
      nameEn: 'LED Bulb 9W Cool White',
      nameKn: '9W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್ (ಬಿಳಿ ಬೆಳಕು)',
      brand: 'Karavali Bright',
      categoryId: 'electrical',
      categoryName: 'Electrical',
      unit: 'piece',
      packageSize: '9W',
      variant: '9W Cool White',
      attributes: { wattage: 9, color_temperature: 'Cool White' },
      source: 'ADMIN_CURATED',
      verificationStatus: 'VERIFIED',
      normalizedName: 'led bulb 9w cool white',
      normalizedBrand: 'karavali bright',
      normalizedSize: '9w',
      normalizedVariant: '9w cool white',
      createdBy: adminUser._id.toString(),
      updatedBy: adminUser._id.toString(),
    },
    {
      masterProductId: 'MP-DEMO-LED-12W',
      nameEn: 'LED Bulb 12W Warm White',
      nameKn: '12W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್',
      brand: 'Karavali Bright',
      categoryId: 'electrical',
      categoryName: 'Electrical',
      unit: 'piece',
      packageSize: '12W',
      variant: '12W Warm White',
      attributes: { wattage: 12, color_temperature: 'Warm White' },
      source: 'ADMIN_CURATED',
      verificationStatus: 'VERIFIED',
      normalizedName: 'led bulb 12w warm white',
      normalizedBrand: 'karavali bright',
      normalizedSize: '12w',
      normalizedVariant: '12w warm white',
      createdBy: adminUser._id.toString(),
      updatedBy: adminUser._id.toString(),
    },
    {
      masterProductId: 'MP-DEMO-BRAKE-01',
      nameEn: 'Two-Wheeler Rear Brake Shoe Kit',
      nameKn: 'ದ್ವಿಚಕ್ರ ವಾಹನ ಬ್ರೇಕ್ ಶೂ ಕಿಟ್',
      brand: 'Sahyadri Spares',
      categoryId: 'automobile',
      categoryName: 'Automobile Spare Parts',
      unit: 'piece',
      packageSize: '1 Set',
      variant: 'Rear Drum',
      attributes: { part_number: 'SYD-BRK-01', compatible_models: ['Honda Activa', 'TVS Jupiter'] },
      source: 'ADMIN_CURATED',
      verificationStatus: 'VERIFIED',
      normalizedName: 'two wheeler rear brake shoe kit',
      normalizedBrand: 'sahyadri spares',
      normalizedSize: '1 set',
      normalizedVariant: 'rear drum',
      createdBy: adminUser._id.toString(),
      updatedBy: adminUser._id.toString(),
    },
  ]);

  const [pRice]: any[] = await ProductModel.insertMany([
    {
      shopId: shop1._id.toString(),
      masterProductId: 'MP-DEMO-RICE-1KG',
      name: 'Unpolished Sona Masoori Rice (1 kg)',
      nameEn: 'Unpolished Sona Masoori Rice (1 kg)',
      nameKn: 'ಪಾಲಿಶ್ ರಹಿತ ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ (1 ಕೆಜಿ)',
      categoryId: 'groceries',
      categoryName: 'Grocery & Provisions',
      category: 'groceries',
      brand: 'Malnad Harvest',
      description: 'Locally milled 1 kg pack.',
      price: 75,
      pricePaise: 7500,
      discount: 5,
      stock: 40,
      unit: 'kg',
      weightKg: 1.0,
      sku: 'NP-DEMO-RICE-1KG',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop1._id.toString(),
      name: 'Cold-Pressed Coconut Oil (500 ml)',
      nameEn: 'Cold-Pressed Coconut Oil (500 ml)',
      nameKn: 'ಶುದ್ಧ ತೆಂಗಿನ ಎಣ್ಣೆ (500 ಮಿಲಿ)',
      categoryId: 'groceries',
      categoryName: 'Grocery & Provisions',
      category: 'groceries',
      brand: 'Coastal Mill',
      description: 'Pure wood-pressed coconut oil.',
      price: 160,
      pricePaise: 16000,
      discount: 10,
      stock: 25,
      unit: 'ml',
      weightKg: 0.6,
      sku: 'NP-DEMO-OIL-500',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop2._id.toString(),
      name: 'Palm Jaggery Block (400 g)',
      nameEn: 'Palm Jaggery Block (400 g)',
      nameKn: 'ತಾಳೆ ಬೆಲ್ಲ (400 ಗ್ರಾಂ)',
      categoryId: 'bakery',
      categoryName: 'Bakery',
      category: 'bakery',
      brand: 'Village Craft',
      description: 'Traditional unrefined palm jaggery.',
      price: 90,
      pricePaise: 9000,
      discount: 0,
      stock: 20,
      unit: 'g',
      weightKg: 0.4,
      sku: 'NP-DEMO-JAG-400',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop2._id.toString(),
      name: 'Roasted Cashew Pack (250 g)',
      nameEn: 'Roasted Cashew Pack (250 g)',
      nameKn: 'ಹುರಿದ ಗೋಡಂಬಿ (250 ಗ್ರಾಂ)',
      categoryId: 'bakery',
      categoryName: 'Bakery',
      category: 'bakery',
      brand: 'Coastal Spice',
      description: 'Lightly salted whole cashews.',
      price: 220,
      pricePaise: 22000,
      discount: 15,
      stock: 15,
      unit: 'g',
      weightKg: 0.3,
      sku: 'NP-DEMO-CASH-250',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop3._id.toString(),
      masterProductId: 'MP-DEMO-LED-9W',
      name: 'LED Bulb 9W Cool White',
      nameEn: 'LED Bulb 9W Cool White',
      nameKn: '9W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್',
      categoryId: 'electrical',
      categoryName: 'Electrical',
      category: 'electrical',
      brand: 'Karavali Bright',
      variant: '9W Cool White',
      description: 'Energy-saving B22 9W LED bulb.',
      price: 95,
      pricePaise: 9500,
      discount: 0,
      stock: 30,
      unit: 'piece',
      weightKg: 0.15,
      sku: 'NP-DEMO-LED-9W',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop3._id.toString(),
      masterProductId: 'MP-DEMO-LED-12W',
      name: 'LED Bulb 12W Warm White',
      nameEn: 'LED Bulb 12W Warm White',
      nameKn: '12W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್',
      categoryId: 'electrical',
      categoryName: 'Electrical',
      category: 'electrical',
      brand: 'Karavali Bright',
      variant: '12W Warm White',
      description: 'Warm white 12W B22 LED bulb.',
      price: 125,
      pricePaise: 12500,
      discount: 5,
      stock: 20,
      unit: 'piece',
      weightKg: 0.18,
      sku: 'NP-DEMO-LED-12W',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop4._id.toString(),
      masterProductId: 'MP-DEMO-BRAKE-01',
      name: 'Two-Wheeler Rear Brake Shoe Kit',
      nameEn: 'Two-Wheeler Rear Brake Shoe Kit',
      nameKn: 'ದ್ವಿಚಕ್ರ ವಾಹನ ಬ್ರೇಕ್ ಶೂ ಕಿಟ್',
      categoryId: 'automobile',
      categoryName: 'Automobile Spare Parts',
      category: 'automobile',
      brand: 'Sahyadri Spares',
      description: 'Fits Honda Activa and TVS Jupiter.',
      price: 185,
      pricePaise: 18500,
      discount: 0,
      stock: 12,
      unit: 'piece',
      weightKg: 0.45,
      sku: 'NP-DEMO-BRAKE-01',
      isAvailable: true,
      isArchived: false,
    },
  ]);

  // Sample Shop Offer
  await ShopOfferModel.create({
    offerId: 'OFR-DEMO-RICE15',
    shopId: shop1._id.toString(),
    shopName: shop1.businessName,
    title: '₹15 Off on Malnad Rice',
    titleKn: 'ಮಲೆನಾಡು ಅಕ್ಕಿಯ ಮೇಲೆ ₹15 ರಿಯಾಯಿತಿ',
    description: 'Flat ₹15 discount on 1 kg unpolished Sona Masoori rice.',
    offerType: 'PRODUCT_FIXED',
    discountPercent: 0,
    discountFixedPaise: 1500,
    minPurchasePaise: 7000,
    maxDiscountPaise: 1500,
    applicableProductIds: [pRice._id.toString()],
    status: 'ACTIVE',
    startsAt: new Date(Date.now() - 3600_000),
    expiresAt: new Date(Date.now() + 30 * 24 * 3600_000),
    createdBy: shopOwner._id.toString(),
  });

  // Unregistered Merchant Reference (not a verified marketplace shop)
  await UnregisteredMerchantModel.create({
    merchantRefId: 'UM-DEMO-01',
    shopName: 'Shree Durga Motor Winding & Spares',
    category: 'automobile',
    locality: 'Town Center',
    location: originLoc,
    contactPhone: '+91 9000100099',
    contactSource: 'PUBLIC_BUSINESS_LISTING',
    participationStatus: 'ACTIVE',
    createdByAdminId: adminUser._id.toString(),
  });

  await PartnerLocalityModel.create({
    partnerId: partnerUser._id.toString(),
    localityName: 'Riverbank Colony',
    city: 'Riverbank Colony',
    district: 'Coastal District',
    state: 'Karnataka',
    postalCode: '581348',
    centroid: {
      latitude: destLocalityLoc.latitude,
      longitude: destLocalityLoc.longitude,
      geoJSON: {
        type: 'Point',
        coordinates: [destLocalityLoc.longitude, destLocalityLoc.latitude],
      },
    },
    radiusKm: 5,
    verificationStatus: 'ADMIN_APPROVED',
    verifiedBy: adminUser._id.toString(),
    verifiedAt: new Date(),
  });

  await PartnerProfileModel.create({
    userId: partnerUser._id.toString(),
    partnerId: partnerUser._id.toString(),
    verificationStatus: 'VERIFIED',
    fullName: partnerUser.name,
    email: partnerUser.email,
    phone: partnerUser.phone,
    residentialAddress: 'Riverbank Colony, Coastal District',
    vehicleType: 'TWO_WHEELER',
    requiresLicence: true,
    hasValidDrivingLicenceDeclared: true,
    hasVehicleEligibilityDeclared: true,
    maxPackageCapacity: 8,
    maxPackageCount: 8,
    maxWeightKg: 15,
    preferredTravelAreas: ['Town Center', 'Junction Cross', 'Riverbank Colony'],
    age18PlusDeclared: true,
    age18PlusConfirmed: true,
    ageConfirmed18Plus: true,
    ageConfirmedBy: adminUser._id.toString(),
    ageConfirmedAt: new Date(),
    identityChecked: true,
    identityCheckedBy: adminUser._id.toString(),
    identityCheckedAt: new Date(),
    identityCheckMethod: 'IN_PERSON',
    identityCheckNote: 'Manual in-person demo check',
    contactVerified: true,
    contactVerifiedBy: adminUser._id.toString(),
    contactVerifiedAt: new Date(),
    contactVerificationMethod: 'PHONE_CALL',
    drivingLicenceChecked: true,
    vehicleChecked: true,
    vehicleDocsChecked: true,
    isDevelopmentMockVerification: false,
    consentVersion: 'DRAFT-2026-12',
    consentAcceptedAt: new Date(),
    lastReviewedBy: adminUser._id.toString(),
    lastReviewedAt: new Date(),
  });

  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
  const travelDate = tomorrow.toISOString().slice(0, 10);
  await TravellerTripModel.create({
    travellerId: partnerUser._id.toString(),
    travellerName: partnerUser.name,
    origin: originLoc,
    destination: destLocalityLoc,
    travelDate,
    departureTime: '17:30',
    estimatedArrivalTime: '18:15',
    vehicleType: 'Two-Wheeler',
    maxDetourKm: 4,
    availableWeightKg: 12,
    remainingWeightKg: 12,
    maxPackages: 6,
    remainingPackages: 6,
    status: 'PLANNED',
    routeDistanceKm: 7.4,
    routeDurationMinutes: 22,
    isEstimatedRoute: true,
  });

  console.log('\n================================================================');
  console.log('NAMMAPETE FOUNDER DEMO DATABASE READY');
  console.log('================================================================');
  console.log('DB URI   :', DEMO_URI);
  console.log('Admin    : admin@nammapete.demo    / FounderDemo123!');
  console.log('Business : shop@nammapete.demo     / FounderDemo123! (owns Grocery, Bakery, Electrical, Assisted Auto)');
  console.log('Partner  : partner@nammapete.demo  / FounderDemo123! (verified operational partner)');
  console.log('Customer : customer@nammapete.demo / FounderDemo123!');
  console.log('Assisted Shopping: ENABLED IN DEMO DB ONLY (₹5,000 simulated daily advance budget)');
  console.log('================================================================\n');

  await mongoose.disconnect();
}

seedFounderDemo().catch((err) => {
  console.error('Founder demo seed failed:', err);
  process.exit(1);
});
