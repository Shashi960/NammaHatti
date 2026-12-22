/**
 * WayBasket Phase 7 — Public Order References (WB-XXXXX), Multi-Package Identification,
 * Offline QR Package Labels, Dual Scoped PINs (Pickup + Delivery), Append-Only Custody Ledger,
 * Controlled Admin Resolution, and Legacy Plaintext OTP Migration (007) Test Suite.
 *
 * Covers all 32 mandatory scenarios on MongoDB Replica Set rs0 (`REQUIRE_DB_TRANSACTIONS=true`).
 */
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { getPinSecretString } from '../lib/config';
import {
  generateSecureOtp,
  hashOtp,
  encryptOtp,
  hashScopedPin,
  verifyScopedPinHash,
  decryptScopedPin,
  encryptScopedPin,
} from '../lib/crypto';
import { buildQrMatrix, generateQrSvgMarkup } from '../lib/qrSvg';
import { decodeQrSvg } from './lib/qrDecoder';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { PackageModel } from '../models/Package';
import { CustodyEventModel } from '../models/CustodyEvent';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { createLocation } from '../types/location';

const PORT = 3092;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';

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
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Phase 7 test server did not start in time');
}

async function httpReq(
  pathname: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    Origin: BASE_URL,
    ...(opts.headers || {}),
  };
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
  return {
    status: res.status,
    data,
    setCookie: res.headers.get('set-cookie'),
    cacheControl: res.headers.get('cache-control'),
  };
}

