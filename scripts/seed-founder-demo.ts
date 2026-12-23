/**
 * NammaPete — Isolated Founder Testing & Demonstration Seed Script
 * Usage: npm run seed:founder
 *
 * Strictly restricted to development / local rs0 testing.
 * Seeds a dedicated `nammapete_founder_demo` database with fictional accounts,
 * verified stores, inventory, serviceable localities, and a sample delivery route.
 */
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { CategoryModel } from '../models/Category';
import { ProductModel } from '../models/Product';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { TravellerTripModel } from '../models/TravellerTrip';
import { BusinessRulesModel } from '../models/BusinessRules';
import { createLocation } from '../types/location';
import { INITIAL_CATEGORIES } from '../lib/categories';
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
    ProductModel.deleteMany({}),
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

  const categoryDocs: any[] = await CategoryModel.insertMany(INITIAL_CATEGORIES);
  const groceryCat =
    categoryDocs.find((c) => /grocer/i.test(c.name || c.slug)) || categoryDocs[0];
  const bakeryCat =
    categoryDocs.find((c) => /bak|snack|food/i.test(c.name || c.slug)) || categoryDocs[0];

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

  await BusinessRulesModel.create({
    ...DEFAULT_BUSINESS_RULES,
    ...DEFAULT_FOUNDER_DEMO_RULES,
    version: 1,
    isActive: true,
    supportEmail: 'support@nammapete.local',
    supportPhone: '+91 9000100001 (Demo Ops)',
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
    updatedBy: adminUser._id.toString(),
  });

  const [shop1, shop2]: any[] = await ShopModel.insertMany([
    {
      ownerId: shopOwner._id.toString(),
      businessName: 'Malnad Provisions & Groceries',
      ownerName: shopOwner.name,
      contactName: shopOwner.name,
      phone: '+91 9000100002',
      email: shopOwner.email,
      category: 'Groceries',
      description: 'Fresh grains, cold-pressed oils, and daily household essentials.',
      address: originLoc.formattedAddress,
      location: originLoc,
      operatingHours: { open: '07:30', close: '21:00' },
      verificationStatus: 'VERIFIED',
      isVerified: true,
      isActive: true,
      consentAcceptedAt: new Date(),
    },
    {
      ownerId: shopOwner._id.toString(),
      businessName: 'Coastal Spice & Bakery House',
      ownerName: shopOwner.name,
      contactName: shopOwner.name,
      phone: '+91 9000100002',
      email: shopOwner.email,
      category: 'Bakery & Snacks',
      description: 'Local spices, jaggery, and fresh baked goods.',
      address: midCorridorLoc.formattedAddress,
      location: midCorridorLoc,
      operatingHours: { open: '08:00', close: '20:30' },
      verificationStatus: 'VERIFIED',
      isVerified: true,
      isActive: true,
      consentAcceptedAt: new Date(),
    },
  ]);

  await ShopModel.updateOne(
    { _id: shop1._id },
    { $set: { verifiedBy: adminUser._id.toString(), verifiedAt: new Date() } }
  );
  await ShopModel.updateOne(
    { _id: shop2._id },
    { $set: { verifiedBy: adminUser._id.toString(), verifiedAt: new Date() } }
  );

  await ProductModel.insertMany([
    {
      shopId: shop1._id.toString(),
      name: 'Unpolished Sona Masoori Rice (1 kg)',
      categoryId: groceryCat._id.toString(),
      categoryName: groceryCat.name,
      category: groceryCat.name,
      brand: 'Malnad Harvest',
      description: 'Locally milled 1 kg pack.',
      price: 75,
      pricePaise: 7500,
      discount: 5,
      stock: 40,
      unit: '1 kg',
      weightKg: 1.0,
      sku: 'NP-DEMO-RICE-1KG',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop1._id.toString(),
      name: 'Cold-Pressed Coconut Oil (500 ml)',
      categoryId: groceryCat._id.toString(),
      categoryName: groceryCat.name,
      category: groceryCat.name,
      brand: 'Coastal Mill',
      description: 'Pure wood-pressed coconut oil.',
      price: 160,
      pricePaise: 16000,
      discount: 10,
      stock: 25,
      unit: '500 ml',
      weightKg: 0.6,
      sku: 'NP-DEMO-OIL-500',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop1._id.toString(),
      name: 'Organic Toor Dal (500 g)',
      categoryId: groceryCat._id.toString(),
      categoryName: groceryCat.name,
      category: groceryCat.name,
      brand: 'Malnad Harvest',
      description: 'Farm-fresh unpolished dal.',
      price: 85,
      pricePaise: 8500,
      discount: 0,
      stock: 30,
      unit: '500 g',
      weightKg: 0.5,
      sku: 'NP-DEMO-DAL-500',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop2._id.toString(),
      name: 'Palm Jaggery Block (400 g)',
      categoryId: bakeryCat._id.toString(),
      categoryName: bakeryCat.name,
      category: bakeryCat.name,
      brand: 'Village Craft',
      description: 'Traditional unrefined palm jaggery.',
      price: 90,
      pricePaise: 9000,
      discount: 0,
      stock: 20,
      unit: '400 g',
      weightKg: 0.4,
      sku: 'NP-DEMO-JAG-400',
      isAvailable: true,
      isArchived: false,
    },
    {
      shopId: shop2._id.toString(),
      name: 'Roasted Cashew Pack (250 g)',
      categoryId: bakeryCat._id.toString(),
      categoryName: bakeryCat.name,
      category: bakeryCat.name,
      brand: 'Coastal Spice',
      description: 'Lightly salted whole cashews.',
      price: 220,
      pricePaise: 22000,
      discount: 15,
      stock: 15,
      unit: '250 g',
      weightKg: 0.3,
      sku: 'NP-DEMO-CASH-250',
      isAvailable: true,
      isArchived: false,
    },
  ]);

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
    maxWeightKg: 15,
    preferredTravelAreas: ['Town Center', 'Junction Cross', 'Riverbank Colony'],
    age18PlusDeclared: true,
    age18PlusConfirmed: true,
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
  console.log('Business : shop@nammapete.demo     / FounderDemo123!');
  console.log('Partner  : partner@nammapete.demo  / FounderDemo123!');
  console.log('Customer : customer@nammapete.demo / FounderDemo123!');
  console.log('================================================================\n');

  await mongoose.disconnect();
}

seedFounderDemo().catch((err) => {
  console.error('Founder demo seed failed:', err);
  process.exit(1);
});
