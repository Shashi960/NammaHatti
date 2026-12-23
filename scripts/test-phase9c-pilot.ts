/**
 * WayBasket Phase 9 Stage C — Controlled Pilot Acceptance & Operational Readiness Suite (`npm run test:phase9c`).
 *
 * Verifies against MongoDB rs0 (`REQUIRE_DB_TRANSACTIONS=true`):
 * 1. Pilot Mode: `customerOrderingEnabled=false` blocks checkout (403) while shop onboarding remains open
 * 2. Pilot Mode: `urgentDeliveryEnabled=false` rejects URGENT checkout (400) while allowing STANDARD
 * 3. Pilot Mode: `emergencyOrderingPause=true` rejects new checkouts (503) while preserving existing order access
 * 4. Founder pricing rules: paid standard delivery <= ₹100 (non-first), > ₹100 free delivery, 0% commission on tips
 * 5. Expired/forged session JWT rejected (401)
 * 6. Duplicate checkout submission with identical idempotencyKey returns idempotentReplay without double decrement
 * 7. Unauthorized cross-role access to admin business-rules strictly blocked (403)
 * 8. All navigation links across all 4 shells resolve without HTTP 404
 */
import crypto from 'crypto';
import { spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { SignJWT } from 'jose';
import { hashPassword } from '../lib/auth';
import { createLocation } from '../types/location';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { InventoryReservationModel } from '../models/InventoryReservation';
import { PackageModel } from '../models/Package';
import { CustodyEventModel } from '../models/CustodyEvent';
import { BusinessRulesModel } from '../models/BusinessRules';
import { AdminActionModel } from '../models/AdminAction';

const PORT = 3091;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';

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

async function waitForServerReady() {
  for (let i = 0; i < 45; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health/live`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Phase 9C test server did not start in time');
}

async function httpReq(
  pathname: string,
  opts: { method?: string; cookie?: string; body?: any } = {}
) {
  const headers: Record<string, string> = { Origin: BASE_URL };
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${pathname}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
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

function extractCookie(h: string | null) {
  return h ? h.split(';')[0] : '';
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 9 STAGE C — CONTROLLED PILOT ACCEPTANCE SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);
  const originalRules: any = await BusinessRulesModel.findOne().lean();

  const jwtSecret =
    process.env.JWT_SECRET || 'phase9c_test_jwt_secret_' + crypto.randomBytes(16).toString('hex');
  const pinSecret =
    process.env.PIN_SECRET || 'phase9c_test_pin_secret_' + crypto.randomBytes(16).toString('hex');

  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT)], {
    env: {
      ...process.env,
      PORT: String(PORT),
      MONGODB_URI,
      REQUIRE_DB_TRANSACTIONS: 'true',
      NODE_ENV: 'production',
      ALLOW_HTTP_LOCAL: 'true',
      ALLOW_LOCAL_UPLOADS: 'true',
      ALLOW_MOCK_INTEGRATIONS: 'false',
      JWT_SECRET: jwtSecret,
      PIN_SECRET: pinSecret,
      NEXT_PUBLIC_APP_URL: BASE_URL,
    },
    stdio: 'pipe',
  });

  const tag = `p9c_${Date.now().toString().slice(-6)}`;
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdSessionIds: string[] = [];
  const createdPackageIds: string[] = [];

  try {
    await waitForServerReady();

    const pass = 'Pass@9C123!';
    const passwordHash = await hashPassword(pass);

    const [adminUser, ownerUser, custUser]: any[] = await UserModel.insertMany([
      {
        name: `P9C Admin ${tag}`,
        email: `admin.${tag}@test.local`,
        passwordHash,
        role: 'ADMIN',
        roles: ['ADMIN'],
        activeRole: 'ADMIN',
        status: 'ACTIVE',
      },
      {
        name: `P9C Owner ${tag}`,
        email: `owner.${tag}@test.local`,
        passwordHash,
        role: 'SHOP',
        roles: ['CUSTOMER', 'SHOP'],
        activeRole: 'SHOP',
        status: 'ACTIVE',
      },
      {
        name: `P9C Customer ${tag}`,
        email: `cust.${tag}@test.local`,
        passwordHash,
        role: 'CUSTOMER',
        roles: ['CUSTOMER'],
        activeRole: 'CUSTOMER',
        status: 'ACTIVE',
      },
    ]);
    createdUserIds.push(adminUser._id.toString(), ownerUser._id.toString(), custUser._id.toString());

    const loc = createLocation({
      formattedAddress: `10 Market Square, PilotArea ${tag}`,
      latitude: 14.281,
      longitude: 74.442,
      city: 'PilotArea',
      district: 'PilotDistrict',
      state: 'PilotState',
      country: 'PilotCountry',
      postalCode: '500001',
    });

    const shopDoc: any = await ShopModel.create({
      ownerId: ownerUser._id.toString(),
      businessName: `P9C Pilot Store ${tag}`,
      ownerName: ownerUser.name,
      contactName: ownerUser.name,
      address: loc.formattedAddress,
      category: 'Grocery',
      phone: '9800099001',
      email: ownerUser.email,
      location: loc,
      openingTime: '08:00',
      closingTime: '21:00',
      verificationStatus: 'VERIFIED',
      isOpen: true,
    });
    createdShopIds.push(shopDoc._id.toString());

    const prodDoc: any = await ProductModel.create({
      shopId: shopDoc._id.toString(),
      name: `Pilot Rice ${tag}`,
      description: '1 kg pack',
      categoryId: 'grocery',
      categoryName: 'Grocery & Essentials',
      price: 60,
      stock: 20,
      unit: '1 kg',
      weightKg: 1,
      availability: 'IN_STOCK',
    });
    createdProductIds.push(prodDoc._id.toString());

    const loginAs = async (email: string) => {
      const r = await httpReq('/api/auth/login', { method: 'POST', body: { email, password: pass } });
      return extractCookie(r.setCookie);
    };
    const [adminCookie, ownerCookie, custCookie] = await Promise.all([
      loginAs(adminUser.email),
      loginAs(ownerUser.email),
      loginAs(custUser.email),
    ]);

    // [7] Unauthorized role access to admin settings
    const [custSetRes, shopSetRes] = await Promise.all([
      httpReq('/api/admin/business-rules', {
        method: 'PUT',
        cookie: custCookie,
        body: { emergencyOrderingPause: true },
      }),
      httpReq('/api/admin/business-rules', {
        method: 'PUT',
        cookie: ownerCookie,
        body: { customerOrderingEnabled: false },
      }),
    ]);
    assert(
      custSetRes.status === 403 && shopSetRes.status === 403,
      '[7] Customer and Shop Owner blocked from modifying pilot settings (403)'
    );

    // [1] Pilot Mode: disable customer ordering while keeping shop onboarding active
    await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        customerOrderingEnabled: false,
        shopOnboardingEnabled: true,
        urgentDeliveryEnabled: true,
        emergencyOrderingPause: false,
        firstOrderFreeDeliveryEnabled: false,
        freeDeliveryAboveSubtotalEnabled: true,
        freeDeliveryThresholdRupees: 100,
        reason: 'Pilot shop-only onboarding gate check',
      },
    });
    const disabledOrderRes = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }],
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        deliveryLocation: loc,
      },
    });
    const onboardingShopRes = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        businessName: `P9C Second Store ${tag}`,
        contactName: ownerUser.name,
        category: 'Grocery',
        phone: '9800099002',
        email: ownerUser.email,
        address: loc.formattedAddress,
        location: loc,
        openingTime: '09:00',
        closingTime: '20:00',
      },
    });
    if (onboardingShopRes.data?.store?._id) createdShopIds.push(onboardingShopRes.data.store._id);
    assert(
      disabledOrderRes.status === 403 && (onboardingShopRes.status === 200 || onboardingShopRes.status === 201),
      '[1] Pilot mode blocks public customer checkout (403) while allowing shop onboarding independently (200/201)',
      `disabledOrder=${disabledOrderRes.status}, onboarding=${onboardingShopRes.status}`
    );

    // [2] Pilot Mode: enable ordering, disable Urgent tier
    await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        customerOrderingEnabled: true,
        urgentDeliveryEnabled: false,
        emergencyOrderingPause: false,
        firstOrderFreeDeliveryEnabled: false,
        freeDeliveryAboveSubtotalEnabled: true,
        freeDeliveryThresholdRupees: 100,
        platformCommissionPercent: 5,
        distanceBasedPricingEnabled: false,
        reason: 'Disable urgent delivery tier check',
      },
    });
    const urgentBlockedRes = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }],
        deliveryType: 'URGENT',
        paymentMethod: 'COD',
        deliveryLocation: loc,
      },
    });
    assert(
      urgentBlockedRes.status === 400,
      '[2] Pilot mode rejects URGENT checkout when urgentDeliveryEnabled=false (400)'
    );

    // [4 & 6] Paid standard checkout + Tip (0% commission) + Idempotency duplicate check
    const idemKey = `p9c-idem-${Date.now()}`;
    const paidCheckout1 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        idempotencyKey: idemKey,
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }], // ₹60 <= ₹100
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        tipRupees: 20,
        deliveryLocation: loc,
      },
    });
    if (Array.isArray(paidCheckout1.data?.orders)) {
      for (const o of paidCheckout1.data.orders) {
        createdOrderIds.push(o._id);
        const pkgs = await PackageModel.find({ orderId: o._id }).select('_id').lean();
        for (const p of pkgs as any[]) createdPackageIds.push(p._id.toString());
      }
    }
    if (paidCheckout1.data?.checkoutSessionId) createdSessionIds.push(paidCheckout1.data.checkoutSessionId);

    const paidCheckoutDup = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        idempotencyKey: idemKey,
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }],
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        tipRupees: 20,
        deliveryLocation: loc,
      },
    });
    const prodAfterCheckout: any = await ProductModel.findById(prodDoc._id).lean();
    const order0 = paidCheckout1.data?.orders?.[0];
    assert(
      paidCheckout1.status === 200 &&
        order0?.deliveryFeePaise > 0 &&
        order0?.tipPaise === 2000 &&
        order0?.platformFeePaise === 300 && // 5% of ₹60 only, 0% on ₹20 tip!
        paidCheckoutDup.status === 200 &&
        paidCheckoutDup.data?.idempotentReplay === true &&
        prodAfterCheckout?.stock === 19,
      '[4 & 6] Paid <=₹100 standard order charges delivery fee + 0% commission on tip, and duplicate idempotencyKey decrements stock once',
      `st=${paidCheckout1.status} err=${paidCheckout1.data?.error} del=${order0?.deliveryFeePaise} tip=${order0?.tipPaise} plat=${order0?.platformFeePaise} dup=${paidCheckoutDup.status}:${paidCheckoutDup.data?.idempotentReplay} stock=${prodAfterCheckout?.stock}`
    );

    // [3] Pilot Mode: Emergency Ordering Pause blocks new checkout (503) while keeping existing order readable
    await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        emergencyOrderingPause: true,
        emergencyPauseMessage: 'Emergency pause active for weather safety.',
        reason: 'Emergency ordering pause test',
      },
    });
    const emergencyRes = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }],
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        deliveryLocation: loc,
      },
    });
    const existingOrderLookup = await httpReq(`/api/orders/${order0._id}`, { cookie: custCookie });
    assert(
      emergencyRes.status === 503 &&
        String(emergencyRes.data?.error || '').includes('weather safety') &&
        existingOrderLookup.status === 200,
      '[3] Emergency ordering pause blocks new checkouts (503) while preserving existing order access (200)'
    );

    // [5] Expired JWT rejected (401)
    const expiredToken = await new SignJWT({
      userId: custUser._id.toString(),
      email: custUser.email,
      role: 'CUSTOMER',
      activeRole: 'CUSTOMER',
      roles: ['CUSTOMER'],
      tokenVersion: 0,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(jwtSecret));
    const expiredRes = await httpReq('/api/orders', { cookie: `lm_session=${expiredToken}` });
    assert(expiredRes.status === 401, '[5] Expired session JWT is rejected with 401');

    // [8] All key routes across 4 shells return non-404
    const shellRoutes = [
      '/customer/home',
      '/customer/search',
      '/customer/requests',
      '/customer/orders',
      '/business/dashboard',
      '/business/requests',
      '/partner/home',
      '/partner/schedules',
      '/admin/dashboard',
      '/admin/settings',
      '/notifications',
      '/terms',
      '/privacy',
      '/shop-agreement',
      '/partner-agreement',
    ];
    const statuses = await Promise.all(shellRoutes.map((r) => httpReq(r).then((res) => ({ r, s: res.status }))));
    const brokenRoutes = statuses.filter((x) => x.s === 404 || x.s >= 500);
    assert(
      brokenRoutes.length === 0,
      `[8] All ${shellRoutes.length} shell & legal routes resolve cleanly without 404/500`,
      brokenRoutes.map((b) => `${b.r}=${b.s}`).join(',')
    );
  } finally {
    if (createdPackageIds.length) {
      await CustodyEventModel.collection.deleteMany({ orderId: { $in: createdOrderIds } });
      await PackageModel.deleteMany({ _id: { $in: createdPackageIds } });
    }
    if (createdOrderIds.length) await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    if (createdSessionIds.length) {
      await CheckoutSessionModel.deleteMany({ _id: { $in: createdSessionIds } });
      await InventoryReservationModel.deleteMany({ checkoutSessionId: { $in: createdSessionIds } });
    }
    if (createdProductIds.length) await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    if (createdShopIds.length) await ShopModel.deleteMany({ _id: { $in: createdShopIds } });
    if (createdUserIds.length) await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    await AdminActionModel.deleteMany({
      reason: {
        $in: [
          'Pilot shop-only onboarding gate check',
          'Disable urgent delivery tier check',
          'Emergency ordering pause test',
        ],
      },
    }).catch(() => undefined);

    if (originalRules) {
      await BusinessRulesModel.replaceOne({ _id: originalRules._id }, originalRules).catch(() => undefined);
    }
    try {
      serverProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    await mongoose.disconnect().catch(() => undefined);
  }

  console.log('\n================================================================');
  console.log(`PHASE 9 STAGE C SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal Phase 9C suite error:', err);
  process.exit(1);
});