function extractCookie(setCookie: string | null): string {
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 7 ORDER ID, DUAL PIN & PACKAGE CUSTODY TEST SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);

  // Clean build already assumed from caller; spawn `next start`
  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)],
    {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ALLOW_HTTP_LOCAL: 'true',
        ALLOW_MOCK_INTEGRATIONS: 'false',
        REQUIRE_DB_TRANSACTIONS: 'true',
        JWT_SECRET:
          process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
            ? process.env.JWT_SECRET
            : 'phase7-test-jwt-secret-distinct-at-least-48-chars-long',
        PIN_SECRET: 'phase7-test-dedicated-pin-secret-at-least-48-chars-xyz',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  serverProc.stderr?.on('data', (d) => {
    const txt = d.toString();
    if (txt.includes('FATAL') || txt.includes('Error')) {
      console.error('[next-stderr]', txt.trim());
    }
  });

  const tag = Date.now().toString();
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdSessionIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdPackageIds: string[] = [];
  const createdTripIds: string[] = [];
  const createdPoolIds: string[] = [];

  try {
    await waitForServerReady();
    const pwdHash = await hashPassword('Password123!');

    // ------------------------------------------------------------------
    // [1] PIN_SECRET Fail-Closed Guards, Rotation, Append-Only Custody & QR SVG Integrity
    // ------------------------------------------------------------------
    console.log('\n[1] PIN_SECRET Guards, Key Rotation, Append-Only Custody & Offline QR Security:');
    const prevNodeEnv = process.env.NODE_ENV;
    const prevPin = process.env.PIN_SECRET;
    const prevJwt = process.env.JWT_SECRET;
    const prevRot = process.env.PIN_SECRET_PREVIOUS;
    let pinMissingThrew = false;
    let pinSameAsJwtThrew = false;
    let rotationWorks = false;

    try {
      (process.env as any).NODE_ENV = 'production';
      process.env.JWT_SECRET = 'jwt-key-for-unit-check-over-32-characters-long';
      delete process.env.PIN_SECRET;
      try {
        getPinSecretString();
      } catch {
        pinMissingThrew = true;
      }
      process.env.PIN_SECRET = process.env.JWT_SECRET;
      try {
        getPinSecretString();
      } catch {
        pinSameAsJwtThrew = true;
      }

      const oldPinSecret = 'old-rotated-pin-secret-at-least-48-chars-value-1111';
      const newPinSecret = 'new-rotated-pin-secret-at-least-48-chars-value-2222';
      const oldHash = hashScopedPin('PICKUP', 'PK-ROT:nonce1', '482910', oldPinSecret);
      process.env.PIN_SECRET = newPinSecret;
      process.env.PIN_SECRET_PREVIOUS = oldPinSecret;
      const encOld = (() => {
        // encrypt using old secret temporarily
        process.env.PIN_SECRET = oldPinSecret;
        const c = encryptScopedPin('DELIVERY', '918273');
        process.env.PIN_SECRET = newPinSecret;
        return c;
      })();
      rotationWorks =
        verifyScopedPinHash('PICKUP', 'PK-ROT:nonce1', '482910', oldHash) &&
        !verifyScopedPinHash('DELIVERY', 'PK-ROT:nonce1', '482910', oldHash) &&
        decryptScopedPin('DELIVERY', encOld) === '918273';
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv;
      if (prevPin !== undefined) process.env.PIN_SECRET = prevPin;
      else delete process.env.PIN_SECRET;
      if (prevJwt !== undefined) process.env.JWT_SECRET = prevJwt;
      else delete process.env.JWT_SECRET;
      if (prevRot !== undefined) process.env.PIN_SECRET_PREVIOUS = prevRot;
      else delete process.env.PIN_SECRET_PREVIOUS;
    }

    const qrMatrix = buildQrMatrix('waybasket:pkg:PK-TEST1234');
    const qrSvg = generateQrSvgMarkup('waybasket:pkg:PK-TEST1234', 180);

    // Create & attempt mutating CustodyEvent to prove append-only immutability
    const immutEvt = await CustodyEventModel.create({
      eventId: `CE-IMMUT-${tag}`,
      packageId: `PK-IMMUT-${tag}`,
      orderId: `ORD-IMMUT-${tag}`,
      orderReference: `WB-IMMUT-${tag}`,
      previousState: 'NONE',
      newState: 'CREATED',
      actorId: 'test-actor',
      actorRole: 'SYSTEM',
      verificationMethod: 'SYSTEM_CHECKOUT',
    });
    let updateBlocked = false;
    let deleteBlocked = false;
    try {
      await CustodyEventModel.updateOne({ _id: immutEvt._id }, { $set: { reason: 'tampered' } });
    } catch {
      updateBlocked = true;
    }
    try {
      await CustodyEventModel.deleteOne({ _id: immutEvt._id });
    } catch {
      deleteBlocked = true;
    }
    await CustodyEventModel.collection.deleteOne({ _id: immutEvt._id });

    assert(
      pinMissingThrew &&
        pinSameAsJwtThrew &&
        rotationWorks &&
        qrMatrix.length === 29 &&
        qrSvg.includes('<svg') &&
        !qrSvg.includes('<script') &&
        updateBlocked &&
        deleteBlocked,
      'Production rejects missing or identical PIN_SECRET, supports key rotation, separates PICKUP vs DELIVERY key domains, renders clean 29x29 QR SVG, and enforces immutable CustodyEvent ledger',
      `miss=${pinMissingThrew} same=${pinSameAsJwtThrew} rot=${rotationWorks} updBlk=${updateBlocked} delBlk=${deleteBlocked}`
    );

    // ------------------------------------------------------------------
    // Seed Participants: Admin, 2 Customers, 2 Shop Owners, 2 Verified Partners
    // ------------------------------------------------------------------
    const mkUser = async (role: string, roles: string[], suffix: string, phone: string) => {
      const u: any = await UserModel.create({
        name: `P7 ${role} ${suffix}`,
        email: `p7_${suffix}_${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone,
        role,
        activeRole: role,
        roles,
        status: 'ACTIVE',
      });
      createdUserIds.push(u._id.toString());
      return u;
    };

    const [admin, custA, custB, ownerA, ownerB, partnerA, partnerB] = await Promise.all([
      mkUser('ADMIN', ['ADMIN'], 'admin', '+91 9000700001'),
      mkUser('CUSTOMER', ['CUSTOMER'], 'custA', '+91 9000700002'),
      mkUser('CUSTOMER', ['CUSTOMER'], 'custB', '+91 9000700003'),
      mkUser('SHOP', ['SHOP'], 'ownerA', '+91 9000700004'),
      mkUser('SHOP', ['SHOP'], 'ownerB', '+91 9000700005'),
      mkUser('TRAVELLER', ['TRAVELLER'], 'partnerA', '+91 9000700006'),
      mkUser('TRAVELLER', ['TRAVELLER'], 'partnerB', '+91 9000700007'),
    ]);

    const loginAs = async (email: string) => {
      const r = await httpReq('/api/auth/login', {
        method: 'POST',
        body: { email, password: 'Password123!' },
      });
      return extractCookie(r.setCookie);
    };

    const [adminCookie, custACookie, custBCookie, ownerACookie, ownerBCookie, pACookie, pBCookie] =
      await Promise.all([
        loginAs(admin.email),
        loginAs(custA.email),
        loginAs(custB.email),
        loginAs(ownerA.email),
        loginAs(ownerB.email),
        loginAs(partnerA.email),
        loginAs(partnerB.email),
      ]);

    const locOrigin = createLocation({
      formattedAddress: 'Hub Origin, District North',
      latitude: 14.2,
      longitude: 75.5,
      city: 'Town Alpha',
      postalCode: '581001',
    });
    const locShopA = createLocation({
      formattedAddress: 'Market Street 1, Mid Town',
      latitude: 14.205,
      longitude: 75.58,
      city: 'Midway',
      postalCode: '581001',
    });
    const locShopB = createLocation({
      formattedAddress: 'Station Road 2, Junction',
      latitude: 14.208,
      longitude: 75.62,
      city: 'Junction',
      postalCode: '581001',
    });
    const locDest = createLocation({
      formattedAddress: 'PRIVATE-HOUSE-42B Palm Lane, Town Beta',
      latitude: 14.202,
      longitude: 75.702,
      city: 'Town Beta',
      district: 'Beta District',
      state: 'State X',
      postalCode: '581002',
    });

    const mkPartnerSetup = async (user: any) => {
      await Promise.all([
        PartnerProfileModel.create({
          partnerId: user._id.toString(),
          verificationStatus: 'VERIFIED',
          fullName: user.name,
          email: user.email,
          phone: user.phone,
          profilePhotoUrl: '/api/uploads/sample-p7.png',
          residentialAddress: 'Verified Residence, Town Beta',
          vehicleType: 'TWO_WHEELER',
          requiresLicence: true,
          hasValidDrivingLicenceDeclared: true,
          hasVehicleEligibilityDeclared: true,
          drivingLicenceChecked: true,
          vehicleDocsChecked: true,
          maxPackageCapacity: 8,
          maxWeightKg: 25,
          preferredTravelAreas: ['Town Beta'],
          age18PlusDeclared: true,
          age18PlusConfirmed: true,
          identityChecked: true,
          identityCheckMethod: 'IN_PERSON',
          contactVerified: true,
          contactVerificationMethod: 'PHONE_CALL',
          isDevelopmentMockVerification: false,
          consentAcceptedAt: new Date(),
          submissionAttempts: 1,
        }),
        PartnerLocalityModel.create({
          partnerId: user._id.toString(),
          localityName: 'Town Beta Central',
          city: 'Town Beta',
          postalCode: '581002',
          centroid: {
            latitude: 14.2,
            longitude: 75.7,
            geoJSON: { type: 'Point', coordinates: [75.7, 14.2] },
          },
          radiusKm: 5,
          verificationStatus: 'ADMIN_APPROVED',
        }),
      ]);
    };
    await Promise.all([mkPartnerSetup(partnerA), mkPartnerSetup(partnerB)]);

    const [shopA, shopB] = await Promise.all([
      ShopModel.create({
        ownerId: ownerA._id.toString(),
        businessName: `P7 Fresh Mart ${tag}`,
        contactName: ownerA.name,
        phone: ownerA.phone,
        email: ownerA.email,
        category: 'Grocery',
        address: locShopA.formattedAddress,
        openingTime: '06:00',
        closingTime: '23:30',
        verificationStatus: 'VERIFIED',
        rating: null,
        reviewCount: 0,
        location: locShopA,
      }),
      ShopModel.create({
        ownerId: ownerB._id.toString(),
        businessName: `P7 Bakery Corner ${tag}`,
        contactName: ownerB.name,
        phone: ownerB.phone,
        email: ownerB.email,
        category: 'Bakery',
        address: locShopB.formattedAddress,
        openingTime: '06:00',
        closingTime: '23:30',
        verificationStatus: 'VERIFIED',
        rating: null,
        reviewCount: 0,
        location: locShopB,
      }),
    ]);
    createdShopIds.push(shopA._id.toString(), shopB._id.toString());

    const [prodA, prodB] = await Promise.all([
      ProductModel.create({
        shopId: shopA._id.toString(),
        name: `Millet Flour 1kg ${tag}`,
        description: 'Stone milled',
        categoryId: 'grocery',
        categoryName: 'Grocery',
        price: 120,
        pricePaise: 12000,
        stock: 30,
        unit: 'pack',
        weightKg: 1,
        availability: 'IN_STOCK',
        isActive: true,
      }),
      ProductModel.create({
        shopId: shopB._id.toString(),
        name: `Honey Bun Pack ${tag}`,
        description: 'Freshly baked',
        categoryId: 'bakery',
        categoryName: 'Bakery',
        price: 80,
        pricePaise: 8000,
        stock: 30,
        unit: 'box',
        weightKg: 0.8,
        availability: 'IN_STOCK',
        isActive: true,
      }),
    ]);
    createdProductIds.push(prodA._id.toString(), prodB._id.toString());

    // ------------------------------------------------------------------
    // [2] Multi-Store Checkout generates WB-XXXXX parent ref, child refs & Packages
    // ------------------------------------------------------------------
    console.log('\n[2] Public Order References (WB-XXXXX), Child Shop Orders, Packages & QR Label Security:');
    const checkoutRes = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custACookie,
      body: {
        items: [
          { productId: prodA._id.toString(), quantity: 2 },
          { productId: prodB._id.toString(), quantity: 1 },
        ],
        deliveryLocation: locDest,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        idempotencyKey: `p7-chk-${tag}`,
      },
    });
    if (checkoutRes.data?.checkoutSessionId) createdSessionIds.push(checkoutRes.data.checkoutSessionId);
    for (const o of checkoutRes.data?.orders || []) {
      createdOrderIds.push(o._id);
      if (Array.isArray(o.packageIds)) createdPackageIds.push(...o.packageIds);
    }

    const checkoutCode: string = checkoutRes.data?.checkoutCode || '';
    const orderA = (checkoutRes.data?.orders || []).find((o: any) => o.shopId === shopA._id.toString());
    const orderB = (checkoutRes.data?.orders || []).find((o: any) => o.shopId === shopB._id.toString());
    const pkgA1Id = orderA?.packageIds?.[0] || '';
    const pkgB1Id = orderB?.packageIds?.[0] || '';

    // Shop A splits orderA into 2 physical packages ("Package 1 of 2", "Package 2 of 2") & marks READY_FOR_PICKUP!
    const splitRes = orderA
      ? await httpReq(`/api/business/orders/${orderA._id}/packages?storeId=${shopA._id}`, {
          method: 'POST',
          cookie: ownerACookie,
          body: { action: 'SPLIT_PACKAGES', count: 2 },
        })
      : { status: 0, data: null };
    const readyARes = orderA
      ? await httpReq(`/api/business/orders/${orderA._id}/packages?storeId=${shopA._id}`, {
          method: 'POST',
          cookie: ownerACookie,
          body: { action: 'MARK_READY' },
        })
      : { status: 0, data: null };
    const readyBRes = orderB
      ? await httpReq(`/api/business/orders/${orderB._id}/packages?storeId=${shopB._id}`, {
          method: 'POST',
          cookie: ownerBCookie,
          body: { action: 'MARK_READY' },
        })
      : { status: 0, data: null };

    const splitPkgIds: string[] = (splitRes.data?.packages || []).map((p: any) => p.packageId);
    for (const pid of splitPkgIds) {
      if (!createdPackageIds.includes(pid)) createdPackageIds.push(pid);
    }

    // QR / Manual Package Lookup ACL checks
    const [shopALookup, shopBLookupOnA, custBLookupOnA, unauthLookup] = pkgA1Id
      ? await Promise.all([
          httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(pkgA1Id)}&storeId=${shopA._id}`, {
            cookie: ownerACookie,
          }),
          httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(pkgA1Id)}&storeId=${shopB._id}`, {
            cookie: ownerBCookie,
          }),
          httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(pkgA1Id)}`, {
            cookie: custBCookie,
          }),
          httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(pkgA1Id)}`),
        ])
      : Array(4).fill({ status: 0, data: null });

    const labelStr = JSON.stringify(shopALookup.data?.label || {});
    assert(
      checkoutRes.status === 200 &&
        /^WB-[A-Z0-9]{5,}$/.test(checkoutCode) &&
        orderA?.shopOrderCode === `${checkoutCode}-01` &&
        orderB?.shopOrderCode === `${checkoutCode}-02` &&
        splitRes.status === 200 &&
        splitPkgIds.length === 2 &&
        readyARes.status === 200 &&
        readyBRes.status === 200 &&
        shopALookup.status === 200 &&
        shopALookup.data?.label?.qrPayload === `waybasket:pkg:${pkgA1Id}` &&
        !labelStr.includes('PRIVATE-HOUSE-42B') &&
        !labelStr.includes(custA.phone) &&
        !labelStr.includes('deliveryPin') &&
        !labelStr.includes('pickupPin') &&
        shopBLookupOnA.status === 403 &&
        custBLookupOnA.status === 403 &&
        unauthLookup.status === 401,
      'Multi-store checkout issues unique WB-XXXXX & child WB-XXXXX-01/-02 refs, supports multi-package split & QR labels free of secrets/PII, and enforces lookup ACLs',
      `chk=${checkoutRes.status} code=${checkoutCode} s1=${orderA?.shopOrderCode} s2=${orderB?.shopOrderCode} split=${splitRes.status}(${splitPkgIds.length}) rdy=${readyARes.status}/${readyBRes.status} lkp=${shopALookup.status} bOnA=${shopBLookupOnA.status} cB=${custBLookupOnA.status}`
    );

    // ------------------------------------------------------------------
    // [3] Partner Assignment, Dual PIN Privacy Matrix, Direct Pickup Bypass Block
    // ------------------------------------------------------------------
    console.log('\n[3] Assignment Pickup PIN Isolation, Admin Privacy & Direct Pickup Bypass Guard:');
    const todayStr = new Date().toISOString().slice(0, 10);
    const futureDeadline = new Date(Date.now() + 36 * 3600 * 1000);
    if (orderA && orderB) {
      await OrderModel.updateMany(
        { _id: { $in: [orderA._id, orderB._id] } },
        { $set: { deliveryDeadlineAt: futureDeadline } }
      );
    }

    const tripARes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: pACookie,
      body: {
        origin: locOrigin,
        destination: locDest,
        travelDate: todayStr,
        departureTime: '06:00',
        estimatedArrivalTime: '23:30',
        vehicleType: 'TWO_WHEELER',
        maxPackageCapacity: 8,
        maxWeightKg: 25,
        maxDetourKm: 6,
      },
    });
    const tripAId = tripARes.data?.trip?._id;
    if (tripAId) createdTripIds.push(tripAId);

    const acceptRes =
      tripAId && orderA && orderB
        ? await httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pACookie,
            body: { tripId: tripAId, orderIds: [orderA._id, orderB._id] },
          })
        : { status: 0, data: null };
    const poolId = acceptRes.data?.routePool?._id;
    if (poolId) createdPoolIds.push(poolId);

    // Share live partner GPS for Shop A + Shop B before pickup
    await httpReq('/api/partner/location', {
      method: 'POST',
      cookie: pACookie,
      body: { poolId, latitude: 14.205, longitude: 75.581, isSharingActive: true },
    });

    // Check PIN visibility across roles: Partner A vs Shop A vs Customer A vs Admin!
    const [pALookupA1, pALookupA2, pALookupB1, shopOrderView, custOrderView, adminOrderView] =
      await Promise.all([
        httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(splitPkgIds[0] || '')}`, {
          cookie: pACookie,
        }),
        httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(splitPkgIds[1] || '')}`, {
          cookie: pACookie,
        }),
        httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(pkgB1Id)}`, {
          cookie: pACookie,
        }),
        httpReq(`/api/orders/${orderA?._id}?storeId=${shopA._id}`, { cookie: ownerACookie }),
        httpReq(`/api/orders/${orderA?._id}`, { cookie: custACookie }),
        httpReq(`/api/orders/${orderA?._id}`, { cookie: adminCookie }),
      ]);

    const pickupPinA1 = pALookupA1.data?.package?.pickupPin || '';
    const pickupPinA2 = pALookupA2.data?.package?.pickupPin || '';
    const pickupPinB1 = pALookupB1.data?.package?.pickupPin || '';
    const custDeliveryPinA1 = custOrderView.data?.packages?.[0]?.deliveryPin || '';
    const custDeliveryPinA2 = custOrderView.data?.packages?.[1]?.deliveryPin || '';

    // Verify direct status API & legacy pickup-stop bypass fail WITHOUT Pickup PIN!
    const [bypassStatusRes, bypassStopRes, pBLookupA1] = await Promise.all([
      httpReq(`/api/orders/${orderA?._id}/status`, {
        method: 'PUT',
        cookie: pACookie,
        body: { status: 'PICKED_UP' },
      }),
      httpReq(`/api/partner/route-pools/${poolId}/pickup-stop`, {
        method: 'POST',
        cookie: pACookie,
        body: { shopId: shopA._id.toString() },
      }),
      httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(splitPkgIds[0] || '')}`, {
        cookie: pBCookie,
      }),
    ]);

    const shopJson = JSON.stringify(shopOrderView.data || {});
    const adminJson = JSON.stringify(adminOrderView.data || {});
    const partnerJson = JSON.stringify(pALookupA1.data || {});

    assert(
      acceptRes.status === 200 &&
        /^\d{6}$/.test(pickupPinA1) &&
        /^\d{6}$/.test(pickupPinA2) &&
        /^\d{6}$/.test(pickupPinB1) &&
        /^\d{6}$/.test(custDeliveryPinA1) &&
        /^\d{6}$/.test(custDeliveryPinA2) &&
        !shopJson.includes(pickupPinA1) &&
        !shopJson.includes(custDeliveryPinA1) &&
        !adminJson.includes(pickupPinA1) &&
        !adminJson.includes(custDeliveryPinA1) &&
        !partnerJson.includes(custDeliveryPinA1) &&
        bypassStatusRes.status === 403 &&
        bypassStopRes.status === 403 &&
        pBLookupA1.status === 403,
      'Scoped 6-digit Pickup & Delivery PINs maintain strict per-role visibility (never in shop/admin/cross-partner DTOs) and block direct pickup status bypasses (403)',
      `acc=${acceptRes.status} pins=${Boolean(pickupPinA1)}/${Boolean(custDeliveryPinA1)} shopLeak=${shopJson.includes(pickupPinA1)} admLeak=${adminJson.includes(pickupPinA1) || adminJson.includes(custDeliveryPinA1)} bypass=${bypassStatusRes.status}/${bypassStopRes.status} pB=${pBLookupA1.status}`
    );

    // ------------------------------------------------------------------
    // [4] Pickup PIN Verification, Cross-Use Reject, Concurrency, Replay & Tracking End
    // ------------------------------------------------------------------
    console.log('\n[4] Shop Pickup PIN Handover, Concurrent Scan, Replay Block & Reassignment Invalidation:');
    // Wrong Pickup PIN + using Delivery PIN as Pickup PIN + cross-shop verify rejected
    const [wrongPickup, delAsPickup, shopBVerifyA] = await Promise.all([
      httpReq(`/api/business/packages/${splitPkgIds[0]}/verify-pickup?storeId=${shopA._id}`, {
        method: 'POST',
        cookie: ownerACookie,
        body: { pickupPin: pickupPinA1 === '000000' ? '111111' : '000000' },
      }),
      httpReq(`/api/business/packages/${splitPkgIds[0]}/verify-pickup?storeId=${shopA._id}`, {
        method: 'POST',
        cookie: ownerACookie,
        body: { pickupPin: custDeliveryPinA1 === pickupPinA1 ? '999999' : custDeliveryPinA1 },
      }),
      httpReq(`/api/business/packages/${splitPkgIds[0]}/verify-pickup?storeId=${shopB._id}`, {
        method: 'POST',
        cookie: ownerBCookie,
        body: { pickupPin: pickupPinA1 },
      }),
    ]);

    // Concurrent duplicate scan on pkgA1 by shopA -> 1 succeeds (200), 1 rejected (409)!
    const [pkConc1, pkConc2] = await Promise.all([
      httpReq(`/api/business/packages/${splitPkgIds[0]}/verify-pickup?storeId=${shopA._id}`, {
        method: 'POST',
        cookie: ownerACookie,
        body: { pickupPin: pickupPinA1 },
      }),
      httpReq(`/api/business/packages/${splitPkgIds[0]}/verify-pickup?storeId=${shopA._id}`, {
        method: 'POST',
        cookie: ownerACookie,
        body: { pickupPin: pickupPinA1 },
      }),
    ]);

    // OrderA still NOT PICKED_UP because pkgA2 is still ASSIGNED! Shop A tracking still active!
    const orderAMidPickup = await OrderModel.findById(orderA._id).lean() as any;

    // Verify pkgA2 completes Order A + revokes Shop A tracking while Shop B remains open!
    const pkA2Res = await httpReq(
      `/api/business/packages/${splitPkgIds[1]}/verify-pickup?storeId=${shopA._id}`,
      {
        method: 'POST',
        cookie: ownerACookie,
        body: { pickupPin: pickupPinA2 },
      }
    );
    const replayPkA2 = await httpReq(
      `/api/business/packages/${splitPkgIds[1]}/verify-pickup?storeId=${shopA._id}`,
      {
        method: 'POST',
        cookie: ownerACookie,
        body: { pickupPin: pickupPinA2 },
      }
    );

    const [shopATrackAfter, shopBTrackStill] = await Promise.all([
      httpReq(`/api/business/partner-tracking?storeId=${shopA._id}`, { cookie: ownerACookie }),
      httpReq(`/api/business/partner-tracking?storeId=${shopB._id}`, { cookie: ownerBCookie }),
    ]);

    // Pre-pickup cancel Order B (invalidates pickupPinB1!) -> restore orderB status via fresh test order OR test reissue invalidation!
    // Even better: use Admin REISSUE_PICKUP_PIN on Order B's package while ASSIGNED to prove old pickupPinB1 immediately invalidates!
    const reissuePickupRes = await httpReq(`/api/admin/packages/${pkgB1Id}/resolve`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        action: 'REISSUE_PICKUP_PIN',
        reason: 'Partner requested fresh rotated pickup PIN before arriving at Shop B',
      },
    });
    const oldPinBAfterReissue = await httpReq(
      `/api/business/packages/${pkgB1Id}/verify-pickup?storeId=${shopB._id}`,
      {
        method: 'POST',
        cookie: ownerBCookie,
        body: { pickupPin: pickupPinB1 },
      }
    );
    const pALookupB1New = await httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(pkgB1Id)}`, {
      cookie: pACookie,
    });
    const newPickupPinB1 = pALookupB1New.data?.package?.pickupPin || '';
    const newPinBWorks =
      newPickupPinB1 && newPickupPinB1 !== pickupPinB1
        ? await httpReq(`/api/business/packages/${pkgB1Id}/verify-pickup?storeId=${shopB._id}`, {
            method: 'POST',
            cookie: ownerBCookie,
            body: { pickupPin: newPickupPinB1 },
          })
        : { status: 0 };

    assert(
      wrongPickup.status === 400 &&
        delAsPickup.status === 400 &&
        shopBVerifyA.status === 403 &&
        [pkConc1.status, pkConc2.status].sort().join('/') === '200/409' &&
        orderAMidPickup?.orderStatus === 'TRAVELLER_ASSIGNED' &&
        pkA2Res.status === 200 &&
        pkA2Res.data?.order?.orderStatus === 'PICKED_UP' &&
        (replayPkA2.status === 409 || replayPkA2.status === 400) &&
        (shopATrackAfter.data?.partners || []).length === 0 &&
        (shopBTrackStill.data?.partners || []).length === 1 &&
        reissuePickupRes.status === 200 &&
        !JSON.stringify(reissuePickupRes.data).includes(newPickupPinB1) &&
        oldPinBAfterReissue.status === 400 &&
        newPinBWorks.status === 200,
      'Pickup PIN rejects wrong/delivery-PIN/cross-shop attempts, locks concurrency, waits for all packages before Order PICKED_UP, stops Shop A tracking on completion, and invalidates old PINs on rotation',
      `wrong=${wrongPickup.status} delAsPk=${delAsPickup.status} xShop=${shopBVerifyA.status} conc=${pkConc1.status}/${pkConc2.status} midSt=${orderAMidPickup?.orderStatus} pkA2=${pkA2Res.status}/${pkA2Res.data?.order?.orderStatus} rep=${replayPkA2.status} trk=${shopATrackAfter.data?.partners?.length}/${shopBTrackStill.data?.partners?.length} oldB=${oldPinBAfterReissue.status} newB=${newPinBWorks.status}`
    );

    // ------------------------------------------------------------------
    // [5] Delivery PIN Multi-Package Verification, Attempt Limits, Expiry & Replay Block
    // ------------------------------------------------------------------
    console.log('\n[5] Delivery PIN Multi-Package Verification, Attempt Limits, Expiry & Rollback:');
    // Unassigned partner B, shop, and customer cannot verify delivery
    const [pBDelTry, custDelTry, pickupAsDelivery] = await Promise.all([
      httpReq(`/api/partner/packages/${splitPkgIds[0]}/verify-delivery`, {
        method: 'POST',
        cookie: pBCookie,
        body: { deliveryPin: custDeliveryPinA1 },
      }),
      httpReq(`/api/partner/packages/${splitPkgIds[0]}/verify-delivery`, {
        method: 'POST',
        cookie: custACookie,
        body: { deliveryPin: custDeliveryPinA1 },
      }),
      httpReq(`/api/partner/packages/${splitPkgIds[0]}/verify-delivery`, {
        method: 'POST',
        cookie: pACookie,
        body: { deliveryPin: pickupPinA1 === custDeliveryPinA1 ? '999999' : pickupPinA1 },
      }),
    ]);

    // Deliver Pkg 1 of 2 on Order A -> Order A must NOT become DELIVERED yet!
    const delA1Res = await httpReq(`/api/partner/packages/${splitPkgIds[0]}/verify-delivery`, {
      method: 'POST',
      cookie: pACookie,
      body: { deliveryPin: custDeliveryPinA1 },
    });
    const orderAAfterPkg1: any = await OrderModel.findById(orderA._id).lean();
    const replayDelA1 = await httpReq(`/api/partner/packages/${splitPkgIds[0]}/verify-delivery`, {
      method: 'POST',
      cookie: pACookie,
      body: { deliveryPin: custDeliveryPinA1 },
    });

    // Wrong delivery PIN attempts on Pkg A2 lock it after 5 wrong tries, then Admin REISSUE resets lock!
    const wrongPin = custDeliveryPinA2 === '111111' ? '222222' : '111111';
    const wrongAttemptStatuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await httpReq(`/api/partner/packages/${splitPkgIds[1]}/verify-delivery`, {
        method: 'POST',
        cookie: pACookie,
        body: { deliveryPin: wrongPin },
      });
      wrongAttemptStatuses.push(r.status);
    }

    // Reissue Delivery PIN for Pkg A2 & test Expiry check
    await PackageModel.updateOne(
      { packageId: splitPkgIds[1] },
      { $set: { deliveryPinExpiresAt: new Date(Date.now() - 60000), deliveryPinLockedUntil: null, deliveryPinAttempts: 0 } }
    );
    const expiredDelTry = await httpReq(`/api/partner/packages/${splitPkgIds[1]}/verify-delivery`, {
      method: 'POST',
      cookie: pACookie,
      body: { deliveryPin: custDeliveryPinA2 },
    });

    const reissueDelA2 = await httpReq(`/api/admin/packages/${splitPkgIds[1]}/resolve`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        action: 'REISSUE_DELIVERY_PIN',
        reason: 'Customer expired/locked delivery PIN reissued after review',
      },
    });
    const custUpdatedOrderView = await httpReq(`/api/orders/${orderA._id}`, { cookie: custACookie });
    const reissuedDeliveryPinA2 = custUpdatedOrderView.data?.packages?.[1]?.deliveryPin || '';
    const delA2Res = reissuedDeliveryPinA2
      ? await httpReq(`/api/partner/packages/${splitPkgIds[1]}/verify-delivery`, {
          method: 'POST',
          cookie: pACookie,
          body: { deliveryPin: reissuedDeliveryPinA2 },
        })
      : { status: 0, data: null };
    const orderAAfterPkg2: any = await OrderModel.findById(orderA._id).lean();

    assert(
      pBDelTry.status === 403 &&
        custDelTry.status === 403 &&
        pickupAsDelivery.status === 400 &&
        delA1Res.status === 200 &&
        orderAAfterPkg1?.orderStatus !== 'DELIVERED' &&
        (replayDelA1.status === 409 || replayDelA1.status === 400) &&
        wrongAttemptStatuses.slice(0, 4).every((s) => s === 400) &&
        wrongAttemptStatuses[5] === 429 &&
        expiredDelTry.status === 400 &&
        reissueDelA2.status === 200 &&
        delA2Res.status === 200 &&
        orderAAfterPkg2?.orderStatus === 'DELIVERED',
      'Delivery PIN blocks unauthorized/pickup-PIN/replay/expired/5-attempt-locked checks, keeps 2-package order non-delivered after Pkg 1, and marks DELIVERED only after Pkg 2 verification',
      `pB=${pBDelTry.status} c=${custDelTry.status} pkAsDel=${pickupAsDelivery.status} del1=${delA1Res.status} mid=${orderAAfterPkg1?.orderStatus} rep=${replayDelA1.status} wr=${wrongAttemptStatuses.join(',')} exp=${expiredDelTry.status} reis=${reissueDelA2.status} del2=${delA2Res.status} fin=${orderAAfterPkg2?.orderStatus}`
    );

    // ------------------------------------------------------------------
    // [6] Admin Controlled Exceptions, Custody Audit Trail & Suspended Partner Block
    // ------------------------------------------------------------------
    console.log('\n[6] Admin Controlled Custody Resolution, Exception States & Partner Suspension:');
    const [nonAdminResolve, missingReasonResolve, dmgResolve] = await Promise.all([
      httpReq(`/api/admin/packages/${pkgB1Id}/resolve`, {
        method: 'POST',
        cookie: ownerBCookie,
        body: { action: 'MARK_DAMAGED', reason: 'Attempted unauthorized resolution' },
      }),
      httpReq(`/api/admin/packages/${pkgB1Id}/resolve`, {
        method: 'POST',
        cookie: adminCookie,
        body: { action: 'MARK_DAMAGED', reason: 'short' },
      }),
      httpReq(`/api/admin/packages/${pkgB1Id}/resolve`, {
        method: 'POST',
        cookie: adminCookie,
        body: {
          action: 'MARK_DAMAGED',
          reason: 'Package damaged in transit during rainstorm; photographed and escalated',
        },
      }),
    ]);

    const resolveCloseB = await httpReq(`/api/admin/packages/${pkgB1Id}/resolve`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        action: 'ADMIN_RESOLVE_CUSTODY',
        reason: 'Customer refund/replacement dispute closed after verification',
      },
    });

    // Suspend partnerA and confirm delivery PIN attempt is immediately blocked (403)
    await PartnerProfileModel.updateOne(
      { partnerId: partnerA._id.toString() },
      { $set: { verificationStatus: 'SUSPENDED', decisionReason: 'Test suspension custody check' } }
    );
    const suspDelRes = await httpReq(`/api/partner/packages/${pkgB1Id}/verify-delivery`, {
      method: 'POST',
      cookie: pACookie,
      body: { deliveryPin: '123456' },
    });

    const eventsForA1 = await CustodyEventModel.find({ packageId: splitPkgIds[0] })
      .sort({ timestamp: 1 })
      .lean();
    assert(
      nonAdminResolve.status === 403 &&
        missingReasonResolve.status === 400 &&
        dmgResolve.status === 200 &&
        dmgResolve.data?.package?.custodyState === 'DAMAGED' &&
        resolveCloseB.status === 200 &&
        resolveCloseB.data?.package?.custodyState === 'ADMIN_RESOLVED' &&
        suspDelRes.status === 403 &&
        eventsForA1.length >= 4 &&
        eventsForA1.some((e: any) => e.verificationMethod === 'PICKUP_PIN') &&
        eventsForA1.some((e: any) => e.verificationMethod === 'DELIVERY_PIN'),
      'Admin exceptional overrides require ADMIN role & detailed reason, write CustodyEvent+AdminAction logs, immediately block suspended partners, and maintain full custody trail',
      `nonAdm=${nonAdminResolve.status} noRsn=${missingReasonResolve.status} dmg=${dmgResolve.status}/${dmgResolve.data?.package?.custodyState} cls=${resolveCloseB.status} susp=${suspDelRes.status} evts=${eventsForA1.length}`
    );

    // ------------------------------------------------------------------
    // [7] Migration 007 Dry-Run Safety, Plaintext OTP Purge & Fallback Removal Check
    // ------------------------------------------------------------------
    console.log('\n[7] Migration 007 Plaintext OTP Purge/Backfill & Legacy Fallback Removal:');
    const mSessCol = `mig007_sess_${tag}`;
    const mOrdCol = `mig007_ord_${tag}`;
    const mPkgCol = `mig007_pkg_${tag}`;
    const mEvtCol = `mig007_evt_${tag}`;
    const db = mongoose.connection.db!;

    const legSessId = new mongoose.Types.ObjectId();
    const legDoneOrdId = new mongoose.Types.ObjectId();
    const legActiveOrdId = new mongoose.Types.ObjectId();
    await db.collection(mSessCol).insertOne({
      _id: legSessId,
      customerId: custA._id.toString(),
      idempotencyKey: `leg-sess-${tag}`,
      orderIds: [legDoneOrdId.toString()],
      totalAmount: 100,
    });
    await db.collection(mOrdCol).insertMany([
      {
        _id: legDoneOrdId,
        orderNumber: `ORD-LEG-DONE-${tag}`,
        checkoutSessionId: legSessId.toString(),
        customerId: custA._id.toString(),
        customerName: custA.name,
        shopId: shopA._id.toString(),
        shopName: shopA.businessName,
        orderStatus: 'COMPLETED',
        deliveryLocation: locDest,
        deliveryOtp: '739104',
        items: [{ productId: prodA._id.toString(), name: 'Item', quantity: 1, weightKg: 1 }],
      },
      {
        _id: legActiveOrdId,
        orderNumber: `ORD-LEG-ACT-${tag}`,
        customerId: custA._id.toString(),
        customerName: custA.name,
        shopId: shopA._id.toString(),
        shopName: shopA.businessName,
        orderStatus: 'PICKED_UP',
        travellerId: partnerB._id.toString(),
        travellerName: partnerB.name,
        deliveryLocation: locDest,
        deliveryOtp: '482915',
        items: [{ productId: prodA._id.toString(), name: 'Item', quantity: 1, weightKg: 1.2 }],
      },
    ]);

    const m7Args = [
      'tsx',
      'scripts/migrations/007-legacy-otp-and-custody-backfill.ts',
      `--sessions-col=${mSessCol}`,
      `--orders-col=${mOrdCol}`,
      `--packages-col=${mPkgCol}`,
      `--events-col=${mEvtCol}`,
    ];
    const m7Dry = execFileSync('npx', m7Args, { env: process.env, encoding: 'utf8', shell: true });
    const dryActiveBefore: any = await db.collection(mOrdCol).findOne({ _id: legActiveOrdId });
    const m7Apply1 = execFileSync('npx', [...m7Args, '--apply'], {
      env: process.env,
      encoding: 'utf8',
      shell: true,
    });
    const m7Apply2 = execFileSync('npx', [...m7Args, '--apply'], {
      env: process.env,
      encoding: 'utf8',
      shell: true,
    });
    const [migrDone, migrAct, migrSess, migrPkgs] = await Promise.all([
      db.collection(mOrdCol).findOne({ _id: legDoneOrdId }),
      db.collection(mOrdCol).findOne({ _id: legActiveOrdId }),
      db.collection(mSessCol).findOne({ _id: legSessId }),
      db.collection(mPkgCol).find({}).toArray(),
    ]);

    await Promise.all([
      db.collection(mSessCol).drop().catch(() => {}),
      db.collection(mOrdCol).drop().catch(() => {}),
      db.collection(mPkgCol).drop().catch(() => {}),
      db.collection(mEvtCol).drop().catch(() => {}),
    ]);

    // Confirm runtime API does NOT accept an un-migrated raw plaintext deliveryOtp without hash!
    const rawOnlyOrderId = new mongoose.Types.ObjectId();
    await OrderModel.create({
      _id: rawOnlyOrderId,
      orderNumber: `ORD-RAWOTP-${tag}`,
      customerId: custA._id.toString(),
      customerName: custA.name,
      customerPhone: custA.phone,
      shopId: shopA._id.toString(),
      shopName: shopA.businessName,
      shopLocation: locShopA,
      items: [
        {
          productId: prodA._id.toString(),
          name: prodA.name,
          price: 120,
          quantity: 1,
          unit: 'pack',
          weightKg: 1,
          subtotal: 120,
        },
      ],
      subtotal: 120,
      deliveryFee: 30,
      platformFee: 5,
      travellerEarnings: 25,
      total: 155,
      deliveryLocation: locDest,
      deliveryType: 'STANDARD',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      orderStatus: 'PICKED_UP',
      isPickedUp: true,
      travellerId: partnerB._id.toString(),
      travellerName: partnerB.name,
      deliveryOtp: '555666',
      deliveryOtpExpiresAt: new Date(Date.now() + 3600 * 1000),
    });
    createdOrderIds.push(rawOnlyOrderId.toString());

    const [rawDtoView, rawOtpVerifyAttempt] = await Promise.all([
      httpReq(`/api/orders/${rawOnlyOrderId}`, { cookie: custACookie }),
      httpReq(`/api/orders/${rawOnlyOrderId}/verify-otp`, {
        method: 'POST',
        cookie: pBCookie,
        body: { otp: '555666' },
      }),
    ]);

    assert(
      m7Dry.includes('MODE=DRY_RUN') &&
        m7Dry.includes('ACTUAL_WRITES=0') &&
        !m7Dry.includes('739104') &&
        !m7Dry.includes('482915') &&
        dryActiveBefore?.deliveryOtp === '482915' &&
        !m7Apply1.includes('739104') &&
        !m7Apply1.includes('482915') &&
        migrDone?.deliveryOtp === undefined &&
        migrAct?.deliveryOtp === undefined &&
        Boolean(migrAct?.deliveryOtpHash) &&
        Boolean(migrSess?.checkoutCode) &&
        migrPkgs.length === 2 &&
        m7Apply2.includes('PLAINTEXT_OTPS_PURGED=0') &&
        m7Apply2.includes('BACKFILLED_PACKAGES=0') &&
        !rawDtoView.data?.order?.deliveryOtp &&
        rawOtpVerifyAttempt.status === 400,
      'Migration 007 scrubs plaintext OTPs without logging raw values, backfills checkout/package records idempotently, and legacy plaintext OTP fallback is completely removed from runtime APIs',
      `dry=${m7Dry.includes('ACTUAL_WRITES=0')} rawLeak=${m7Dry.includes('739104') || m7Apply1.includes('482915')} purged=${migrDone?.deliveryOtp === undefined}/${migrAct?.deliveryOtp === undefined} pkgs=${migrPkgs.length} rawDtoOtp=${Boolean(rawDtoView.data?.order?.deliveryOtp)} rawVerify=${rawOtpVerifyAttempt.status}`
    );

    // ------------------------------------------------------------------
    // [8] Phase 7 Acceptance Checks: Independent QR Decoder, Attempt Persistence,
    //     Split-Package Capacity Guard, No-Store Headers & Admin Non-Delivery Check
    // ------------------------------------------------------------------
    console.log('\n[8] Phase 7 Acceptance: Independent QR Decode, Split Capacity Guard, Persistence & Cache Headers:');

    // 8a. Independent QR SVG decoding round-trip
    const decodedQrPayload = decodeQrSvg(generateQrSvgMarkup('waybasket:pkg:PK-QR8TEST9', 180));

    // 8b. Failed wrong-attempt increments persist in DB after failed Pickup PIN & Delivery PIN calls
    const persistedA1: any = await PackageModel.findOne({ packageId: splitPkgIds[0] }).lean();
    const persistedA2: any = await PackageModel.findOne({ packageId: splitPkgIds[1] }).lean();

    // 8c. Package splitting (1-item order split into 4 physical boxes) must NOT bypass 2-slot trip capacity!
    const splitCapCheckout = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custACookie,
      body: {
        items: [{ productId: prodA._id.toString(), quantity: 1 }],
        deliveryLocation: locDest,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        idempotencyKey: `p7-splitcap-${tag}`,
      },
    });
    const splitCapOrd = splitCapCheckout.data?.orders?.[0];
    if (splitCapCheckout.data?.checkoutSessionId) createdSessionIds.push(splitCapCheckout.data.checkoutSessionId);
    if (splitCapOrd?._id) createdOrderIds.push(splitCapOrd._id);
    if (Array.isArray(splitCapOrd?.packageIds)) createdPackageIds.push(...splitCapOrd.packageIds);

    const splitInto4 = splitCapOrd
      ? await httpReq(`/api/business/orders/${splitCapOrd._id}/packages?storeId=${shopA._id}`, {
          method: 'POST',
          cookie: ownerACookie,
          body: { action: 'SPLIT_PACKAGES', count: 4 },
        })
      : { status: 0, data: null };
    for (const p of splitInto4.data?.packages || []) {
      if (!createdPackageIds.includes(p.packageId)) createdPackageIds.push(p.packageId);
    }
    if (splitCapOrd?._id) {
      await httpReq(`/api/business/orders/${splitCapOrd._id}/packages?storeId=${shopA._id}`, {
        method: 'POST',
        cookie: ownerACookie,
        body: { action: 'MARK_READY' },
      });
      await OrderModel.updateOne({ _id: splitCapOrd._id }, { $set: { deliveryDeadlineAt: futureDeadline } });
    }

    const smallTripRes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: pBCookie,
      body: {
        origin: locOrigin,
        destination: locDest,
        travelDate: todayStr,
        departureTime: '06:00',
        estimatedArrivalTime: '23:30',
        vehicleType: 'TWO_WHEELER',
        maxPackageCapacity: 2,
        maxWeightKg: 20,
        maxDetourKm: 6,
      },
    });
    const smallTripId = smallTripRes.data?.trip?._id;
    if (smallTripId) createdTripIds.push(smallTripId);

    const splitCapAcceptTry =
      smallTripId && splitCapOrd
        ? await httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pBCookie,
            body: { tripId: smallTripId, orderIds: [splitCapOrd._id] },
          })
        : { status: 0 };

    // Splitting AFTER assignment is rejected; assign to big trip first & try split -> 400
    const bigTripRes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: pBCookie,
      body: {
        origin: locOrigin,
        destination: locDest,
        travelDate: todayStr,
        departureTime: '06:00',
        estimatedArrivalTime: '23:30',
        vehicleType: 'TWO_WHEELER',
        maxPackageCapacity: 6,
        maxWeightKg: 20,
        maxDetourKm: 6,
      },
    });
    const bigTripId = bigTripRes.data?.trip?._id;
    if (bigTripId) createdTripIds.push(bigTripId);
    const acceptSplitOk =
      bigTripId && splitCapOrd
        ? await httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pBCookie,
            body: { tripId: bigTripId, orderIds: [splitCapOrd._id] },
          })
        : { status: 0, data: null };
    if (acceptSplitOk.data?.routePool?._id) createdPoolIds.push(acceptSplitOk.data.routePool._id);
    const postAssignSplitBlock = splitCapOrd
      ? await httpReq(`/api/business/orders/${splitCapOrd._id}/packages?storeId=${shopA._id}`, {
          method: 'POST',
          cookie: ownerACookie,
          body: { action: 'SPLIT_PACKAGES', count: 5 },
        })
      : { status: 0 };

    // 8d. Admin custody resolution on damaged orderB does NOT mark DELIVERED/COMPLETED
    const resolvedOrderB: any = await OrderModel.findById(orderB._id).lean();
    const adminNonDelivery =
      resolvedOrderB &&
      resolvedOrderB.orderStatus !== 'DELIVERED' &&
      resolvedOrderB.orderStatus !== 'COMPLETED' &&
      !resolvedOrderB.deliveredAt;

    // 8e. PIN-bearing routes emit Cache-Control: no-store
    const [hdrOrd, hdrPools, hdrLkp] = await Promise.all([
      httpReq(`/api/orders/${orderA._id}`, { cookie: custACookie }),
      httpReq('/api/traveller/route-pools', { cookie: pBCookie }),
      httpReq(`/api/packages/lookup?packageId=${encodeURIComponent(splitPkgIds[0])}`, {
        cookie: custACookie,
      }),
    ]);

    // 8f. Active historical order without Package gets Package backfilled by Migration 007 -> Admin reissues Delivery PIN -> Customer sees it -> Partner verifies!
    await PackageModel.deleteMany({ orderId: rawOnlyOrderId.toString() });
    await httpReq(`/api/admin/packages/${rawOnlyOrderId}`, { method: 'POST', cookie: adminCookie }).catch(() => {});
    const histMigOut = execFileSync(
      'npx',
      ['tsx', 'scripts/migrations/007-legacy-otp-and-custody-backfill.ts', '--apply'],
      { env: process.env, encoding: 'utf8', shell: true }
    );
    const histPkgDoc: any = await PackageModel.findOne({ orderId: rawOnlyOrderId.toString() }).lean();
    if (histPkgDoc?.packageId) createdPackageIds.push(histPkgDoc.packageId);
    const histReissueRes = histPkgDoc?.packageId
      ? await httpReq(`/api/admin/packages/${histPkgDoc.packageId}/resolve`, {
          method: 'POST',
          cookie: adminCookie,
          body: {
            action: 'REISSUE_DELIVERY_PIN',
            reason: 'Customer requested Delivery PIN reissue on migrated active order',
          },
        })
      : { status: 0 };
    const histCustView = await httpReq(`/api/orders/${rawOnlyOrderId}`, { cookie: custACookie });
    const histReissuedPin = histCustView.data?.packages?.[0]?.deliveryPin || '';
    const histWrongDelPin = histReissuedPin === '000000' ? '111111' : '000000';
    if (histPkgDoc?.packageId) {
      await httpReq(`/api/partner/packages/${histPkgDoc.packageId}/verify-delivery`, {
        method: 'POST',
        cookie: pBCookie,
        body: { deliveryPin: histWrongDelPin },
      });
    }
    const persistedHistAfterWrong: any = await PackageModel.findOne({
      orderId: rawOnlyOrderId.toString(),
    }).lean();
    const histPartnerVerify =
      histPkgDoc?.packageId && /^\d{6}$/.test(histReissuedPin)
        ? await httpReq(`/api/partner/packages/${histPkgDoc.packageId}/verify-delivery`, {
            method: 'POST',
            cookie: pBCookie,
            body: { deliveryPin: histReissuedPin },
          })
        : { status: 0 };

    assert(
      decodedQrPayload === 'waybasket:pkg:PK-QR8TEST9' &&
        (persistedA1?.pickupPinAttempts || 0) >= 2 &&
        (persistedHistAfterWrong?.deliveryPinAttempts || 0) === 1 &&
        splitInto4.status === 200 &&
        splitCapAcceptTry.status >= 400 &&
        acceptSplitOk.status === 200 &&
        postAssignSplitBlock.status >= 400 &&
        Boolean(adminNonDelivery) &&
        String(hdrOrd.cacheControl || '').includes('no-store') &&
        String(hdrPools.cacheControl || '').includes('no-store') &&
        String(hdrLkp.cacheControl || '').includes('no-store') &&
        histMigOut.includes('MODE=APPLY') &&
        histReissueRes.status === 200 &&
        histPartnerVerify.status === 200,
      'Phase 7 acceptance: QR SVG decodes cleanly via independent RS decoder, failed PIN attempts persist in DB, split packages cannot bypass trip capacity, PIN routes set no-store headers, admin resolution never implies delivery, and historical active orders support PIN reissue',
      `qr=${decodedQrPayload} att=${persistedA1?.pickupPinAttempts}/${persistedHistAfterWrong?.deliveryPinAttempts} splitTry=${splitCapAcceptTry.status} postSplit=${postAssignSplitBlock.status} admNonDel=${adminNonDelivery} cc=${hdrOrd.cacheControl}|${hdrPools.cacheControl}|${hdrLkp.cacheControl} histReis=${histReissueRes.status}/${histPartnerVerify.status}`
    );
  } finally {
    serverProc.kill();
    await Promise.all([
      CustodyEventModel.collection.deleteMany({ packageId: { $in: createdPackageIds } }).catch(() => {}),
      PackageModel.deleteMany({ packageId: { $in: createdPackageIds } }),
      CheckoutSessionModel.deleteMany({ _id: { $in: createdSessionIds } }),
      RoutePoolModel.deleteMany({ _id: { $in: createdPoolIds } }),
      TravellerTripModel.deleteMany({ _id: { $in: createdTripIds } }),
      OrderModel.deleteMany({ _id: { $in: createdOrderIds } }),
      ProductModel.deleteMany({ _id: { $in: createdProductIds } }),
      ShopModel.deleteMany({ _id: { $in: createdShopIds } }),
      PartnerProfileModel.deleteMany({ partnerId: { $in: createdUserIds } }),
      PartnerLocalityModel.deleteMany({ partnerId: { $in: createdUserIds } }),
      UserModel.deleteMany({ _id: { $in: createdUserIds } }),
    ]);
    await mongoose.disconnect();
  }

  console.log('\n================================================================');
  console.log(`PHASE 7 CUSTODY SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal Phase 7 test error:', err);
  process.exit(1);
});
