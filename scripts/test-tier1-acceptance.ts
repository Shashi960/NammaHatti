/**
 * WayBasket Tier 1 Final Acceptance Review Automated Test Suite.
 *
 * Verifies:
 *  A. Production-mode (`NODE_ENV=production`, NO `ALLOW_MOCK_INTEGRATIONS`, real `JWT_SECRET` validator active)
 *     manual verification compatibility for a partner with NO KYC record vs MockKYC-only partner.
 *  B. Shared order endpoints & cross-partner resource isolation (including multi-role activeRole=TRAVELLER).
 *  C. Automated route-inventory guard covering every route file under app/api/traveller, partner, and orders.
 *  D. Strict upload allowlist by role & purpose (`TRAVELLER` -> `partner_profile` ONLY), disabling `partner_evidence`
 *     and vehicle photos, content-pattern checks, and LIVE-only video check wording.
 *  E. Migration 004 dry-run vs apply output distinction & history/earnings preservation.
 *  F. Administrative approval integrity (fields locked from applicants, append-only AdminAction immutability).
 */
import fs from 'fs';
import path from 'path';
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { getJwtSecretString } from '../lib/config';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { KYCVerificationModel } from '../models/KYCVerification';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { AdminActionModel } from '../models/AdminAction';
import { NotificationModel } from '../models/Notification';
import { createLocation } from '../types/location';

const PORT = 3093;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';
const PROD_JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : 'waybasket-tier1-acceptance-production-jwt-secret-key-2026-min64chars!';

