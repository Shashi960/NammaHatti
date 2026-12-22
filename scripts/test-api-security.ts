/**
 * Phase 1 Real HTTP API Authorization, Concurrency, and Data-Integrity Test Suite.
 * Spawns Next.js server against an isolated test port and verifies real HTTP cookies,
 * CSRF defenses, RBAC, atomic checkout/stock, route-pool locking, and OTP security.
 */
import { spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { createLocation } from '../types/location';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { InventoryReservationModel } from '../models/InventoryReservation';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { KYCVerificationModel } from '../models/KYCVerification';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { NotificationModel } from '../models/Notification';
import { AdminActionModel } from '../models/AdminAction';
import { ReviewModel } from '../models/Review';
import { ProblemReportModel } from '../models/ProblemReport';
import { decryptOtp } from '../lib/crypto';

const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';

let passed = 0;
let failed = 0;
const testTag = `apitest_${Date.now()}`;

function assert(cond: boolean, name: string, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  const match = setCookieHeader.match(/lm_session=[^;]+/);
  return match ? match[0] : '';
}

async function httpReq(
  path: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}
) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: opts.method || 'GET',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookie: res.headers.get('set-cookie') };
}

async function waitForServerReady(timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Test Next.js server did not become ready in time');
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 1 REAL HTTP & CONCURRENCY SECURITY TEST SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);
  await CheckoutSessionModel.syncIndexes();

  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)],
    {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ALLOW_HTTP_LOCAL: 'true',
        ALLOW_MOCK_INTEGRATIONS: 'true',
        JWT_SECRET:
          process.env.JWT_SECRET ||
          'waybasket-integration-test-secret-minimum-64-characters-long-123456',
        PIN_SECRET:
          process.env.PIN_SECRET ||
          'waybasket-api-security-pin-secret-minimum-64-chars-xyz987654321',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdTripIds: string[] = [];
  const createdPoolIds: string[] = [];

  try {
    await waitForServerReady();
    const healthRes = await httpReq('/api/health');
    if (process.env.REQUIRE_DB_TRANSACTIONS === 'true') {
      assert(
        healthRes.status === 200 && healthRes.data?.transactionsSupported === true,
        'MongoDB replica set (rs0) active: /api/health reports transactionsSupported === true'
      );
    }
    console.log(`\nServer ready at ${BASE_URL} (transactionsSupported=${healthRes.data?.transactionsSupported})\n`);

    // ------------------------------------------------------------------
    // 1. PUBLIC ADMIN REGISTRATION REJECTION & AUTH FLOW
    // ------------------------------------------------------------------
    console.log('[1] Auth, Registration RBAC & Suspension:');
    const adminReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Evil Hacker',
        email: `evil_${testTag}@test.local`,
        password: 'Password123!',
        phone: '+91 9999999999',
        role: 'ADMIN',
        consentAccepted: true,
      },
    });
    assert(adminReg.status === 403, 'Public ADMIN registration strictly rejected (403)');

    // Provision controlled admin in DB + sign in
    const adminPass = 'AdminPass123!';
    const adminDoc = await UserModel.create({
      name: 'Test Admin',
      email: `admin_${testTag}@test.local`,
      passwordHash: await hashPassword(adminPass),
      phone: '+91 9000000999',
      role: 'ADMIN',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    createdUserIds.push(adminDoc._id.toString());

    const adminLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: adminDoc.email, password: adminPass },
    });
    const adminCookie = extractCookie(adminLogin.setCookie);
    assert(adminLogin.status === 200 && Boolean(adminCookie), 'Provisioned admin signs in cleanly');

    // Register customer via public API
    const custEmail = `cust_${testTag}@test.local`;
    const custReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Priya Customer',
        email: custEmail,
        password: 'Password123!',
        phone: '+91 9888888881',
        role: 'CUSTOMER',
        consentAccepted: true,
      },
    });
    const custCookie = extractCookie(custReg.setCookie);
    const custId = custReg.data?.user?.userId;
    if (custId) createdUserIds.push(custId);
    assert(custReg.status === 200 && custReg.data?.user?.role === 'CUSTOMER', 'Public CUSTOMER registration works');

    // CSRF Origin Check
    const csrfRes = await httpReq('/api/notifications', {
      method: 'PUT',
      cookie: custCookie,
      headers: { Origin: 'https://malicious-site.example' },
    });
    assert(csrfRes.status === 403, 'Cross-origin CSRF request rejected with 403');

    // Suspend user -> immediate access block even with previously issued cookie
    const suspRes = await httpReq('/api/admin/users', {
      method: 'PUT',
      cookie: adminCookie,
      body: { userId: custId, status: 'SUSPENDED' },
    });
    assert(suspRes.status === 200, 'Admin suspends customer');

    const blockedOrdersRes = await httpReq('/api/orders', { cookie: custCookie });
    assert(
      blockedOrdersRes.status === 401,
      'Suspended customer JWT is immediately rejected (401)'
    );

    // Re-activate and login fresh
    await httpReq('/api/admin/users', {
      method: 'PUT',
      cookie: adminCookie,
      body: { userId: custId, status: 'ACTIVE' },
    });
    const custRelogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: custEmail, password: 'Password123!' },
    });
    const activeCustCookie = extractCookie(custRelogin.setCookie);
    assert(custRelogin.status === 200 && Boolean(activeCustCookie), 'Re-activated customer signs in');

    // ------------------------------------------------------------------
    // 2. SHOP PRIVACY, VERIFICATION, CHECKOUT & CONCURRENT INVENTORY
    // ------------------------------------------------------------------
    console.log('\n[2] Shop Privacy, Price Integrity & Concurrent Stock:');
    const shopOwnerEmail = `shop_${testTag}@test.local`;
    const shopOwnerReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Shop Owner Private',
        email: shopOwnerEmail,
        password: 'Password123!',
        phone: '+91 9777777771',
        role: 'SHOP',
        consentAccepted: true,
      },
    });
    const shopCookie = extractCookie(shopOwnerReg.setCookie);
    createdUserIds.push(shopOwnerReg.data.user.userId);

    const locShopA = createLocation({
      formattedAddress: 'Shop A Street, Town A',
      latitude: 12.9716,
      longitude: 77.5946,
      city: 'Town A',
    });
    const locDestB = createLocation({
      formattedAddress: 'Customer Home, Town B',
      latitude: 12.9352,
      longitude: 77.6245,
      city: 'Town B',
    });

    const shopCreateRes = await httpReq('/api/shops', {
      method: 'POST',
      cookie: shopCookie,
      body: {
        businessName: `WayBasket Mart ${testTag}`,
        contactName: 'Secret Owner Name',
        phone: '+91 9777777771',
        email: shopOwnerEmail,
        category: 'Grocery',
        address: 'Shop A Street, Town A',
        location: locShopA,
      },
    });
    const shopAId = shopCreateRes.data?.shop?._id;
    const refreshedShopCookie = extractCookie(shopCreateRes.setCookie) || shopCookie;
    if (shopAId) createdShopIds.push(shopAId);
    assert(shopCreateRes.status === 200 && Boolean(shopAId), 'Shop registered cleanly');
    assert(
      shopCreateRes.data?.shop?.rating === null && shopCreateRes.data?.shop?.reviewCount === 0,
      'Newly created shop has null rating and 0 reviewCount until real reviews exist'
    );

    // MED-01: ?all=true removed from /api/shops; dedicated /api/admin/shops enforces ADMIN role
    const publicAllRes = await httpReq('/api/shops?all=true');
    const adminOldAllRes = await httpReq('/api/shops?all=true', { cookie: adminCookie });
    assert(
      publicAllRes.status === 403 && adminOldAllRes.status === 403,
      'MED-01: GET /api/shops?all=true rejected for both public and admin callers (403)'
    );

    const custAdminShopsRes = await httpReq('/api/admin/shops', { cookie: activeCustCookie });
    const adminShopsRes = await httpReq('/api/admin/shops', { cookie: adminCookie });
    const adminSeesPendingShop = (adminShopsRes.data?.shops || []).some((s: any) => s._id === shopAId);
    assert(
      custAdminShopsRes.status === 403 && adminShopsRes.status === 200 && adminSeesPendingShop,
      'Dedicated /api/admin/shops enforces ADMIN role and lists all shops'
    );

    // Unverified shop rejected at checkout & HIGH-01 product isolation
    const prodCreateRes = await httpReq('/api/products', {
      method: 'POST',
      cookie: refreshedShopCookie,
      body: {
        name: 'Organic Rice 5kg',
        categoryId: 'grocery',
        categoryName: 'Grocery',
        price: 450,
        stock: 2,
        unit: 'bag',
        weightKg: 5,
      },
    });
    const prodAId = prodCreateRes.data?.product?._id;
    if (prodAId) createdProductIds.push(prodAId);
    assert(prodCreateRes.status === 200 && Boolean(prodAId), 'Product created by shop owner');
    assert(prodCreateRes.data?.product?.__v === undefined, 'Product creation DTO strips __v');

    const publicProdListUnverified = await httpReq(`/api/products?shopId=${shopAId}`);
    const publicProdDetailUnverified = await httpReq(`/api/products/${prodAId}`);
    const ownerProdDetailUnverified = await httpReq(`/api/products/${prodAId}`, {
      cookie: refreshedShopCookie,
    });
    assert(
      publicProdListUnverified.status === 200 &&
        (publicProdListUnverified.data?.products?.length ?? 1) === 0 &&
        publicProdDetailUnverified.status === 404 &&
        ownerProdDetailUnverified.status === 200,
      'HIGH-01: Unverified shop products hidden from public /api/products?shopId and /api/products/[id]'
    );

    const unverifiedCheckout = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: activeCustCookie,
      body: {
        deliveryLocation: locDestB,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodAId, quantity: 1 }],
      },
    });
    assert(unverifiedCheckout.status === 400, 'Checkout from UNVERIFIED shop rejected (400)');

    // Admin verifies Shop A
    await httpReq('/api/admin/verify-shop', {
      method: 'POST',
      cookie: adminCookie,
      body: { shopId: shopAId, status: 'VERIFIED' },
    });

    // Public shop DTO strips private email/phone/ownerId
    const pubShopDetail = await httpReq(`/api/shops/${shopAId}`);
    assert(
      pubShopDetail.status === 200 &&
        !pubShopDetail.data?.shop?.email &&
        !pubShopDetail.data?.shop?.phone &&
        !pubShopDetail.data?.shop?.ownerId,
      'Public shop detail strips private owner email, phone, and ownerId'
    );

    // Owner can edit existing shop details; unauthorized user is blocked
    const editShopRes = await httpReq(`/api/shops/${shopAId}`, {
      method: 'PUT',
      cookie: refreshedShopCookie,
      body: {
        openingTime: '07:30',
        minOrderAmount: 99,
        landmark: 'Near Main Junction',
      },
    });
    assert(
      editShopRes.status === 200 &&
        editShopRes.data?.shop?.openingTime === '07:30' &&
        editShopRes.data?.shop?.minOrderAmount === 99 &&
        editShopRes.data?.shop?.landmark === 'Near Main Junction',
      'Shop owner updates existing shop details cleanly'
    );

    const unauthEditShop = await httpReq(`/api/shops/${shopAId}`, {
      method: 'PUT',
      cookie: activeCustCookie,
      body: { businessName: 'Hijacked Shop' },
    });
    assert(unauthEditShop.status === 403, 'Non-owner blocked from editing another shop (403)');

    // Price manipulation rejected
    const tamperedPriceRes = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: activeCustCookie,
      body: {
        deliveryLocation: locDestB,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodAId, price: 1, quantity: 1 }],
      },
    });
    assert(tamperedPriceRes.status === 400, 'Client price manipulation rejected (400)');

    // Multi-shop rollback test: create Shop B (verified) with stock 1, order 1 from Shop A + 5 from Shop B -> Shop A stock must stay 2
    const shopB = await ShopModel.create({
      ownerId: adminDoc._id.toString(),
      businessName: `Shop B ${testTag}`,
      contactName: 'Owner B',
      phone: '+91 9111111111',
      email: `shopb_${testTag}@test.local`,
      category: 'Bakery',
      address: 'Road B',
      location: locShopA,
      verificationStatus: 'VERIFIED',
    });
    createdShopIds.push(shopB._id.toString());
    const prodB = await ProductModel.create({
      shopId: shopB._id.toString(),
      name: 'Artisan Loaf',
      categoryId: 'bakery',
      categoryName: 'Bakery',
      price: 120,
      stock: 1,
      unit: 'loaf',
      weightKg: 0.5,
      availability: 'IN_STOCK',
    });
    createdProductIds.push(prodB._id.toString());

    const partialFailCheckout = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: activeCustCookie,
      body: {
        deliveryLocation: locDestB,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [
          { productId: prodAId, quantity: 1 },
          { productId: prodB._id.toString(), quantity: 5 }, // exceeds stock 1
        ],
      },
    });
    const prodAAfterFail: any = await ProductModel.findById(prodAId).lean();
    assert(
      partialFailCheckout.status === 400 && prodAAfterFail?.stock === 2,
      'Multi-shop partial checkout failure rolls back Shop A stock to 2'
    );

    // Concurrent checkout test: 5 parallel requests for prodA (stock=2, qty=1 each)
    const concurrentCheckouts = await Promise.all(
      [1, 2, 3, 4, 5].map(() =>
        httpReq('/api/checkout', {
          method: 'POST',
          cookie: activeCustCookie,
          body: {
            deliveryLocation: locDestB,
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            items: [{ productId: prodAId, quantity: 1 }],
          },
        })
      )
    );
    const succeededCheckouts = concurrentCheckouts.filter((r) => r.status === 200);
    const failedCheckouts = concurrentCheckouts.filter((r) => r.status !== 200);
    for (const sc of succeededCheckouts) {
      for (const o of sc.data.orders || []) createdOrderIds.push(o._id);
    }
    const prodAAfterRace: any = await ProductModel.findById(prodAId).lean();
    assert(
      succeededCheckouts.length === 2 &&
        failedCheckouts.length === 3 &&
        prodAAfterRace?.stock === 0,
      `Concurrent checkout prevented oversell (${succeededCheckouts.length} succeeded, ${failedCheckouts.length} rejected, stock=${prodAAfterRace?.stock})`
    );

    // Idempotency key replay test & cancellation stock restoration
    const idempKey = `idem-${testTag}`;
    const firstOrderIdToCancel = createdOrderIds[0];
    const cancelRes = await httpReq(`/api/orders/${firstOrderIdToCancel}/status`, {
      method: 'PUT',
      cookie: activeCustCookie,
      body: { status: 'CANCELLED', note: 'Customer test cancel' },
    });
    const prodAAfterCancel: any = await ProductModel.findById(prodAId).lean();
    const doubleCancelRes = await httpReq(`/api/orders/${firstOrderIdToCancel}/status`, {
      method: 'PUT',
      cookie: activeCustCookie,
      body: { status: 'CANCELLED' },
    });
    const prodAAfterDoubleCancel: any = await ProductModel.findById(prodAId).lean();
    assert(
      cancelRes.status === 200 &&
        prodAAfterCancel?.stock === 1 &&
        doubleCancelRes.status === 409 &&
        prodAAfterDoubleCancel?.stock === 1,
      'Order cancellation restores stock exactly once (no duplicate restoration)'
    );

    // Idempotent checkout replay on restored stock=1
    const idemReq1 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: activeCustCookie,
      body: {
        idempotencyKey: idempKey,
        deliveryLocation: locDestB,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodAId, quantity: 1 }],
      },
    });
    const idemReq2 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: activeCustCookie,
      body: {
        idempotencyKey: idempKey,
        deliveryLocation: locDestB,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodAId, quantity: 1 }],
      },
    });
    for (const o of idemReq1.data?.orders || []) createdOrderIds.push(o._id);
    assert(
      idemReq1.status === 200 &&
        idemReq2.status === 200 &&
        idemReq2.data?.idempotentReplay === true &&
        idemReq1.data?.checkoutSessionId === idemReq2.data?.checkoutSessionId,
      'Idempotency key prevents duplicate orders on retry'
    );

    // ------------------------------------------------------------------
    // 3. LOCALITY GATE, ROUTE POOL RACE CONDITION & OTP SECURITY
    // ------------------------------------------------------------------
    console.log('\n[3] Locality Approval Gate, Route-Pool Concurrency & OTP:');
    const registerTraveller = async (idx: number) => {
      const email = `trav${idx}_${testTag}@test.local`;
      const reg = await httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: `Traveller ${idx}`,
          email,
          password: 'Password123!',
          phone: `+91 966666660${idx}`,
          role: 'TRAVELLER',
          consentAccepted: true,
        },
      });
      createdUserIds.push(reg.data.user.userId);
      return { id: reg.data.user.userId, cookie: extractCookie(reg.setCookie) };
    };

    const t1 = await registerTraveller(1);
    const t2 = await registerTraveller(2);

    // Customer cannot access traveller trips or pools
    const custTripsRes = await httpReq('/api/traveller/trips', { cookie: activeCustCookie });
    const custPoolsRes = await httpReq('/api/traveller/route-pools', { cookie: activeCustCookie });
    assert(
      custTripsRes.status === 403 && custPoolsRes.status === 403,
      'Customer blocked from traveller trips and route-pools endpoints (403)'
    );

    // T1 & T2 submit Stage B delivery partner applications & residential locality (pending manual checks)
    for (const [idx, trav] of [t1, t2].entries()) {
      await httpReq('/api/partner/application', {
        method: 'PUT',
        cookie: trav.cookie,
        body: {
          fullName: `Traveller ${idx + 1}`,
          phone: `+91 966666660${idx + 1}`,
          residentialAddress: '20 Test Lane, Town B',
          vehicleType: 'BICYCLE',
          maxPackageCapacity: 5,
          maxWeightKg: 15,
          preferredTravelAreas: ['Town B'],
          profilePhotoUrl: '/api/uploads/sample-partner.png',
          age18PlusDeclared: true,
          locality: {
            localityName: 'Town B Verified',
            city: 'Town B',
            postalCode: '560034',
            latitude: locDestB.latitude,
            longitude: locDestB.longitude,
            radiusKm: 5,
          },
        },
      });
      await httpReq('/api/partner/application/submit', {
        method: 'POST',
        cookie: trav.cookie,
        body: { consentAccepted: true },
      });
    }

    // Unverified traveller cannot form route pool OR declare operational trips
    const readyOrderId = createdOrderIds[1]; // the second active order from concurrent batch
    await httpReq(`/api/orders/${readyOrderId}/status`, {
      method: 'PUT',
      cookie: refreshedShopCookie,
      body: { status: 'SHOP_CONFIRMED' },
    });
    await httpReq(`/api/orders/${readyOrderId}/status`, {
      method: 'PUT',
      cookie: refreshedShopCookie,
      body: { status: 'PREPARING' },
    });
    await httpReq(`/api/orders/${readyOrderId}/status`, {
      method: 'PUT',
      cookie: refreshedShopCookie,
      body: { status: 'READY_FOR_PICKUP' },
    });

    const unverifiedPoolAttempt = await httpReq('/api/traveller/route-pools', {
      method: 'POST',
      cookie: t1.cookie,
      body: { tripId: '000000000000000000000001', orderIds: [readyOrderId] },
    });
    assert(
      unverifiedPoolAttempt.status === 403,
      'Unverified traveller blocked from forming route pool (403)'
    );

    // Admin completes manual verification checks and approves both travellers
    for (const tid of [t1.id, t2.id]) {
      await httpReq(`/api/admin/partners/${tid}/verify-checks`, {
        method: 'POST',
        cookie: adminCookie,
        body: {
          identityChecked: true,
          identityCheckMethod: 'IN_PERSON',
          contactVerified: true,
          contactVerificationMethod: 'PHONE_CALL',
          age18PlusConfirmed: true,
          vehicleDocsChecked: true,
          approveLocality: true,
        },
      });
      await httpReq('/api/admin/verify-traveller', {
        method: 'POST',
        cookie: adminCookie,
        body: { partnerId: tid, status: 'VERIFIED', reason: 'Manual pilot checks approved' },
      });
    }

    // Now verified T1 & T2 create operational trips
    const trip1Res = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: t1.cookie,
      body: {
        origin: locShopA,
        destination: locDestB,
        travelDate: '2026-12-08',
        departureTime: '09:00',
        estimatedArrivalTime: '10:00',
        maxPackageCapacity: 3,
        maxWeightKg: 15,
      },
    });
    const trip2Res = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: t2.cookie,
      body: {
        origin: locShopA,
        destination: locDestB,
        travelDate: '2026-12-08',
        departureTime: '09:15',
        estimatedArrivalTime: '10:15',
        maxPackageCapacity: 3,
        maxWeightKg: 15,
      },
    });
    const trip1Id = trip1Res.data?.trip?._id;
    const trip2Id = trip2Res.data?.trip?._id;
    if (trip1Id) createdTripIds.push(trip1Id);
    if (trip2Id) createdTripIds.push(trip2Id);

    // Traveller attempts to self-overwrite verified locality -> must stay PENDING_VERIFICATION and NOT alter active approved locality!
    const selfLocReq = await httpReq('/api/traveller/locality', {
      method: 'POST',
      cookie: t1.cookie,
      body: {
        localityName: 'Hijacked Distant Hub',
        city: 'Far City',
        latitude: 13.5,
        longitude: 78.2,
        radiusKm: 7,
      },
    });
    const t1LocalityAfterSelf: any = await PartnerLocalityModel.findOne({ partnerId: t1.id }).lean();
    assert(
      selfLocReq.status === 200 &&
        t1LocalityAfterSelf?.localityName === 'Town B Verified' &&
        t1LocalityAfterSelf?.pendingChange?.status === 'PENDING_VERIFICATION',
      'Traveller locality change stays PENDING_VERIFICATION without overwriting approved locality'
    );

    // Both T1 and T2 create candidate OPEN pools for readyOrderId, then race to accept simultaneously!
    const pool1Res = await httpReq('/api/traveller/route-pools', {
      method: 'POST',
      cookie: t1.cookie,
      body: { tripId: trip1Id, orderIds: [readyOrderId] },
    });
    const pool2Res = await httpReq('/api/traveller/route-pools', {
      method: 'POST',
      cookie: t2.cookie,
      body: { tripId: trip2Id, orderIds: [readyOrderId] },
    });
    const pool1Id = pool1Res.data?.routePool?._id;
    const pool2Id = pool2Res.data?.routePool?._id;
    if (pool1Id) createdPoolIds.push(pool1Id);
    if (pool2Id) createdPoolIds.push(pool2Id);

    const [accept1, accept2] = await Promise.all([
      httpReq(`/api/traveller/route-pools/${pool1Id}/accept`, { method: 'POST', cookie: t1.cookie }),
      httpReq(`/api/traveller/route-pools/${pool2Id}/accept`, { method: 'POST', cookie: t2.cookie }),
    ]);

    const acceptedWinner = accept1.status === 200 ? { t: t1, poolId: pool1Id } : { t: t2, poolId: pool2Id };
    const acceptedLoser = accept1.status === 200 ? accept2 : accept1;
    assert(
      (accept1.status === 200 || accept2.status === 200) &&
        !(accept1.status === 200 && accept2.status === 200) &&
        acceptedLoser.status === 409,
      `Simultaneous route pool accept allowed exactly 1 winner and rejected competitor (${acceptedLoser.status})`
    );

    // Verify OTP security rules
    const winnerOrderView = await httpReq(`/api/orders/${readyOrderId}`, {
      cookie: acceptedWinner.t.cookie,
    });
    assert(
      winnerOrderView.status === 200 && winnerOrderView.data?.order?.deliveryOtp === undefined,
      'Traveller GET /api/orders/[id] never leaks deliveryOtp'
    );

    // OTP rejected before pickup & HIGH-02 Admin never sees deliveryOtp
    const adminOrderView = await httpReq(`/api/orders/${readyOrderId}`, { cookie: adminCookie });
    assert(
      adminOrderView.status === 200 &&
        adminOrderView.data?.order?.deliveryOtp === undefined &&
        !('deliveryOtpHash' in (adminOrderView.data?.order || {})) &&
        !('deliveryOtpEncrypted' in (adminOrderView.data?.order || {})),
      'HIGH-02: Admin GET /api/orders/[id] never exposes deliveryOtp'
    );

    const custOrderView = await httpReq(`/api/orders/${readyOrderId}`, { cookie: activeCustCookie });
    const actualOtp = custOrderView.data?.order?.deliveryOtp;
    assert(typeof actualOtp === 'string' && actualOtp.length === 6, 'Customer receives 6-digit decrypted OTP');

    const earlyOtpRes = await httpReq(`/api/orders/${readyOrderId}/verify-otp`, {
      method: 'POST',
      cookie: acceptedWinner.t.cookie,
      body: { otp: actualOtp },
    });
    assert(earlyOtpRes.status === 400, 'OTP rejected when order is not yet PICKED_UP / OUT_FOR_DELIVERY');

    // Cancelled order OTP rejected
    const cancelledOtpRes = await httpReq(`/api/orders/${firstOrderIdToCancel}/verify-otp`, {
      method: 'POST',
      cookie: adminCookie,
      body: { otp: '123456' },
    });
    assert(cancelledOtpRes.status === 400, 'Cancelled order OTP verification rejected');

    // Pickup handover via Phase 7 Shop Pickup PIN verification (direct pickup-stop bypass blocked)
    const winnerOrdView = await httpReq(`/api/orders/${readyOrderId}`, {
      cookie: acceptedWinner.t.cookie,
    });
    const winnerPkg = winnerOrdView.data?.packages?.[0];
    const bypassPickupRes = await httpReq(
      `/api/traveller/route-pools/${acceptedWinner.poolId}/pickup-stop`,
      {
        method: 'POST',
        cookie: acceptedWinner.t.cookie,
        body: { shopId: shopAId },
      }
    );
    const pickupRes = await httpReq(
      `/api/business/packages/${winnerPkg?.packageId}/verify-pickup?storeId=${shopAId}`,
      {
        method: 'POST',
        cookie: shopCookie,
        body: { pickupPin: winnerPkg?.pickupPin },
      }
    );
    assert(
      bypassPickupRes.status === 403 && pickupRes.status === 200,
      'Direct pickup-stop bypass rejected (403) while Shop Pickup PIN handover marks package & order PICKED_UP'
    );

    // Wrong OTP attempt
    const wrongOtpRes = await httpReq(`/api/orders/${readyOrderId}/verify-otp`, {
      method: 'POST',
      cookie: acceptedWinner.t.cookie,
      body: { otp: actualOtp === '000000' ? '111111' : '000000' },
    });
    assert(wrongOtpRes.status === 400, 'Incorrect OTP rejected (400)');

    // Valid OTP completes once, strips OTP from response, blocks replay
    const validOtpRes = await httpReq(`/api/orders/${readyOrderId}/verify-otp`, {
      method: 'POST',
      cookie: acceptedWinner.t.cookie,
      body: { otp: actualOtp },
    });
    const replayOtpRes = await httpReq(`/api/orders/${readyOrderId}/verify-otp`, {
      method: 'POST',
      cookie: acceptedWinner.t.cookie,
      body: { otp: actualOtp },
    });
    assert(
      validOtpRes.status === 200 &&
        validOtpRes.data?.order?.deliveryOtp === undefined &&
        replayOtpRes.status === 409,
      'Valid OTP completes order once, omits OTP from response, and blocks replay (409)'
    );

    // ------------------------------------------------------------------
    // 4. NOTIFICATION & REVIEW OWNERSHIP
    // ------------------------------------------------------------------
    console.log('\n[4] Notification & Review Authorization:');
    const t1Notifs = await httpReq('/api/notifications', { cookie: t1.cookie });
    const firstNotifId = t1Notifs.data?.notifications?.[0]?._id;
    if (firstNotifId) {
      const crossRead = await httpReq(`/api/notifications/${firstNotifId}/read`, {
        method: 'POST',
        cookie: t2.cookie,
      });
      assert(crossRead.status === 404, 'Unauthorized user cannot mark another user notification read');
    }

    const fakeReviewRes = await httpReq('/api/reviews', {
      method: 'POST',
      cookie: t2.cookie,
      body: {
        orderId: readyOrderId,
        targetType: 'SHOP',
        targetId: shopAId,
        rating: 1,
        comment: 'Unauthorized review',
      },
    });
    assert(fakeReviewRes.status === 403, 'Non-customer user blocked from posting shop review (403)');

    // Valid customer review updates rating from null -> 5 and DTOs omit __v
    const validReviewRes = await httpReq('/api/reviews', {
      method: 'POST',
      cookie: activeCustCookie,
      body: {
        orderId: readyOrderId,
        targetType: 'SHOP',
        targetId: shopAId,
        rating: 5,
        comment: 'Genuine fast route delivery!',
      },
    });
    const reviewsListRes = await httpReq(`/api/reviews?targetId=${shopAId}&targetType=SHOP`);
    const shopAfterReview = await httpReq(`/api/shops/${shopAId}`);
    assert(
      validReviewRes.status === 200 &&
        validReviewRes.data?.review?.__v === undefined &&
        reviewsListRes.data?.reviews?.[0]?.__v === undefined &&
        shopAfterReview.data?.shop?.rating === 5 &&
        shopAfterReview.data?.shop?.reviewCount === 1,
      'Valid review DTO strips __v and computes real shop rating from null -> 5'
    );

    // Report, Notification, Trip, RoutePool & BusinessRules DTO allowlists strip __v
    const repRes = await httpReq('/api/reports', {
      method: 'POST',
      cookie: activeCustCookie,
      body: {
        orderId: readyOrderId,
        category: 'OTHER',
        description: 'Testing DTO sanitization on problem reports',
      },
    });
    const adminRepList = await httpReq('/api/admin/reports', { cookie: adminCookie });
    const tripList = await httpReq('/api/traveller/trips', { cookie: t1.cookie });
    const poolList = await httpReq('/api/traveller/route-pools', { cookie: acceptedWinner.t.cookie });
    const rulesRes = await httpReq('/api/admin/business-rules');
    assert(
      repRes.status === 200 &&
        repRes.data?.report?.__v === undefined &&
        adminRepList.data?.reports?.[0]?.__v === undefined &&
        t1Notifs.data?.notifications?.[0]?.__v === undefined &&
        tripList.data?.trips?.[0]?.__v === undefined &&
        poolList.data?.routePools?.[0]?.__v === undefined &&
        rulesRes.data?.rules?.__v === undefined,
      'HIGH-08: Explicit DTO allowlists strip __v across reports, notifications, trips, route-pools & rules'
    );

    console.log('\n================================================================');
    console.log(`HTTP SECURITY SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================');

    if (failed > 0) process.exitCode = 1;
  } finally {
    // Cleanup all test artifacts
    await Promise.all([
      UserModel.deleteMany({ _id: { $in: createdUserIds } }),
      ShopModel.deleteMany({ _id: { $in: createdShopIds } }),
      ProductModel.deleteMany({ _id: { $in: createdProductIds } }),
      OrderModel.deleteMany({ _id: { $in: createdOrderIds } }),
      CheckoutSessionModel.deleteMany({ customerId: { $in: createdUserIds } }),
      InventoryReservationModel.deleteMany({ customerId: { $in: createdUserIds } }),
      TravellerTripModel.deleteMany({ _id: { $in: createdTripIds } }),
      RoutePoolModel.deleteMany({ _id: { $in: createdPoolIds } }),
      PartnerProfileModel.deleteMany({ partnerId: { $in: createdUserIds } }),
      KYCVerificationModel.deleteMany({ partnerId: { $in: createdUserIds } }),
      PartnerLocalityModel.deleteMany({ partnerId: { $in: createdUserIds } }),
      NotificationModel.deleteMany({ userId: { $in: createdUserIds } }),
      mongoose.connection.collection('adminactions').deleteMany({ adminId: { $in: createdUserIds } }),
      ReviewModel.deleteMany({ authorId: { $in: createdUserIds } }),
      ProblemReportModel.deleteMany({ reporterId: { $in: createdUserIds } }),
    ]);

    if (serverProc && serverProc.pid && !serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('Fatal HTTP security test error:', err);
  process.exit(1);
});
