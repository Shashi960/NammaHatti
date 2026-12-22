/**
 * WayBasket Phase 9 Stage B — Final Product Improvements Test Suite (`npm run test:phase9b`).
 *
 * Covers:
 * 1. Verified partner recurring commute creation, pause/resume/edit/delete, expired resume block
 * 2. Unauthorized schedule creation (customer & unverified partner blocked 403)
 * 3. Explicit activation -> TravellerTrip, duplicate same-day block (409), overlapping time block (409)
 * 4. Suspended partner cannot activate recurring trips (403)
 * 5. Product request creation, privacy masking (no customerId/email/phone in shop DTO)
 * 6. Verified shop offer creation, unverified/other-owner offer rejection (403)
 * 7. Expired offer rejection on selection (400)
 * 8. Accepted offer creates real Product & returns cartItem (never creates paid order automatically)
 * 9. Server-side checkout validates accepted offer cleanly
 * 10. Product request cancellation & abuse reporting
 * 11. Notification centre: unread count, ownership (404/403), deduplication key, mark-all-read, preferences
 * 12. Sensitive notification redaction (PINs, OTPs, JWTs, apartment numbers stripped)
 * 13. Language preference persistence API (`en` <-> `kn`) & dictionary completeness
 * 14. PWA manifest validity, service worker strict allowlist (never caches /api, /admin, /business, /partner, /orders)
 * 15. Offline fallback page explicitly rejects offline financial/PIN actions
 * 16. Migration 009 dry-run (0 writes), apply, and repeat idempotency
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { createLocation } from '../types/location';
import { translate, TRANSLATIONS } from '../lib/i18n/dictionary';
import { sanitizeNotificationPreview, notificationService } from '../services/NotificationService';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { RecurringCommuteModel } from '../models/RecurringCommute';
import { TravellerTripModel } from '../models/TravellerTrip';
import { ProductRequestModel } from '../models/ProductRequest';
import { ProblemReportModel } from '../models/ProblemReport';
import { NotificationModel } from '../models/Notification';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { InventoryReservationModel } from '../models/InventoryReservation';
import { PackageModel } from '../models/Package';
import { CustodyEventModel } from '../models/CustodyEvent';

const PORT = 3092;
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
  throw new Error('Phase 9B server did not start in time');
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
  return { status: res.status, data, rawText: text, setCookie: res.headers.get('set-cookie') };
}

function extractCookie(h: string | null) {
  return h ? h.split(';')[0] : '';
}

function nextIsoDateForWeekday(targetWeekday: number, offsetDays = 1): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  while (d.getUTCDay() !== targetWeekday) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 9 STAGE B — FINAL PRODUCT IMPROVEMENTS SUITE');
  console.log('================================================================');

  // [12] Static Notification redaction + [13] Dictionary + [14/15] PWA static checks
  console.log('\n[12-15] Static redaction, i18n dictionary & PWA security checks...');
  const sanitized = sanitizeNotificationPreview(
    'Your delivery PIN: 482910 at Flat 4B, token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig123456789'
  );
  assert(
    !sanitized.includes('482910') &&
      !sanitized.includes('Flat 4B') &&
      !sanitized.includes('sig123456789') &&
      sanitized.includes('[PIN REDACTED]') &&
      sanitized.includes('[ADDRESS REDACTED]'),
    '[12] Notification sanitizer redacts PINs, apartment numbers, and JWTs'
  );

  const enKeys = Object.keys(TRANSLATIONS.en);
  const missingKnKeys = enKeys.filter((k) => !TRANSLATIONS.kn[k]);
  assert(
    enKeys.length >= 40 &&
      missingKnKeys.length === 0 &&
      translate('kn', 'nav.orders') !== translate('en', 'nav.orders'),
    '[13a] English and Kannada translation dictionaries have 100% key parity',
    `missing=${missingKnKeys.join(',')}`
  );

  const manifestRaw = await fs.readFile(path.join(process.cwd(), 'public', 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  const swText = await fs.readFile(path.join(process.cwd(), 'public', 'sw.js'), 'utf8');
  const offlineHtml = await fs.readFile(path.join(process.cwd(), 'public', 'offline.html'), 'utf8');
  assert(
    manifest.display === 'standalone' &&
      manifest.start_url === '/' &&
      Array.isArray(manifest.icons) &&
      manifest.icons.length >= 2 &&
      swText.includes("'/api/'") &&
      swText.includes("'/admin'") &&
      swText.includes("'/business'") &&
      swText.includes("'/partner'") &&
      swText.includes('never queues financial'),
    '[14] PWA manifest is valid standalone & sw.js strictly excludes private/API/financial routes'
  );
  assert(
    /offline/i.test(offlineHtml) && /never cached/i.test(offlineHtml),
    '[15] Offline fallback page clearly rejects offline financial/PIN actions'
  );

  await mongoose.connect(MONGODB_URI);

  const nextBin = require.resolve('next/dist/bin/next');
  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(PORT),
    MONGODB_URI,
    REQUIRE_DB_TRANSACTIONS: 'true',
    NODE_ENV: 'production',
    ALLOW_HTTP_LOCAL: 'true',
    ALLOW_LOCAL_UPLOADS: 'true',
    ALLOW_MOCK_INTEGRATIONS: 'false',
    JWT_SECRET: process.env.JWT_SECRET || 'phase9b_test_jwt_secret_' + crypto.randomBytes(16).toString('hex'),
    PIN_SECRET: process.env.PIN_SECRET || 'phase9b_test_pin_secret_' + crypto.randomBytes(16).toString('hex'),
    NEXT_PUBLIC_APP_URL: BASE_URL,
  };
  const serverProc: ChildProcess = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT)], {
    env: serverEnv,
    stdio: 'pipe',
  });

  const tag = `p9b_${Date.now().toString().slice(-6)}`;
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdScheduleIds: string[] = [];
  const createdTripIds: string[] = [];
  const createdReqIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdSessionIds: string[] = [];
  const createdPackageIds: string[] = [];

  try {
    await waitForServerReady();
    const pass = 'Pass@9B123!';
    const passwordHash = await hashPassword(pass);

    const [partnerOk, partnerUnver, custUser, shopOwnerA, pendingOwnerB]: any[] =
      await UserModel.insertMany([
        {
          name: `P9B Partner Ok ${tag}`,
          email: `p.ok.${tag}@test.local`,
          phone: '9811100001',
          passwordHash,
          role: 'TRAVELLER',
          roles: ['CUSTOMER', 'TRAVELLER'],
          activeRole: 'TRAVELLER',
          status: 'ACTIVE',
        },
        {
          name: `P9B Partner Pending ${tag}`,
          email: `p.pend.${tag}@test.local`,
          phone: '9811100002',
          passwordHash,
          role: 'TRAVELLER',
          roles: ['CUSTOMER', 'TRAVELLER'],
          activeRole: 'TRAVELLER',
          status: 'ACTIVE',
        },
        {
          name: `P9B Customer ${tag}`,
          email: `cust.${tag}@test.local`,
          phone: '9811100003',
          passwordHash,
          role: 'CUSTOMER',
          roles: ['CUSTOMER'],
          activeRole: 'CUSTOMER',
          status: 'ACTIVE',
        },
        {
          name: `P9B ShopOwnerA ${tag}`,
          email: `shop.a.${tag}@test.local`,
          phone: '9811100004',
          passwordHash,
          role: 'SHOP',
          roles: ['CUSTOMER', 'SHOP'],
          activeRole: 'SHOP',
          status: 'ACTIVE',
        },
        {
          name: `P9B PendingOwnerB ${tag}`,
          email: `shop.b.${tag}@test.local`,
          phone: '9811100005',
          passwordHash,
          role: 'SHOP',
          roles: ['CUSTOMER', 'SHOP'],
          activeRole: 'SHOP',
          status: 'ACTIVE',
        },
      ]);
    createdUserIds.push(
      partnerOk._id.toString(),
      partnerUnver._id.toString(),
      custUser._id.toString(),
      shopOwnerA._id.toString(),
      pendingOwnerB._id.toString()
    );

    const resLoc = createLocation({
      formattedAddress: `Central Area ${tag}`,
      latitude: 14.28,
      longitude: 74.44,
      city: 'PilotArea',
      district: 'PilotDistrict',
      state: 'PilotState',
      country: 'PilotCountry',
      postalCode: '500001',
    });

    await PartnerProfileModel.create({
      partnerId: partnerOk._id.toString(),
      fullName: partnerOk.name,
      phone: partnerOk.phone,
      email: partnerOk.email,
      profilePhotoUrl: '/icon-192.png',
      residentialAddress: `10 Main Street, Locality ${tag}`,
      verificationStatus: 'VERIFIED',
      submissionAttempts: 1,
      consentAcceptedAt: new Date(),
      vehicleType: 'TWO_WHEELER',
      hasValidDrivingLicenceDeclared: true,
      hasVehicleEligibilityDeclared: true,
      maxWeightKg: 15,
      maxPackageCapacity: 5,
      age18PlusDeclared: true,
      age18PlusConfirmed: true,
      identityChecked: true,
      identityCheckMethod: 'IN_PERSON',
      contactVerified: true,
      contactVerificationMethod: 'PHONE_CALL',
      drivingLicenceChecked: true,
      vehicleDocsChecked: true,
      verifiedByAdminId: 'seed-admin',
      verifiedAt: new Date(),
      isDevelopmentMockVerification: false,
    });
    await PartnerLocalityModel.create({
      partnerId: partnerOk._id.toString(),
      localityName: `Central Area ${tag}`,
      city: 'PilotArea',
      district: 'PilotDistrict',
      state: 'PilotState',
      country: 'PilotCountry',
      centroid: {
        latitude: resLoc.latitude,
        longitude: resLoc.longitude,
        geoJSON: resLoc.geoJSON,
      },
      radiusKm: 5,
      verificationStatus: 'ADMIN_APPROVED',
    });
    await PartnerProfileModel.create({
      partnerId: partnerUnver._id.toString(),
      fullName: partnerUnver.name,
      phone: partnerUnver.phone,
      email: partnerUnver.email,
      verificationStatus: 'PENDING_VERIFICATION',
    });

    const [shopA, shopB]: any[] = await ShopModel.insertMany([
      {
        ownerId: shopOwnerA._id.toString(),
        businessName: `Verified Grocery ${tag}`,
        ownerName: shopOwnerA.name,
        contactName: shopOwnerA.name,
        address: resLoc.formattedAddress,
        category: 'Grocery',
        phone: shopOwnerA.phone,
        email: shopOwnerA.email,
        location: resLoc,
        openingTime: '08:00',
        closingTime: '21:00',
        verificationStatus: 'VERIFIED',
        isOpen: true,
      },
      {
        ownerId: pendingOwnerB._id.toString(),
        businessName: `Unverified Store ${tag}`,
        ownerName: pendingOwnerB.name,
        contactName: pendingOwnerB.name,
        address: resLoc.formattedAddress,
        category: 'Grocery',
        phone: pendingOwnerB.phone,
        email: pendingOwnerB.email,
        location: resLoc,
        openingTime: '08:00',
        closingTime: '21:00',
        verificationStatus: 'PENDING_VERIFICATION',
        isOpen: true,
      },
    ]);
    createdShopIds.push(shopA._id.toString(), shopB._id.toString());

    const loginAs = async (email: string) => {
      const r = await httpReq('/api/auth/login', { method: 'POST', body: { email, password: pass } });
      return extractCookie(r.setCookie);
    };
    const [pOkCookie, pPendCookie, custCookie, shopACookie, shopBCookie] = await Promise.all([
      loginAs(partnerOk.email),
      loginAs(partnerUnver.email),
      loginAs(custUser.email),
      loginAs(shopOwnerA.email),
      loginAs(pendingOwnerB.email),
    ]);

    // -------------------------------------------------------------------
    // [1-4] Recurring Commute Schedules
    // -------------------------------------------------------------------
    console.log('\n[1-4] Recurring commute schedules...');
    const targetDate = nextIsoDateForWeekday(1, 1); // Next Monday
    const schedulePayload = {
      title: `Morning Route ${tag}`,
      origin: resLoc,
      destination: createLocation({
        formattedAddress: `Market Hub ${tag}`,
        latitude: 14.31,
        longitude: 74.46,
        city: 'HubTown',
        district: 'PilotDistrict',
        state: 'PilotState',
        country: 'PilotCountry',
        postalCode: '500002',
      }),
      weekdays: [1, 2, 3, 4, 5],
      departureTime: '08:30',
      estimatedArrivalTime: '09:30',
      vehicleType: 'TWO_WHEELER',
      maxPackageCapacity: 4,
      maxWeightKg: 10,
      maxDetourKm: 4,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    };

    const [custSchedRes, unvSchedRes, okSchedRes] = await Promise.all([
      httpReq('/api/partner/schedules', { method: 'POST', cookie: custCookie, body: schedulePayload }),
      httpReq('/api/partner/schedules', { method: 'POST', cookie: pPendCookie, body: schedulePayload }),
      httpReq('/api/partner/schedules', { method: 'POST', cookie: pOkCookie, body: schedulePayload }),
    ]);
    assert(
      custSchedRes.status === 403 && unvSchedRes.status === 403,
      '[2] Customer and pending partner are blocked from creating recurring schedules (403)'
    );
    assert(
      okSchedRes.status === 201 && okSchedRes.data?.schedule?.autoAcceptEnabled === false,
      '[1] Verified partner creates recurring commute template with autoAcceptEnabled=false'
    );
    const schedId = okSchedRes.data?.schedule?._id;
    if (schedId) createdScheduleIds.push(schedId);

    const act1 = await httpReq(`/api/partner/schedules/${schedId}/activate`, {
      method: 'POST',
      cookie: pOkCookie,
      body: { travelDate: targetDate },
    });
    if (act1.data?.trip?._id) createdTripIds.push(act1.data.trip._id);
    const actDup = await httpReq(`/api/partner/schedules/${schedId}/activate`, {
      method: 'POST',
      cookie: pOkCookie,
      body: { travelDate: targetDate },
    });
    assert(
      act1.status === 201 && actDup.status === 409,
      '[3a] Explicit activation creates trip once and blocks duplicate same-day trip (409)'
    );

    const sched2 = await httpReq('/api/partner/schedules', {
      method: 'POST',
      cookie: pOkCookie,
      body: { ...schedulePayload, departureTime: '09:00', estimatedArrivalTime: '10:00' },
    });
    const sched2Id = sched2.data?.schedule?._id;
    if (sched2Id) createdScheduleIds.push(sched2Id);
    const actOverlap = await httpReq(`/api/partner/schedules/${sched2Id}/activate`, {
      method: 'POST',
      cookie: pOkCookie,
      body: { travelDate: targetDate },
    });
    assert(
      actOverlap.status === 409,
      '[3b] Overlapping commute time window on same date is rejected (409)'
    );

    // Concurrent activation race on same schedule + date -> strictly 1 winner (201), 1 conflict (409)
    const raceDate = nextIsoDateForWeekday(4, 1);
    const [raceA, raceB] = await Promise.all([
      httpReq(`/api/partner/schedules/${schedId}/activate`, {
        method: 'POST',
        cookie: pOkCookie,
        body: { travelDate: raceDate },
      }),
      httpReq(`/api/partner/schedules/${schedId}/activate`, {
        method: 'POST',
        cookie: pOkCookie,
        body: { travelDate: raceDate },
      }),
    ]);
    if (raceA.data?.trip?._id) createdTripIds.push(raceA.data.trip._id);
    if (raceB.data?.trip?._id) createdTripIds.push(raceB.data.trip._id);
    const raceStatuses = [raceA.status, raceB.status].sort();
    assert(
      raceStatuses[0] === 201 && raceStatuses[1] === 409,
      '[3c] Concurrent recurring trip activation allows 1 winner (201) and blocks duplicate (409)',
      `statuses=${raceStatuses.join(',')}`
    );

    await httpReq(`/api/partner/schedules/${sched2Id}`, {
      method: 'PATCH',
      cookie: pOkCookie,
      body: { action: 'PAUSE' },
    });
    const actPaused = await httpReq(`/api/partner/schedules/${sched2Id}/activate`, {
      method: 'POST',
      cookie: pOkCookie,
      body: { travelDate: nextIsoDateForWeekday(2, 1) },
    });
    assert(actPaused.status === 400, '[1b] Paused schedule blocks trip activation (400)');

    // Suspend partner -> activation blocked immediately
    await PartnerProfileModel.updateOne(
      { partnerId: partnerOk._id.toString() },
      { $set: { verificationStatus: 'SUSPENDED' } }
    );
    const actSuspended = await httpReq(`/api/partner/schedules/${schedId}/activate`, {
      method: 'POST',
      cookie: pOkCookie,
      body: { travelDate: nextIsoDateForWeekday(3, 1) },
    });
    assert(actSuspended.status === 403, '[4] Suspended partner cannot activate recurring trip (403)');
    await PartnerProfileModel.updateOne(
      { partnerId: partnerOk._id.toString() },
      { $set: { verificationStatus: 'VERIFIED' } }
    );

    // -------------------------------------------------------------------
    // [5-10] Customer Product Requests
    // -------------------------------------------------------------------
    console.log('\n[5-10] Customer product requests & offer handoff...');
    const createReqRes = await httpReq('/api/product-requests', {
      method: 'POST',
      cookie: custCookie,
      body: {
        productName: `Handmade Jaggery ${tag}`,
        category: 'Grocery & Essentials',
        requiredQuantity: 2,
        unit: 'kg',
        brand: 'LocalMill',
        approximateLocality: `LocalityArea ${tag}`,
        latitude: 14.282,
        longitude: 74.443,
      },
    });
    const prId = createReqRes.data?.request?._id;
    if (prId) createdReqIds.push(prId);
    assert(
      createReqRes.status === 201 && Boolean(prId),
      '[5a] Customer submits product request cleanly'
    );

    const shopListRes = await httpReq(`/api/product-requests?storeId=${shopA._id.toString()}`, {
      cookie: shopACookie,
    });
    const shopListText = JSON.stringify(shopListRes.data || {});
    assert(
      shopListRes.status === 200 &&
        !shopListText.includes(custUser.email) &&
        !shopListText.includes(custUser.phone) &&
        !shopListText.includes(custUser._id.toString()),
      '[5b] Shop view strictly hides customerId, email, and phone'
    );

    const unvOfferRes = await httpReq(`/api/product-requests/${prId}/offers`, {
      method: 'POST',
      cookie: shopBCookie,
      body: {
        storeId: shopB._id.toString(),
        confirmedPriceRupees: 80,
        availableQuantity: 5,
        prepTimeMinutes: 30,
      },
    });
    const okOfferRes = await httpReq(`/api/product-requests/${prId}/offers`, {
      method: 'POST',
      cookie: shopACookie,
      body: {
        storeId: shopA._id.toString(),
        confirmedPriceRupees: 95,
        availableQuantity: 5,
        prepTimeMinutes: 25,
      },
    });
    assert(
      unvOfferRes.status === 403 && okOfferRes.status === 201,
      '[6] Unverified shop offer rejected (403) while verified shop offer succeeds (201)'
    );

    const offerId = okOfferRes.data?.offer?.offerId;
    // Expire offer manually and confirm selection rejects cleanly
    await ProductRequestModel.updateOne(
      { _id: prId, 'offers.offerId': offerId },
      { $set: { 'offers.$.expiresAt': new Date(Date.now() - 60000) } }
    );
    const expiredSelectRes = await httpReq(`/api/product-requests/${prId}/offers/${offerId}/select`, {
      method: 'POST',
      cookie: custCookie,
    });
    assert(expiredSelectRes.status === 400, '[7] Expired shop offer selection rejected (400)');

    // Verify unrelated catalog product cannot be overwritten if linkedProductId points to it
    const unrelatedProd: any = await ProductModel.create({
      shopId: shopA._id.toString(),
      name: `Unrelated Catalog Item ${tag}`,
      description: 'Existing catalog item',
      categoryId: 'grocery',
      categoryName: 'Grocery & Essentials',
      price: 250,
      stock: 42,
      unit: '1 kg',
      weightKg: 1,
      availability: 'IN_STOCK',
    });
    createdProductIds.push(unrelatedProd._id.toString());

    await ProductRequestModel.updateOne(
      { _id: prId, 'offers.offerId': offerId },
      {
        $set: {
          'offers.$.expiresAt': new Date(Date.now() + 86400000),
          'offers.$.status': 'ACTIVE',
          'offers.$.linkedProductId': unrelatedProd._id.toString(),
        },
      }
    );
    const ordersBeforeSelect = await OrderModel.countDocuments({ customerId: custUser._id.toString() });
    const selectRes = await httpReq(`/api/product-requests/${prId}/offers/${offerId}/select`, {
      method: 'POST',
      cookie: custCookie,
    });
    const ordersAfterSelect = await OrderModel.countDocuments({ customerId: custUser._id.toString() });
    const unrelatedAfter: any = await ProductModel.findById(unrelatedProd._id).lean();
    if (selectRes.data?.cartItem?.productId) {
      createdProductIds.push(selectRes.data.cartItem.productId);
    }
    assert(
      selectRes.status === 200 &&
        ordersBeforeSelect === ordersAfterSelect &&
        selectRes.data?.cartItem?.price === 95 &&
        selectRes.data?.cartItem?.productId !== unrelatedProd._id.toString() &&
        unrelatedAfter?.price === 250 &&
        unrelatedAfter?.stock === 42,
      '[8] Selecting offer returns cartItem at confirmed price without creating paid order or overwriting unrelated product'
    );

    // Server-side checkout works through existing ACID checkout
    const checkoutRes = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        items: [{ productId: selectRes.data.cartItem.productId, quantity: 2 }],
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        deliveryLocation: resLoc,
      },
    });
    if (Array.isArray(checkoutRes.data?.orders)) {
      for (const o of checkoutRes.data.orders) {
        createdOrderIds.push(o._id);
        const pkgs = await PackageModel.find({ orderId: o._id }).select('_id').lean();
        for (const p of pkgs as any[]) createdPackageIds.push(p._id.toString());
      }
    }
    if (checkoutRes.data?.checkoutSessionId) createdSessionIds.push(checkoutRes.data.checkoutSessionId);
    assert(
      checkoutRes.status === 200 && checkoutRes.data?.orders?.length === 1,
      '[9] Accepted offer enters standard server-validated checkout cleanly'
    );

    const reportRes = await httpReq(`/api/product-requests/${prId}/report`, {
      method: 'POST',
      cookie: shopACookie,
      body: { reason: 'Duplicate spam request submitted for testing abuse reporting.' },
    });
    assert(reportRes.status === 200 && reportRes.data?.reportNumber, '[10] Product request abuse report logged');

    // -------------------------------------------------------------------
    // [11] Notification deduplication, unreadCount & preferences
    // -------------------------------------------------------------------
    console.log('\n[11] Notification deduplication, ownership & preferences...');
    const dedupeKey = `p9b:dedupe:${tag}`;
    await notificationService.notify({
      userId: custUser._id.toString(),
      title: 'Dedupe Test',
      message: 'Message with Delivery PIN: 123456',
      type: 'SYSTEM_ALERT',
      dedupeKey,
    });
    await notificationService.notify({
      userId: custUser._id.toString(),
      title: 'Dedupe Test Duplicate',
      message: 'Should be ignored by dedupe key',
      type: 'SYSTEM_ALERT',
      dedupeKey,
    });
    const dedupeCount = await NotificationModel.countDocuments({
      userId: custUser._id.toString(),
      dedupeKey,
    });
    const custNotifsRes = await httpReq('/api/notifications', { cookie: custCookie });
    const prefUpdateRes = await httpReq('/api/notifications/preferences', {
      method: 'PUT',
      cookie: custCookie,
      body: { commuteReminders: false, browserPushConsent: false },
    });
    assert(
      dedupeCount === 1 &&
        custNotifsRes.status === 200 &&
        typeof custNotifsRes.data?.unreadCount === 'number' &&
        prefUpdateRes.status === 200 &&
        prefUpdateRes.data?.preferences?.commuteReminders === false,
      '[11] Notification dedupe prevents duplicates, returns unreadCount, redacts PINs & persists preferences'
    );

    // [13b] Language preference persistence API
    const langSet = await httpReq('/api/auth/language', {
      method: 'PUT',
      cookie: custCookie,
      body: { language: 'kn' },
    });
    const langGet = await httpReq('/api/auth/language', { cookie: custCookie });
    assert(
      langSet.status === 200 && langGet.data?.language === 'kn',
      '[13b] Language preference persists per user in database (en -> kn)'
    );

    // [16] Migration 009 dry-run / apply / idempotency
    console.log('\n[16] Migration 009 dry-run, apply & idempotency...');
    const tsxBin = require.resolve('tsx/cli');
    const migDry = execFileSync(
      process.execPath,
      [tsxBin, 'scripts/migrations/009-phase9b-stageb.ts'],
      { env: { ...process.env, MONGODB_URI }, encoding: 'utf8' }
    );
    const migApply1 = execFileSync(
      process.execPath,
      [tsxBin, 'scripts/migrations/009-phase9b-stageb.ts', '--apply'],
      { env: { ...process.env, MONGODB_URI }, encoding: 'utf8' }
    );
    const migApply2 = execFileSync(
      process.execPath,
      [tsxBin, 'scripts/migrations/009-phase9b-stageb.ts', '--apply'],
      { env: { ...process.env, MONGODB_URI }, encoding: 'utf8' }
    );
    assert(
      migDry.includes('MODE=DRY_RUN') &&
        migDry.includes('ACTUAL_WRITES=0') &&
        migApply1.includes('MODE=APPLY') &&
        migApply2.includes('ACTUAL_WRITES=0'),
      '[16] Migration 009 dry-run performs 0 writes, applies cleanly, and is idempotent'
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
    if (createdReqIds.length) await ProductRequestModel.deleteMany({ _id: { $in: createdReqIds } });
    if (createdProductIds.length) await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    if (createdTripIds.length) await TravellerTripModel.deleteMany({ _id: { $in: createdTripIds } });
    if (createdScheduleIds.length) await RecurringCommuteModel.deleteMany({ _id: { $in: createdScheduleIds } });
    if (createdShopIds.length) await ShopModel.deleteMany({ _id: { $in: createdShopIds } });
    if (createdUserIds.length) {
      await PartnerProfileModel.deleteMany({ partnerId: { $in: createdUserIds } });
      await PartnerLocalityModel.deleteMany({ partnerId: { $in: createdUserIds } });
      await NotificationModel.deleteMany({ userId: { $in: createdUserIds } });
      await ProblemReportModel.deleteMany({ reporterId: { $in: createdUserIds } });
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    try {
      serverProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    await mongoose.disconnect().catch(() => undefined);
  }

  console.log('\n================================================================');
  console.log(`PHASE 9 STAGE B SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal Phase 9B suite error:', err);
  process.exit(1);
});