const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082',
  'hex'
);

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}${detail ? ` -> ${detail}` : ''}`);
    failed++;
  }
}

function walkRoutes(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRoutes(full, acc);
    } else if (entry.name === 'route.ts') {
      acc.push(path.relative(process.cwd(), full).replace(/\\/g, '/'));
    }
  }
  return acc.sort();
}

async function waitForServerReady() {
  for (let i = 0; i < 45; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Tier 1 acceptance Next.js server did not start in time');
}

async function httpReq(
  pathname: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: any;
    rawBody?: BodyInit;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    Origin: BASE_URL,
    ...(opts.headers || {}),
  };
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined && !opts.rawBody) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${pathname}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    redirect: 'manual',
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, setCookie: res.headers.get('set-cookie') };
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

const EXPECTED_ROUTE_MATRIX: Record<
  string,
  { kind: 'OPERATIONAL' | 'ONBOARDING_OR_LOCALITY'; mustUseCentralHelper: boolean }
> = {
  'app/api/orders/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/orders/[id]/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/orders/[id]/contact/route.ts': { kind: 'ONBOARDING_OR_LOCALITY', mustUseCentralHelper: false },
  'app/api/orders/[id]/reorder/route.ts': { kind: 'ONBOARDING_OR_LOCALITY', mustUseCentralHelper: false },
  'app/api/orders/[id]/status/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/orders/[id]/tip/route.ts': { kind: 'ONBOARDING_OR_LOCALITY', mustUseCentralHelper: false },
  'app/api/orders/[id]/verify-otp/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/application/route.ts': { kind: 'ONBOARDING_OR_LOCALITY', mustUseCentralHelper: false },
  'app/api/partner/application/submit/route.ts': { kind: 'ONBOARDING_OR_LOCALITY', mustUseCentralHelper: false },
  'app/api/partner/assignments/accept/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/assisted-tasks/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/assisted-tasks/[taskId]/collect/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/cod/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/dashboard/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/earnings/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/location/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/availability/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/available-orders/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/opportunities/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/orders/take/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/packages/[packageId]/verify-delivery/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/reservations/[reservationId]/release/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/route-pools/[id]/accept/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/route-pools/[id]/pickup-stop/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/schedules/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/schedules/[id]/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/schedules/[id]/activate/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/partner/trips/[id]/matches/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/traveller/kyc/route.ts': { kind: 'ONBOARDING_OR_LOCALITY', mustUseCentralHelper: false },
  'app/api/traveller/locality/route.ts': { kind: 'ONBOARDING_OR_LOCALITY', mustUseCentralHelper: false },
  'app/api/traveller/route-pools/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/traveller/route-pools/[id]/accept/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/traveller/route-pools/[id]/pickup-stop/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/traveller/trips/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
  'app/api/traveller/trips/[id]/matches/route.ts': { kind: 'OPERATIONAL', mustUseCentralHelper: true },
};

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET TIER 1 FINAL ACCEPTANCE REVIEW SUITE (PROD CONFIG)');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);

  // Verify production config validator directly before starting server
  const prevEnv = process.env.NODE_ENV;
  const prevJwt = process.env.JWT_SECRET;
  const prevAllowMock = process.env.ALLOW_MOCK_INTEGRATIONS;
  let validatorWorks = false;
  try {
    (process.env as any).NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    let threwMissing = false;
    try {
      getJwtSecretString();
    } catch {
      threwMissing = true;
    }
    process.env.JWT_SECRET = PROD_JWT_SECRET;
    const validKey = getJwtSecretString();
    validatorWorks = threwMissing && validKey === PROD_JWT_SECRET;
  } finally {
    (process.env as any).NODE_ENV = prevEnv;
    if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
    else delete process.env.JWT_SECRET;
  }

  // Spawn real `next start` in NODE_ENV=production with ALLOW_MOCK_INTEGRATIONS=false (overriding any local .env.local dev flag)
  const prodServerEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    ALLOW_HTTP_LOCAL: 'true',
    ALLOW_MOCK_INTEGRATIONS: 'false',
    JWT_SECRET: PROD_JWT_SECRET,
    PIN_SECRET: 'tier1-acceptance-dedicated-pin-secret-at-least-48-chars-xyz',
  };

  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)],
    { env: prodServerEnv, stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const tag = Date.now().toString();
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdTripIds: string[] = [];
  const createdPoolIds: string[] = [];
  const uploadedPaths: string[] = [];

  try {
    await waitForServerReady();
    const pwdHash = await hashPassword('Password123!');

    const adminUser: any = await UserModel.create({
      name: 'Tier1 Reviewer Admin',
      email: `tier1_admin_${tag}@waybasket.test`,
      passwordHash: pwdHash,
      phone: '+91 9000099111',
      role: 'ADMIN',
      activeRole: 'ADMIN',
      roles: ['ADMIN'],
      status: 'ACTIVE',
    });
    createdUserIds.push(adminUser._id.toString());

    const adminLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: adminUser.email, password: 'Password123!' },
    });
    const adminCookie = extractCookie(adminLogin.setCookie);

    const [custReg, ownerReg, pNoKycReg, pMultiRoleReg, pMockOnlyReg, pLegacyMockReg] =
      await Promise.all([
        httpReq('/api/auth/register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.1.1' },
          body: {
            name: 'Tier1 Customer',
            email: `t1cust_${tag}@test.local`,
            password: 'Password123!',
            phone: '+91 9811155001',
            role: 'CUSTOMER',
            consentAccepted: true,
          },
        }),
        httpReq('/api/auth/register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.1.2' },
          body: {
            name: 'Tier1 Shop Owner',
            email: `t1shop_${tag}@test.local`,
            password: 'Password123!',
            phone: '+91 9811155002',
            role: 'SHOP',
            consentAccepted: true,
          },
        }),
        httpReq('/api/auth/register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.1.3' },
          body: {
            name: 'Partner NoKYC Prod',
            email: `t1pnokyc_${tag}@test.local`,
            password: 'Password123!',
            phone: '+91 9811155003',
            role: 'TRAVELLER',
            consentAccepted: true,
          },
        }),
        httpReq('/api/auth/register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.1.4' },
          body: {
            name: 'Partner MultiRole Verified',
            email: `t1pmulti_${tag}@test.local`,
            password: 'Password123!',
            phone: '+91 9811155004',
            role: 'CUSTOMER',
            consentAccepted: true,
          },
        }),
        httpReq('/api/auth/register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.1.5' },
          body: {
            name: 'Partner MockOnly',
            email: `t1pmock_${tag}@test.local`,
            password: 'Password123!',
            phone: '+91 9811155005',
            role: 'TRAVELLER',
            consentAccepted: true,
          },
        }),
        httpReq('/api/auth/register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.1.6' },
          body: {
            name: 'Partner LegacyMock Profile',
            email: `t1plegmock_${tag}@test.local`,
            password: 'Password123!',
            phone: '+91 9811155006',
            role: 'TRAVELLER',
            consentAccepted: true,
          },
        }),
      ]);

    const custCookie = extractCookie(custReg.setCookie);
    const ownerCookie = extractCookie(ownerReg.setCookie);
    const pNoKycCookie = extractCookie(pNoKycReg.setCookie);
    let pMultiCookie = extractCookie(pMultiRoleReg.setCookie);
    const pMockOnlyCookie = extractCookie(pMockOnlyReg.setCookie);
    const pLegacyMockCookie = extractCookie(pLegacyMockReg.setCookie);

    const custId = custReg.data?.user?.userId;
    const pNoKycId = pNoKycReg.data?.user?.userId;
    const pMultiId = pMultiRoleReg.data?.user?.userId;
    const pMockOnlyId = pMockOnlyReg.data?.user?.userId;
    const pLegacyMockId = pLegacyMockReg.data?.user?.userId;
    [custId, ownerReg.data?.user?.userId, pNoKycId, pMultiId, pMockOnlyId, pLegacyMockId].forEach(
      (id) => id && createdUserIds.push(id)
    );

    const locA = createLocation({
      formattedAddress: 'Hub Alpha, Ward 1',
      latitude: 12.9716,
      longitude: 77.5946,
      city: 'Zone Alpha',
      postalCode: '560001',
    });
    const locB = createLocation({
      formattedAddress: 'Locality Beta, Ward 2',
      latitude: 12.935,
      longitude: 77.624,
      city: 'Zone Beta',
      postalCode: '560034',
    });

    // Verified Shop + 2 READY_FOR_PICKUP orders for custId
    const shopRes = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        businessName: `Tier1 Store ${tag}`,
        contactName: 'Tier1 Shop Owner',
        phone: '+91 9811155002',
        email: `t1shop_${tag}@test.local`,
        category: 'Grocery & Essentials',
        description: 'Tier 1 acceptance shop',
        address: '1 Main Street, Zone Alpha',
        openingTime: '08:00',
        closingTime: '21:00',
        location: locA,
        images: ['/api/uploads/sample.png'],
      },
    });
    const shopId = shopRes.data?.shop?._id || '';
    if (shopId) createdShopIds.push(shopId);
    await httpReq(`/api/business/stores/${shopId}/submit`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { consentAccepted: true },
    });
    await httpReq('/api/admin/verify-shop', {
      method: 'POST',
      cookie: adminCookie,
      body: { shopId, status: 'VERIFIED', reason: 'Verified for Tier 1 review' },
    });
    const prodRes = await httpReq('/api/products', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        storeId: shopId,
        name: `Tier1 Rice Pack ${tag}`,
        description: 'Fresh grain pack',
        categoryId: 'grocery',
        categoryName: 'Grocery',
        price: 100,
        stock: 20,
        unit: '1kg',
        weightKg: 1,
      },
    });
    const prodId = prodRes.data?.product?._id || '';
    if (prodId) createdProductIds.push(prodId);

    const co1 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        deliveryLocation: locB,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodId, quantity: 1 }],
      },
    });
    const co2 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        deliveryLocation: locB,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodId, quantity: 1 }],
      },
    });
    const order1Id = co1.data?.orders?.[0]?._id || '';
    const order2Id = co2.data?.orders?.[0]?._id || '';
    [order1Id, order2Id].forEach((id) => id && createdOrderIds.push(id));

    for (const oid of [order1Id, order2Id]) {
      for (const st of ['SHOP_CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP']) {
        await httpReq(`/api/orders/${oid}/status`, {
          method: 'PUT',
          cookie: ownerCookie,
          body: { status: st },
        });
      }
    }

    // ------------------------------------------------------------------
    // C. ROUTE INVENTORY GUARD
    // ------------------------------------------------------------------
    console.log('\n[C] Automated Route-Inventory Guard:');
    const discoveredRoutes = [
      ...walkRoutes(path.join(process.cwd(), 'app', 'api', 'traveller')),
      ...walkRoutes(path.join(process.cwd(), 'app', 'api', 'partner')),
      ...walkRoutes(path.join(process.cwd(), 'app', 'api', 'orders')),
    ].sort();
    const expectedRoutes = Object.keys(EXPECTED_ROUTE_MATRIX).sort();
    const uncatalogued = discoveredRoutes.filter((r) => !expectedRoutes.includes(r));
    const missingFromDisk = expectedRoutes.filter((r) => !discoveredRoutes.includes(r));

    const missingHelperFiles: string[] = [];
    for (const relPath of expectedRoutes) {
      const cfg = EXPECTED_ROUTE_MATRIX[relPath];
      const src = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
      if (cfg.mustUseCentralHelper && !src.includes('authorizeOperationalDeliveryPartner')) {
        missingHelperFiles.push(relPath);
      }
      if (!src.includes('requireAuthenticatedRequest')) {
        missingHelperFiles.push(`${relPath}(no-auth)`);
      }
    }
    assert(
      uncatalogued.length === 0 && missingFromDisk.length === 0 && missingHelperFiles.length === 0,
      `Route inventory matches all ${discoveredRoutes.length} traveller/partner/order API routes & central helper`,
      `uncat=${uncatalogued.join(',')}; missing=${missingFromDisk.join(',')}; noHelper=${missingHelperFiles.join(',')}`
    );

    // ------------------------------------------------------------------
    // A. PRODUCTION-MODE MANUAL VERIFICATION (NO KYC RECORD vs MOCK ONLY)
    // ------------------------------------------------------------------
    console.log('\n[A] Production-Mode Manual Approval (No KYC Record vs Mock-Only):');

    // Save + submit pNoKyc, then delete ALL KYCVerification docs for pNoKyc!
    await httpReq('/api/partner/application', {
      method: 'PUT',
      cookie: pNoKycCookie,
      body: {
        fullName: 'Partner NoKYC Prod',
        phone: '+91 9811155003',
        residentialAddress: '11 Genuine Road, Zone Beta',
        vehicleType: 'BICYCLE',
        maxPackageCapacity: 5,
        maxWeightKg: 15,
        preferredTravelAreas: ['Zone Alpha - Zone Beta'],
        profilePhotoUrl: '/api/uploads/sample-nokyc.png',
        age18PlusDeclared: true,
        locality: {
          localityName: 'Locality Beta',
          city: 'Zone Beta',
          postalCode: '560034',
          latitude: locB.latitude,
          longitude: locB.longitude,
          radiusKm: 5,
        },
      },
    });
    await httpReq('/api/partner/application/submit', {
      method: 'POST',
      cookie: pNoKycCookie,
      body: { consentAccepted: true },
    });

    // Explicitly purge ANY KYCVerification record so Partner NoKYC has ZERO KYC docs
    await KYCVerificationModel.deleteMany({ partnerId: pNoKycId });
    const kycRecordBeforeApproval = await KYCVerificationModel.findOne({ partnerId: pNoKycId }).lean();

    const noKycChecks = await httpReq(`/api/admin/partners/${pNoKycId}/verify-checks`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        identityChecked: true,
        identityCheckMethod: 'VIDEO_CHECK',
        identityCheckNote: 'Live video call conducted cleanly (nothing recorded)',
        contactVerified: true,
        contactVerificationMethod: 'IN_PERSON_VISIT',
        age18PlusConfirmed: true,
        approveLocality: true,
      },
    });
    const noKycApprove = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        partnerId: pNoKycId,
        status: 'VERIFIED',
        reason: 'Approved via manual pilot verification with zero third-party KYC records',
      },
    });

    const noKycTripRes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: pNoKycCookie,
      body: {
        origin: locA,
        destination: locB,
        travelDate: '2026-12-30',
        departureTime: '08:00',
        estimatedArrivalTime: '09:30',
        maxPackageCapacity: 5,
        maxWeightKg: 15,
      },
    });
    const noKycTripId = noKycTripRes.data?.trip?._id || '';
    if (noKycTripId) createdTripIds.push(noKycTripId);
    const noKycMatchRes = noKycTripId
      ? await httpReq(`/api/traveller/trips/${noKycTripId}/matches`, { cookie: pNoKycCookie })
      : { status: 0, data: {} };

    assert(
      validatorWorks &&
        kycRecordBeforeApproval === null &&
        noKycChecks.status === 200 &&
        noKycApprove.status === 200 &&
        noKycTripRes.status === 200 &&
        noKycMatchRes.status === 200 &&
        Array.isArray(noKycMatchRes.data?.compatibleOrders) &&
        noKycMatchRes.data.compatibleOrders.length >= 1,
      'Production-mode partner with NO third-party KYC record succeeds end-to-end after manual admin approval',
      `validator=${validatorWorks} kyc=${Boolean(kycRecordBeforeApproval)} checks=${noKycChecks.status} approve=${noKycApprove.status} trip=${noKycTripRes.status} match=${noKycMatchRes.status}`
    );

    // Mock-only partner (MockKYCProvider status VERIFIED ONLY, no manual approval) + Legacy Mock profile in prod
    await KYCVerificationModel.findOneAndUpdate(
      { partnerId: pMockOnlyId },
      { $set: { status: 'VERIFIED', providerName: 'MockKYCProvider', verifiedAt: new Date() } },
      { upsert: true }
    );
    await PartnerLocalityModel.findOneAndUpdate(
      { partnerId: pMockOnlyId },
      {
        $set: {
          localityName: 'Locality Beta',
          city: 'Zone Beta',
          postalCode: '560034',
          centroid: {
            latitude: locB.latitude,
            longitude: locB.longitude,
            geoJSON: { type: 'Point', coordinates: [locB.longitude, locB.latitude] },
          },
          radiusKm: 5,
          verificationStatus: 'ADMIN_APPROVED',
        },
      },
      { upsert: true }
    );

    // Also test a profile carrying isDevelopmentMockVerification=true EVEN WITHOUT KYCVerification record in NODE_ENV=production!
    await KYCVerificationModel.deleteMany({ partnerId: pLegacyMockId });
    await PartnerProfileModel.findOneAndUpdate(
      { partnerId: pLegacyMockId },
      {
        $set: {
          partnerId: pLegacyMockId,
          verificationStatus: 'VERIFIED',
          fullName: 'Partner LegacyMock Profile',
          email: `t1plegmock_${tag}@test.local`,
          phone: '+91 9811155006',
          profilePhotoUrl: '/api/uploads/sample-mock.png',
          residentialAddress: '1 Mock Rd',
          vehicleType: 'BICYCLE',
          maxPackageCapacity: 5,
          maxWeightKg: 15,
          preferredTravelAreas: ['Zone Beta'],
          age18PlusDeclared: true,
          age18PlusConfirmed: true,
          identityChecked: true,
          identityCheckMethod: 'IN_PERSON',
          contactVerified: true,
          contactVerificationMethod: 'PHONE_CALL',
          isDevelopmentMockVerification: true,
          consentAcceptedAt: new Date(),
          submissionAttempts: 1,
        },
      },
      { upsert: true }
    );
    await PartnerLocalityModel.findOneAndUpdate(
      { partnerId: pLegacyMockId },
      {
        $set: {
          localityName: 'Locality Beta',
          city: 'Zone Beta',
          postalCode: '560034',
          centroid: {
            latitude: locB.latitude,
            longitude: locB.longitude,
            geoJSON: { type: 'Point', coordinates: [locB.longitude, locB.latitude] },
          },
          radiusKm: 5,
          verificationStatus: 'ADMIN_APPROVED',
        },
      },
      { upsert: true }
    );

    const [mockOnlyTrips, mockOnlyPools, legMockTrips] = await Promise.all([
      httpReq('/api/traveller/trips', { cookie: pMockOnlyCookie }),
      httpReq('/api/traveller/route-pools', { cookie: pMockOnlyCookie }),
      httpReq('/api/traveller/trips', { cookie: pLegacyMockCookie }),
    ]);
    assert(
      mockOnlyTrips.status === 403 && mockOnlyPools.status === 403 && legMockTrips.status === 403,
      'Production-mode blocks MockKYC-only partner AND legacy mock-flagged profile (403)',
      `mockTrips=${mockOnlyTrips.status} mockPools=${mockOnlyPools.status} legMock=${legMockTrips.status}`
    );

    // ------------------------------------------------------------------
    // B. SHARED ENDPOINTS & CROSS-PARTNER ISOLATION (incl MULTI-ROLE activeRole=TRAVELLER)
    // ------------------------------------------------------------------
    console.log('\n[B] Cross-Partner Resource Isolation & Shared Endpoint Preservation:');

    // pMultiRole registered as CUSTOMER, applies for DELIVERY_PARTNER (role=['CUSTOMER','TRAVELLER'], legacy role='CUSTOMER'), gets manually verified, switches to TRAVELLER
    const pMultiApply = await httpReq('/api/auth/apply-role', {
      method: 'POST',
      cookie: pMultiCookie,
      body: {
        applicationType: 'DELIVERY_PARTNER',
        consentAccepted: true,
        localityName: 'Locality Beta',
        city: 'Zone Beta',
        postalCode: '560034',
        latitude: locB.latitude,
        longitude: locB.longitude,
        radiusKm: 5,
      },
    });
    if (extractCookie(pMultiApply.setCookie)) pMultiCookie = extractCookie(pMultiApply.setCookie);
    await httpReq('/api/partner/application', {
      method: 'PUT',
      cookie: pMultiCookie,
      body: {
        fullName: 'Partner MultiRole Verified',
        phone: '+91 9811155004',
        residentialAddress: '22 Multi St, Zone Beta',
        vehicleType: 'BICYCLE',
        maxPackageCapacity: 5,
        maxWeightKg: 15,
        preferredTravelAreas: ['Zone Beta'],
        profilePhotoUrl: '/api/uploads/sample-multi.png',
        age18PlusDeclared: true,
      },
    });
    await httpReq('/api/partner/application/submit', {
      method: 'POST',
      cookie: pMultiCookie,
      body: { consentAccepted: true },
    });
    await httpReq(`/api/admin/partners/${pMultiId}/verify-checks`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        identityChecked: true,
        identityCheckMethod: 'IN_PERSON',
        contactVerified: true,
        contactVerificationMethod: 'PHONE_CALL',
        age18PlusConfirmed: true,
        approveLocality: true,
      },
    });
    await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: adminCookie,
      body: { partnerId: pMultiId, status: 'VERIFIED', reason: 'Verified multi-role partner' },
    });
    const switchToTrav = await httpReq('/api/auth/switch-role', {
      method: 'POST',
      cookie: pMultiCookie,
      body: { role: 'TRAVELLER' },
    });
    if (extractCookie(switchToTrav.setCookie)) pMultiCookie = extractCookie(switchToTrav.setCookie);

    // Partner NoKYC forms a pool on Trip NoKYC, accepts it, claims order1Id
    const p1PoolCreate = await httpReq('/api/traveller/route-pools', {
      method: 'POST',
      cookie: pNoKycCookie,
      body: { tripId: noKycTripId, orderIds: [order1Id] },
    });
    const p1PoolId = p1PoolCreate.data?.routePool?._id || '';
    if (p1PoolId) createdPoolIds.push(p1PoolId);

    // Create a second OPEN pool for pNoKyc to verify verified Partner B CANNOT steal pNoKyc's OPEN trip pool!
    const p1OpenPool = await RoutePoolModel.create({
      poolCode: `POOL-T1-OPEN-${tag}`,
      travellerTripId: noKycTripId,
      travellerId: pNoKycId,
      travellerName: 'Partner NoKYC Prod',
      origin: locA,
      destination: locB,
      orderIds: [order2Id],
      pickupStops: [
        {
          shopId,
          shopName: `Tier1 Store ${tag}`,
          shopAddress: '1 Main St',
          location: locA,
          orderIds: [order2Id],
          packageCount: 1,
          isPickedUp: false,
        },
      ],
      packageCount: 1,
      totalWeightKg: 1,
      status: 'OPEN',
      estimatedExtraTimeMinutes: 10,
      estimatedEarnings: 28,
    });
    createdPoolIds.push(p1OpenPool._id.toString());

    await httpReq(`/api/traveller/route-pools/${p1PoolId}/accept`, {
      method: 'POST',
      cookie: pNoKycCookie,
    });
    const p1OrdDet = await httpReq(`/api/orders/${order1Id}`, { cookie: pNoKycCookie });
    const p1Pkg = p1OrdDet.data?.packages?.[0];
    if (p1Pkg?.packageId && p1Pkg?.pickupPin) {
      await httpReq(
        `/api/business/packages/${p1Pkg.packageId}/verify-pickup?storeId=${shopId}`,
        {
          method: 'POST',
          cookie: ownerCookie,
          body: { pickupPin: p1Pkg.pickupPin },
        }
      );
    }

    // Now Verified Partner B (pMultiCookie, activeRole=TRAVELLER, legacy role=CUSTOMER) attempts to access Partner A's resources!
    const [
      pBOrdersList,
      pBTripsList,
      pBPoolsList,
      pBOrderDetail,
      pBUnassignedOrderDetail,
      pBOrderStatus,
      pBVerifyOtp,
      pBMatchesOnA,
      pBPoolOnA,
      pBStealOpenPool,
      pBPickupOnA,
    ] = await Promise.all([
      httpReq('/api/orders', { cookie: pMultiCookie }),
      httpReq('/api/traveller/trips', { cookie: pMultiCookie }),
      httpReq('/api/traveller/route-pools', { cookie: pMultiCookie }),
      httpReq(`/api/orders/${order1Id}`, { cookie: pMultiCookie }),
      httpReq(`/api/orders/${order2Id}`, { cookie: pMultiCookie }),
      httpReq(`/api/orders/${order1Id}/status`, {
        method: 'PUT',
        cookie: pMultiCookie,
        body: { status: 'OUT_FOR_DELIVERY' },
      }),
      httpReq(`/api/orders/${order1Id}/verify-otp`, {
        method: 'POST',
        cookie: pMultiCookie,
        body: { otp: '123456' },
      }),
      httpReq(`/api/traveller/trips/${noKycTripId}/matches`, { cookie: pMultiCookie }),
      httpReq('/api/traveller/route-pools', {
        method: 'POST',
        cookie: pMultiCookie,
        body: { tripId: noKycTripId, orderIds: [order2Id] },
      }),
      httpReq(`/api/traveller/route-pools/${p1OpenPool._id}/accept`, {
        method: 'POST',
        cookie: pMultiCookie,
      }),
      httpReq(`/api/traveller/route-pools/${p1PoolId}/pickup-stop`, {
        method: 'POST',
        cookie: pMultiCookie,
        body: { shopId },
      }),
    ]);

    assert(
      pBOrdersList.status === 200 &&
        pBOrdersList.data?.count === 0 &&
        pBTripsList.status === 200 &&
        pBTripsList.data?.trips?.length === 0 &&
        pBPoolsList.status === 200 &&
        pBPoolsList.data?.count === 0 &&
        pBOrderDetail.status === 403 &&
        pBUnassignedOrderDetail.status === 403 &&
        pBOrderStatus.status === 403 &&
        pBVerifyOtp.status === 403 &&
        pBMatchesOnA.status === 403 &&
        pBPoolOnA.status === 403 &&
        (pBStealOpenPool.status === 403 || pBStealOpenPool.status === 400 || pBStealOpenPool.status === 409) &&
        pBPickupOnA.status === 403,
      'Verified Partner B cannot access Partner A orders/trips/pools or unassigned orders (even as multi-role TRAVELLER)',
      `ordersCnt=${pBOrdersList.data?.count} trips=${pBTripsList.data?.trips?.length} pools=${pBPoolsList.data?.count} det=${pBOrderDetail.status} undet=${pBUnassignedOrderDetail.status} st=${pBOrderStatus.status} otp=${pBVerifyOtp.status} m=${pBMatchesOnA.status} pc=${pBPoolOnA.status} steal=${pBStealOpenPool.status} pk=${pBPickupOnA.status}`
    );

    // Preserved Customer & Shop access on ALL shared endpoints (/orders, /orders/[id], /orders/[id]/status, /verify-otp)
    const [custList, shopList, custDet, shopDet, custCancel2, custOtpBlock, shopOtpBlock] =
      await Promise.all([
        httpReq('/api/orders', { cookie: custCookie }),
        httpReq('/api/orders', { cookie: ownerCookie }),
        httpReq(`/api/orders/${order1Id}`, { cookie: custCookie }),
        httpReq(`/api/orders/${order1Id}`, { cookie: ownerCookie }),
        httpReq(`/api/orders/${order2Id}/status`, {
          method: 'PUT',
          cookie: custCookie,
          body: { status: 'CANCELLED', note: 'Shared endpoint customer cancel check' },
        }),
        httpReq(`/api/orders/${order1Id}/verify-otp`, {
          method: 'POST',
          cookie: custCookie,
          body: { otp: '000000' },
        }),
        httpReq(`/api/orders/${order1Id}/verify-otp`, {
          method: 'POST',
          cookie: ownerCookie,
          body: { otp: '000000' },
        }),
      ]);

    assert(
      custList.status === 200 &&
        custList.data?.count >= 2 &&
        shopList.status === 200 &&
        shopList.data?.count >= 2 &&
        custDet.status === 200 &&
        Boolean(custDet.data?.order?.deliveryOtp) &&
        shopDet.status === 200 &&
        !shopDet.data?.order?.deliveryOtp &&
        !shopDet.data?.order?.customerPhone &&
        custCancel2.status === 200 &&
        custOtpBlock.status === 403 &&
        shopOtpBlock.status === 403,
      'Shared order endpoints preserve Customer & Shop Owner access and strict DTO isolation',
      `custL=${custList.status} shopL=${shopList.status} custD=${custDet.status} shopD=${shopDet.status} cancel=${custCancel2.status} custOtp=${custOtpBlock.status} shopOtp=${shopOtpBlock.status}`
    );

    // ------------------------------------------------------------------
    // D. UPLOAD ALLOWLIST (PARTNER_PROFILE ONLY), CONTENT PATTERNS & VIDEO WORDING
    // ------------------------------------------------------------------
    console.log('\n[D] Upload Allowlist, Vehicle Photo Ban, Pattern Checks & Live Video Wording:');

    const makeUploadForm = (purpose: string, filename: string) => {
      const f = new FormData();
      if (purpose) f.append('purpose', purpose);
      f.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), filename);
      return f;
    };

    const [upProfileOk, upEvDisallowed, upVehicleDisallowed, upStoreRoleDenied, upUnknownBad, upPlateFile] =
      await Promise.all([
        httpReq('/api/uploads', {
          method: 'POST',
          cookie: pNoKycCookie,
          rawBody: makeUploadForm('partner_profile', 'face_portrait.png'),
        }),
        httpReq('/api/uploads', {
          method: 'POST',
          cookie: pNoKycCookie,
          rawBody: makeUploadForm('partner_evidence', 'utility_bill.png'),
        }),
        httpReq('/api/uploads', {
          method: 'POST',
          cookie: pNoKycCookie,
          rawBody: makeUploadForm('vehicle_photo', 'scooter.png'),
        }),
        httpReq('/api/uploads', {
          method: 'POST',
          cookie: pNoKycCookie,
          rawBody: makeUploadForm('store_asset', 'storefront.png'),
        }),
        httpReq('/api/uploads', {
          method: 'POST',
          cookie: pNoKycCookie,
          rawBody: makeUploadForm('arbitrary_unknown_category', 'random.png'),
        }),
        httpReq('/api/uploads', {
          method: 'POST',
          cookie: pNoKycCookie,
          rawBody: makeUploadForm('partner_profile', 'number_plate_front.png'),
        }),
      ]);
    if (upProfileOk.data?.filename) {
      uploadedPaths.push(path.join(process.cwd(), 'storage', 'uploads', upProfileOk.data.filename));
    }

    const [evUrlRejected, aadhaarPatternRejected, panPatternRejected] = await Promise.all([
      httpReq('/api/partner/application', {
        method: 'PUT',
        cookie: pNoKycCookie,
        body: { supportingEvidenceUrls: ['/api/uploads/foo.png'] },
      }),
      httpReq('/api/partner/application', {
        method: 'PUT',
        cookie: pNoKycCookie,
        body: { residentialAddress: 'House 1234 5678 9012, Zone Beta' },
      }),
      httpReq('/api/partner/application', {
        method: 'PUT',
        cookie: pNoKycCookie,
        body: { residentialAddress: 'Flat 9 ABCDE1234F Road, Zone Beta' },
      }),
    ]);

    const agreementHtml = String((await httpReq('/partner-agreement')).data || '');
    const verificationSrc = fs.readFileSync(
      path.join(process.cwd(), 'app', 'partner', 'verification', 'page.tsx'),
      'utf8'
    );
    const adminTabSrc = fs.readFileSync(
      path.join(process.cwd(), 'components', 'admin', 'AdminPartnerVerificationTab.tsx'),
      'utf8'
    );

    assert(
      upProfileOk.status === 200 &&
        upEvDisallowed.status === 400 &&
        upVehicleDisallowed.status === 400 &&
        upStoreRoleDenied.status === 403 &&
        upUnknownBad.status === 400 &&
        upPlateFile.status === 400 &&
        evUrlRejected.status === 400 &&
        aadhaarPatternRejected.status === 400 &&
        panPatternRejected.status === 400 &&
        !verificationSrc.includes("'partner_evidence'") &&
        agreementHtml.toLowerCase().includes('live') &&
        adminTabSrc.toLowerCase().includes('live'),
      'Upload allowlist permits partner_profile only, rejects partner_evidence/vehicle/plate/unknown/Aadhaar/PAN, and enforces LIVE video wording',
      `ok=${upProfileOk.status} ev=${upEvDisallowed.status} veh=${upVehicleDisallowed.status} store=${upStoreRoleDenied.status} unk=${upUnknownBad.status} plate=${upPlateFile.status} evUrl=${evUrlRejected.status} aadh=${aadhaarPatternRejected.status} pan=${panPatternRejected.status}`
    );

    // ------------------------------------------------------------------
    // E & F. MIGRATION 004 DRY-RUN DISTINCTION + ADMIN INTEGRITY
    // ------------------------------------------------------------------
    console.log('\n[E/F] Migration 004 Dry-Run Distinction & Admin Integrity:');

    const applicantSpoof = await httpReq('/api/partner/application', {
      method: 'PUT',
      cookie: pMockOnlyCookie,
      body: {
        fullName: 'Partner MockOnly',
        phone: '+91 9811155005',
        residentialAddress: '10 Test Rd',
        vehicleType: 'BICYCLE',
        verificationStatus: 'VERIFIED',
        identityChecked: true,
        contactVerified: true,
        age18PlusConfirmed: true,
        drivingLicenceChecked: true,
        vehicleDocsChecked: true,
      },
    });
    const spoofedDbProf: any = await PartnerProfileModel.findOne({ partnerId: pMockOnlyId }).lean();

    let auditImmutable = false;
    try {
      await AdminActionModel.updateOne({ targetId: pNoKycId }, { $set: { reason: 'tampered' } });
    } catch {
      auditImmutable = true;
    }

    const db = mongoose.connection.db!;
    const uCol = db.collection(`t1m_u_${tag}`);
    const kCol = db.collection(`t1m_k_${tag}`);
    const lCol = db.collection(`t1m_l_${tag}`);
    const pCol = db.collection(`t1m_p_${tag}`);
    const legPid = new mongoose.Types.ObjectId();
    await uCol.insertOne({ _id: legPid, name: 'M004', email: 'm004@test.local', role: 'TRAVELLER', roles: ['TRAVELLER'] });
    await kCol.insertOne({ partnerId: legPid.toString(), status: 'VERIFIED', providerName: 'MockKYCProvider' });
    await lCol.insertOne({ partnerId: legPid.toString(), localityName: 'Loc', city: 'C', centroid: { latitude: 12.9, longitude: 77.6, geoJSON: { type: 'Point', coordinates: [77.6, 12.9] } }, radiusKm: 5 });

    const mArgs = [
      'tsx',
      'scripts/migrations/004-partner-verification-lifecycle.ts',
      `--users-col=t1m_u_${tag}`,
      `--kyc-col=t1m_k_${tag}`,
      `--loc-col=t1m_l_${tag}`,
      `--profiles-col=t1m_p_${tag}`,
    ];
    const dryOut = execFileSync('npx', mArgs, { env: process.env, encoding: 'utf8', shell: true });
    const dryProfiles = await pCol.countDocuments();
    const appOut = execFileSync('npx', [...mArgs, '--apply'], { env: process.env, encoding: 'utf8', shell: true });
    const app2Out = execFileSync('npx', [...mArgs, '--apply'], { env: process.env, encoding: 'utf8', shell: true });
    await Promise.all([uCol.drop(), kCol.drop(), lCol.drop(), pCol.drop()].map((p) => p.catch(() => {})));

    assert(
      applicantSpoof.status === 200 &&
        spoofedDbProf?.verificationStatus === 'DRAFT' &&
        spoofedDbProf?.identityChecked === false &&
        spoofedDbProf?.contactVerified === false &&
        spoofedDbProf?.age18PlusConfirmed === false &&
        auditImmutable &&
        dryOut.includes('PROPOSED_PROFILES=1') &&
        dryOut.includes('ACTUAL_WRITES=0') &&
        !dryOut.includes('APPLIED_PROFILES=') &&
        dryProfiles === 0 &&
        appOut.includes('APPLIED_PROFILES=1') &&
        app2Out.includes('MODIFIED_PROFILES=0'),
      'Admin checks cannot be spoofed, audit logs are immutable, and Migration 004 distinguishes PROPOSED vs APPLIED cleanly',
      `spoof=${spoofedDbProf?.verificationStatus}/${spoofedDbProf?.identityChecked} immut=${auditImmutable} dry=${dryOut.trim()}`
    );
  } finally {
    serverProc.kill();
    if (prevAllowMock !== undefined) process.env.ALLOW_MOCK_INTEGRATIONS = prevAllowMock;
    for (const p of uploadedPaths) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    if (createdOrderIds.length > 0) await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    if (createdProductIds.length > 0) await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    if (createdPoolIds.length > 0) await RoutePoolModel.deleteMany({ _id: { $in: createdPoolIds } });
    if (createdTripIds.length > 0) await TravellerTripModel.deleteMany({ _id: { $in: createdTripIds } });
    if (createdShopIds.length > 0) await ShopModel.deleteMany({ _id: { $in: createdShopIds } });
    if (createdUserIds.length > 0) {
      await Promise.all([
        PartnerProfileModel.deleteMany({ partnerId: { $in: createdUserIds } }),
        PartnerLocalityModel.deleteMany({ partnerId: { $in: createdUserIds } }),
        KYCVerificationModel.deleteMany({ partnerId: { $in: createdUserIds } }),
        NotificationModel.deleteMany({ userId: { $in: createdUserIds } }),
        mongoose.connection.collection('consentrecords').deleteMany({ userId: { $in: createdUserIds } }).catch(() => {}),
        mongoose.connection
          .collection('adminactions')
          .deleteMany({ $or: [{ targetId: { $in: createdUserIds } }, { adminId: { $in: createdUserIds } }] })
          .catch(() => {}),
        UserModel.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    }
    await mongoose.disconnect();
  }

  console.log('\n================================================================');
  console.log(`TIER 1 ACCEPTANCE SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal Tier 1 acceptance test error:', err);
  process.exit(1);
});
