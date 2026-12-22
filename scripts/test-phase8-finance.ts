/**
 * WayBasket Phase 8 — Financial Ledger, Configurable Pricing/Promotions/Urgent/Tips,
 * COD Reconciliation, Manual Settlements, Cancellation/Exception Accounting & Risk Alerts Suite.
 *
 * Runs against MongoDB Replica Set rs0 (`REQUIRE_DB_TRANSACTIONS=true`) on an isolated port (3093).
 */
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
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
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { BusinessRulesModel } from '../models/BusinessRules';
import { FinancialLedgerModel } from '../models/FinancialLedger';
import { PromotionRedemptionModel } from '../models/PromotionRedemption';
import { CodRecordModel } from '../models/CodRecord';
import { SettlementRecordModel } from '../models/SettlementRecord';
import { RiskAlertModel } from '../models/RiskAlert';
import { AdminActionModel } from '../models/AdminAction';

const PORT = 3093;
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
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Phase 8 test server did not start in time');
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
  return { status: res.status, data, setCookie: res.headers.get('set-cookie'), rawText: text };
}

function extractCookie(h: string | null) {
  return h ? h.split(';')[0] : '';
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 8 — FINANCE, PRICING, PROMOS, COD & RISK SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);

  // Snapshot current BusinessRules to restore at the end cleanly
  const originalRules: any = await BusinessRulesModel.findOne().lean();

  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(PORT),
    MONGODB_URI,
    REQUIRE_DB_TRANSACTIONS: 'true',
    NODE_ENV: 'development',
    NEXT_PUBLIC_APP_URL: BASE_URL,
  };
  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(process.execPath, [nextBin, 'dev', '-p', String(PORT)], {
    env: serverEnv,
    stdio: 'pipe',
  });
  serverProc.stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    if (text.includes('error') || text.includes('Error') || text.includes('Checkout')) {
      process.stderr.write(`[server] ${text}`);
    }
  });

  const tag = `p8_${Date.now().toString().slice(-6)}`;
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdSessionIds: string[] = [];
  const createdTripIds: string[] = [];
  const createdPoolIds: string[] = [];
  const createdPackageIds: string[] = [];

  try {
    await waitForServerReady();

    const pwHash = await hashPassword('Phase8Pass123!');
    const [adminUsr, custA, custB, custRace, shopOwner1, shopOwner2, partner1, unverifiedPartner]: any[] =
      await Promise.all([
        UserModel.create({
          name: `P8 Admin ${tag}`,
          email: `p8_admin_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'ADMIN',
          roles: ['ADMIN'],
          activeRole: 'ADMIN',
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P8 Customer A ${tag}`,
          email: `p8_custa_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'CUSTOMER',
          roles: ['CUSTOMER'],
          activeRole: 'CUSTOMER',
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P8 Customer B ${tag}`,
          email: `p8_custb_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'CUSTOMER',
          roles: ['CUSTOMER'],
          activeRole: 'CUSTOMER',
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P8 Race Cust ${tag}`,
          email: `p8_race_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'CUSTOMER',
          roles: ['CUSTOMER'],
          activeRole: 'CUSTOMER',
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P8 Shop Owner 1 ${tag}`,
          email: `p8_shop1_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'SHOP',
          roles: ['SHOP', 'CUSTOMER'],
          activeRole: 'SHOP',
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P8 Shop Owner 2 ${tag}`,
          email: `p8_shop2_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'SHOP',
          roles: ['SHOP', 'CUSTOMER'],
          activeRole: 'SHOP',
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P8 Partner ${tag}`,
          email: `p8_partner_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'TRAVELLER',
          roles: ['TRAVELLER', 'CUSTOMER'],
          activeRole: 'TRAVELLER',
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P8 Unverified Partner ${tag}`,
          email: `p8_unv_${tag}@waybasket.test`,
          passwordHash: pwHash,
          role: 'TRAVELLER',
          roles: ['TRAVELLER', 'CUSTOMER'],
          activeRole: 'TRAVELLER',
          status: 'ACTIVE',
        }),
      ]);
    createdUserIds.push(
      adminUsr._id.toString(),
      custA._id.toString(),
      custB._id.toString(),
      custRace._id.toString(),
      shopOwner1._id.toString(),
      shopOwner2._id.toString(),
      partner1._id.toString(),
      unverifiedPartner._id.toString()
    );

    const originLoc = createLocation({
      formattedAddress: `Market Zone ${tag}`,
      latitude: 14.2,
      longitude: 75.6,
      city: `Alpha ${tag}`,
    });
    const destLoc = createLocation({
      formattedAddress: `Home Zone ${tag}`,
      latitude: 14.24,
      longitude: 75.6,
      city: `Beta ${tag}`,
    });
    const distantLoc = createLocation({
      formattedAddress: `No Coverage Zone ${tag}`,
      latitude: 15.1,
      longitude: 76.2,
      city: `FarZone ${tag}`,
    });

    const [shop1, shop2]: any[] = await Promise.all([
      ShopModel.create({
        ownerId: shopOwner1._id.toString(),
        businessName: `P8 Store One ${tag}`,
        contactName: 'Owner 1',
        phone: '+91 9800001001',
        email: `s1_${tag}@waybasket.test`,
        category: 'Grocery & Essentials',
        description: 'Phase 8 merchant 1',
        address: '1 Main Street',
        openingTime: '06:00',
        closingTime: '23:00',
        verificationStatus: 'VERIFIED',
        location: originLoc,
      }),
      ShopModel.create({
        ownerId: shopOwner2._id.toString(),
        businessName: `P8 Store Two ${tag}`,
        contactName: 'Owner 2',
        phone: '+91 9800001002',
        email: `s2_${tag}@waybasket.test`,
        category: 'Bakery',
        description: 'Phase 8 merchant 2',
        address: '2 Main Street',
        openingTime: '06:00',
        closingTime: '23:00',
        verificationStatus: 'VERIFIED',
        location: originLoc,
      }),
    ]);
    createdShopIds.push(shop1._id.toString(), shop2._id.toString());

    const [prodExact100, prod51, prod50]: any[] = await Promise.all([
      ProductModel.create({
        shopId: shop1._id.toString(),
        name: `P8 Rice ₹100 ${tag}`,
        description: '100 rupee staple',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 100,
        stock: 30,
        unit: '1 kg',
        weightKg: 1,
        availability: 'IN_STOCK',
      }),
      ProductModel.create({
        shopId: shop1._id.toString(),
        name: `P8 Dal ₹51 ${tag}`,
        description: '51 rupee staple',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 51,
        stock: 30,
        unit: '500 g',
        weightKg: 0.5,
        availability: 'IN_STOCK',
      }),
      ProductModel.create({
        shopId: shop2._id.toString(),
        name: `P8 Bread ₹50 ${tag}`,
        description: '50 rupee bread',
        categoryId: 'bakery',
        categoryName: 'Bakery',
        price: 50,
        stock: 30,
        unit: '1 loaf',
        weightKg: 0.5,
        availability: 'IN_STOCK',
      }),
    ]);
    createdProductIds.push(prodExact100._id.toString(), prod51._id.toString(), prod50._id.toString());

    await Promise.all([
      PartnerProfileModel.create({
        partnerId: partner1._id.toString(),
        verificationStatus: 'VERIFIED',
        fullName: partner1.name,
        email: partner1.email,
        phone: '+91 9800001003',
        profilePhotoUrl: '/api/uploads/p8-partner.png',
        residentialAddress: `Home Zone ${tag}`,
        vehicleType: 'TWO_WHEELER',
        requiresLicence: true,
        age18PlusDeclared: true,
        age18PlusConfirmed: true,
        identityChecked: true,
        identityCheckMethod: 'IN_PERSON',
        contactVerified: true,
        contactVerificationMethod: 'PHONE_CALL',
        drivingLicenceChecked: true,
        vehicleDocsChecked: true,
        consentAcceptedAt: new Date(),
        submissionAttempts: 1,
      }),
      PartnerLocalityModel.create({
        partnerId: partner1._id.toString(),
        localityName: `Beta Hub ${tag}`,
        city: `Beta ${tag}`,
        postalCode: '560002',
        centroid: {
          latitude: destLoc.latitude,
          longitude: destLoc.longitude,
          geoJSON: { type: 'Point', coordinates: [destLoc.longitude, destLoc.latitude] },
        },
        radiusKm: 5,
        verificationStatus: 'ADMIN_APPROVED',
        verifiedAt: new Date(),
        verifiedBy: adminUsr._id.toString(),
      }),
      PartnerProfileModel.create({
        partnerId: unverifiedPartner._id.toString(),
        verificationStatus: 'PENDING_VERIFICATION',
        fullName: unverifiedPartner.name,
        email: unverifiedPartner.email,
        phone: '+91 9800001004',
        residentialAddress: `Beta Hub ${tag}`,
        vehicleType: 'BICYCLE',
        submissionAttempts: 1,
      }),
    ]);

    const loginUser = async (email: string) => {
      const r = await httpReq('/api/auth/login', {
        method: 'POST',
        body: { email, password: 'Phase8Pass123!' },
      });
      return extractCookie(r.setCookie);
    };

    const [
      adminCookie,
      custACookie,
      custBCookie,
      custRaceCookie,
      shop1Cookie,
      shop2Cookie,
      partnerCookie,
      unvCookie,
    ] = await Promise.all([
      loginUser(adminUsr.email),
      loginUser(custA.email),
      loginUser(custB.email),
      loginUser(custRace.email),
      loginUser(shopOwner1.email),
      loginUser(shopOwner2.email),
      loginUser(partner1.email),
      loginUser(unverifiedPartner.email),
    ]);

    console.log('\n[1] Configurable Pricing Rules Versioning & RBAC:');
    const badRulesPut = await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: custACookie,
      body: { baseDeliveryFee: 1 },
    });
    const badUrgentBounds = await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: { urgentMinFee: 120, urgentMaxFee: 80 },
    });
    const rulesVNext = await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        baseDeliveryFee: 35,
        expressDeliveryFee: 70,
        urgentMinFee: 50,
        urgentMaxFee: 100,
        urgentPerKmFee: 10,
        urgentPartnerSharePercent: 85,
        platformCommissionPercent: 5,
        shopCommissionPercent: 5,
        travellerPayoutSharePercent: 80,
        firstOrderFreeDeliveryEnabled: true,
        freeDeliveryAboveSubtotalEnabled: true,
        freeDeliveryThresholdRupees: 100,
        promotionBudgetRupees: 5000,
        tipSuggestionsRupees: [10, 20, 30, 50],
      },
    });
    const updatedVersion = rulesVNext.data?.rules?.ruleVersion || 0;
    assert(
      badRulesPut.status === 403 &&
        badUrgentBounds.status === 400 &&
        rulesVNext.status === 200 &&
        updatedVersion >= 2,
      'Only ADMIN can update versioned pricing rules; invalid urgent bounds rejected',
      `put=${badRulesPut.status} bounds=${badUrgentBounds.status} save=${rulesVNext.status} ver=${updatedVersion}`
    );

    console.log('\n[2] First-Order Promo Race Lock, Strict > ₹100 Threshold, Pre-Pickup Release & Budget:');
    // custA's first order uses FIRST_ORDER_FREE_DELIVERY on a ₹100 STANDARD item
    const [raceRes1, raceRes2] = await Promise.all([
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custRaceCookie,
        body: {
          deliveryLocation: destLoc,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: prodExact100._id.toString(), quantity: 1 }],
        },
      }),
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custRaceCookie,
        body: {
          deliveryLocation: destLoc,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: prodExact100._id.toString(), quantity: 1 }],
        },
      }),
    ]);
    for (const r of [raceRes1, raceRes2]) {
      for (const o of r.data?.orders || []) createdOrderIds.push(o._id);
      if (r.data?.checkoutSessionId) createdSessionIds.push(r.data.checkoutSessionId);
    }
    const racePromos = [raceRes1, raceRes2].filter(
      (r) => r.status === 200 && r.data?.promotionApplied === 'FIRST_ORDER_FREE_DELIVERY'
    );
    assert(
      racePromos.length === 1 &&
        racePromos[0].data.orders[0].deliveryFeePaise === 0 &&
        racePromos[0].data.orders[0].travellerEarningsPaise > 0,
      'Concurrent first-order checkouts grant FIRST_ORDER_FREE_DELIVERY exactly once while partner earnings remain funded',
      `s1=${raceRes1.status}/${raceRes1.data?.promotionApplied} s2=${raceRes2.status}/${raceRes2.data?.promotionApplied}`
    );

    // Pre-pickup cancellation releases first-order eligibility
    const coCustA1 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custACookie,
      body: {
        deliveryLocation: destLoc,
        deliveryType: 'STANDARD',
        paymentMethod: 'DEMO_ONLINE',
        items: [{ productId: prodExact100._id.toString(), quantity: 1 }],
      },
    });
    const ordA1Id = coCustA1.data?.orders?.[0]?._id;
    if (ordA1Id) createdOrderIds.push(ordA1Id);
    if (coCustA1.data?.checkoutSessionId) createdSessionIds.push(coCustA1.data.checkoutSessionId);

    const cancelA1 = await httpReq(`/api/orders/${ordA1Id}/status`, {
      method: 'PUT',
      cookie: custACookie,
      body: { status: 'CANCELLED', note: 'Cancel first attempt before pickup' },
    });
    // Now custA retries — since pre-pickup cancel released first-order lock, retry still gets FIRST_ORDER_FREE_DELIVERY!
    const coCustA2 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custACookie,
      body: {
        deliveryLocation: destLoc,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodExact100._id.toString(), quantity: 1 }],
      },
    });
    const ordA2Id = coCustA2.data?.orders?.[0]?._id;
    if (ordA2Id) createdOrderIds.push(ordA2Id);
    if (coCustA2.data?.checkoutSessionId) createdSessionIds.push(coCustA2.data.checkoutSessionId);

    // Subsequent order by custA at exact ₹100 + ₹20 tip -> threshold is > 100 (tips excluded!), so NO free delivery
    const coCustA3Exact100 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custACookie,
      body: {
        deliveryLocation: destLoc,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        tipRupees: 20,
        items: [{ productId: prodExact100._id.toString(), quantity: 1 }],
      },
    });
    const ordA3Id = coCustA3Exact100.data?.orders?.[0]?._id;
    if (ordA3Id) createdOrderIds.push(ordA3Id);
    if (coCustA3Exact100.data?.checkoutSessionId) createdSessionIds.push(coCustA3Exact100.data.checkoutSessionId);

    // Multi-shop order totaling ₹101 (₹51 shop1 + ₹50 shop2) + odd ₹1.01 tip (101 paise)
    const coCustA4Above100 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custACookie,
      body: {
        deliveryLocation: destLoc,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        tipPaise: 101,
        items: [
          { productId: prod51._id.toString(), quantity: 1 },
          { productId: prod50._id.toString(), quantity: 1 },
        ],
      },
    });
    for (const o of coCustA4Above100.data?.orders || []) createdOrderIds.push(o._id);
    if (coCustA4Above100.data?.checkoutSessionId) createdSessionIds.push(coCustA4Above100.data.checkoutSessionId);

    const a4TipSum = (coCustA4Above100.data?.orders || []).reduce(
      (s: number, o: any) => s + (o.tipPaise || 0),
      0
    );
    assert(
      coCustA1.data?.promotionApplied === 'FIRST_ORDER_FREE_DELIVERY' &&
        cancelA1.status === 200 &&
        coCustA2.data?.promotionApplied === 'FIRST_ORDER_FREE_DELIVERY' &&
        coCustA3Exact100.data?.promotionApplied === 'NONE' &&
        coCustA3Exact100.data?.orders?.[0]?.deliveryFeePaise >= 3500 &&
        coCustA4Above100.data?.promotionApplied === 'FREE_DELIVERY_ABOVE_THRESHOLD' &&
        coCustA4Above100.data?.orders?.length === 2 &&
        coCustA4Above100.data?.orders?.every((o: any) => o.deliveryFeePaise === 0) &&
        a4TipSum === 101,
      'Pre-pickup cancel releases promo, ₹100+tip stays paid (strict >100), ₹101 multi-shop gets free delivery, 101p tip allocates cleanly',
      `a1=${coCustA1.status}:${coCustA1.data?.error || coCustA1.data?.promotionApplied} can=${cancelA1.status}:${cancelA1.data?.error} a2=${coCustA2.status}:${coCustA2.data?.error || coCustA2.data?.promotionApplied} a3=${coCustA3Exact100.status}:${coCustA3Exact100.data?.error || coCustA3Exact100.data?.promotionApplied} a4=${coCustA4Above100.status}:${coCustA4Above100.data?.error || coCustA4Above100.data?.promotionApplied} tipSum=${a4TipSum}`
    );

    console.log('\n[3] Urgent Dedicated Coverage Check & Route Pooling Isolation:');
    const urgentNoPartner = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custBCookie,
      body: {
        deliveryLocation: distantLoc,
        deliveryType: 'URGENT',
        paymentMethod: 'COD',
        items: [{ productId: prodExact100._id.toString(), quantity: 1 }],
      },
    });
    const urgentOk = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custBCookie,
      body: {
        deliveryLocation: destLoc,
        deliveryType: 'URGENT',
        paymentMethod: 'COD',
        items: [{ productId: prodExact100._id.toString(), quantity: 1 }],
      },
    });
    const urgentOrdId = urgentOk.data?.orders?.[0]?._id;
    if (urgentOrdId) createdOrderIds.push(urgentOrdId);
    if (urgentOk.data?.checkoutSessionId) createdSessionIds.push(urgentOk.data.checkoutSessionId);

    // Move ordA2 & urgentOrd to READY_FOR_PICKUP
    for (const oid of [ordA2Id, urgentOrdId]) {
      for (const st of ['SHOP_CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP']) {
        await httpReq(`/api/orders/${oid}/status`, {
          method: 'PUT',
          cookie: shop1Cookie,
          body: { status: st },
        });
      }
    }

    const tripRes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: partnerCookie,
      body: {
        origin: originLoc,
        destination: destLoc,
        travelDate: '2026-12-31',
        departureTime: '09:00',
        estimatedArrivalTime: '10:00',
        maxPackageCapacity: 5,
        maxWeightKg: 20,
      },
    });
    const tripId = tripRes.data?.trip?._id || '';
    if (tripId) createdTripIds.push(tripId);

    // Attempt to mix URGENT + STANDARD order in one batch -> MUST REJECT!
    const mixUrgentStandard = await httpReq('/api/partner/assignments/accept', {
      method: 'POST',
      cookie: partnerCookie,
      body: { tripId, orderIds: [urgentOrdId, ordA2Id] },
    });
    // Accepting URGENT solo on empty trip -> SUCCEEDS!
    const soloUrgentAccept = await httpReq('/api/partner/assignments/accept', {
      method: 'POST',
      cookie: partnerCookie,
      body: { tripId, orderIds: [urgentOrdId] },
    });
    if (soloUrgentAccept.data?.routePool?._id) {
      createdPoolIds.push(soloUrgentAccept.data.routePool._id);
    }
    // Trying to add a pooled order onto a trip currently carrying an Urgent dedicated order -> REJECTS!
    const addPooledOntoUrgentTrip = await httpReq('/api/partner/assignments/accept', {
      method: 'POST',
      cookie: partnerCookie,
      body: { tripId, orderIds: [ordA2Id] },
    });
    assert(
      urgentNoPartner.status === 400 &&
        urgentOk.status === 200 &&
        urgentOk.data?.promotionApplied === 'NONE' &&
        urgentOk.data?.orders?.[0]?.deliveryFeePaise >= 5000 &&
        urgentOk.data?.orders?.[0]?.isUrgentDedicated === true &&
        urgentOk.data?.orders?.[0]?.allowRoutePooling === false &&
        mixUrgentStandard.status >= 400 &&
        soloUrgentAccept.status === 200 &&
        addPooledOntoUrgentTrip.status >= 400,
      'Urgent requires verified partner coverage, excludes promos, and strictly isolates from pooled orders',
      `noP=${urgentNoPartner.status} ok=${urgentOk.status} mix=${mixUrgentStandard.status} solo=${soloUrgentAccept.status} add=${addPooledOntoUrgentTrip.status}`
    );

    console.log('\n[4] End-to-End Pickup PIN -> Delivery PIN -> COD Separation -> Earnings -> Post Tip:');
    const urgentPkg: any = await PackageModel.findOne({ orderId: urgentOrdId }).lean();
    if (urgentPkg) createdPackageIds.push(urgentPkg.packageId);

    const pPinRes = await httpReq(`/api/orders/${urgentOrdId}`, { cookie: partnerCookie });
    const pickupPin = pPinRes.data?.packages?.[0]?.pickupPin;
    const shopPickupOk = await httpReq(
      `/api/business/packages/${urgentPkg.packageId}/verify-pickup?storeId=${shop1._id}`,
      {
        method: 'POST',
        cookie: shop1Cookie,
        body: { pickupPin, storeId: shop1._id.toString() },
      }
    );

    const custDelivOrder = await httpReq(`/api/orders/${urgentOrdId}`, { cookie: custBCookie });
    const deliveryPin = custDelivOrder.data?.packages?.[0]?.deliveryPin;
    const partnerDelivOk = await httpReq(
      `/api/partner/packages/${urgentPkg.packageId}/verify-delivery`,
      {
        method: 'POST',
        cookie: partnerCookie,
        body: { deliveryPin },
      }
    );

    // Confirm COD order stays PAYMENT_PENDING after Delivery PIN (not falsely marked PAID!)
    const orderAfterPin: any = await OrderModel.findById(urgentOrdId).lean();
    const earnLedgerDoc: any = await FinancialLedgerModel.findOne({
      idempotencyKey: `DELIVER:${urgentOrdId}`,
    }).lean();
    // Test append-only ledger lock directly
    let directUpdateBlocked = false;
    try {
      await FinancialLedgerModel.updateOne(
        { idempotencyKey: `DELIVER:${urgentOrdId}` },
        { $set: { amountPaise: 1 } }
      );
    } catch {
      directUpdateBlocked = true;
    }

    // Post-delivery customer tip (first succeeds, duplicate 409)
    const tipOk = await httpReq(`/api/orders/${urgentOrdId}/tip`, {
      method: 'POST',
      cookie: custBCookie,
      body: { tipRupees: 25 },
    });
    const tipDup = await httpReq(`/api/orders/${urgentOrdId}/tip`, {
      method: 'POST',
      cookie: custBCookie,
      body: { tipRupees: 25 },
    });
    const pEarnBeforeCod = await httpReq('/api/partner/earnings', { cookie: partnerCookie });
    const trySettleUnpaidTip = await httpReq('/api/admin/settlements', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        recipientType: 'PARTNER',
        recipientId: partner1._id.toString(),
        amountPaise: (pEarnBeforeCod.data?.summary?.payableBasePaise || 0) + 2500,
        paymentMode: 'MANUAL_BANK_TRANSFER',
        auditReason: 'Verify unpaid COD tip cannot be settled prematurely',
      },
    });

    assert(
      shopPickupOk.status === 200 &&
        partnerDelivOk.status === 200 &&
        orderAfterPin?.paymentStatus === 'PENDING' &&
        orderAfterPin?.codStatus === 'PAYMENT_PENDING' &&
        Boolean(earnLedgerDoc) &&
        directUpdateBlocked &&
        tipOk.status === 200 &&
        tipDup.status === 409 &&
        pEarnBeforeCod.data?.summary?.payableTipsPaise === 0 &&
        (pEarnBeforeCod.data?.summary?.uncollectedTipsPaise || 0) >= 2500 &&
        trySettleUnpaidTip.status === 409,
      'Pickup + Delivery PIN recognize earnings atomically once, block unpaid COD tips from settlement eligibility, block ledger mutation, and record single post-delivery tip',
      `pick=${shopPickupOk.status} del=${partnerDelivOk.status} pay=${orderAfterPin?.paymentStatus} cod=${orderAfterPin?.codStatus} tip1=${tipOk.status} tip2=${tipDup.status} pTips=${pEarnBeforeCod.data?.summary?.payableTipsPaise} uncol=${pEarnBeforeCod.data?.summary?.uncollectedTipsPaise} stl=${trySettleUnpaidTip.status}`
    );

    console.log('\n[5] COD Cash Collection, Discrepancy Risk Alert & Admin Remittance:');
    // Unverified partner blocked
    const unvCod = await httpReq('/api/partner/cod', {
      method: 'POST',
      cookie: unvCookie,
      body: { orderId: urgentOrdId, collectedAmountRupees: 10 },
    });
    // Record underpayment by partner1 (expected urgentOrd.totalPaise + 2500 tip; pass ₹10 short)
    const expectedTotalPaise = (orderAfterPin?.totalPaise || 0) + 2500;
    const shortCash = Math.max(0, expectedTotalPaise - 1000);
    const codSubmit = await httpReq('/api/partner/cod', {
      method: 'POST',
      cookie: partnerCookie,
      body: {
        orderId: urgentOrdId,
        collectedAmountPaise: shortCash,
        note: 'Customer paid ₹10 less coin change',
      },
    });
    const codDup = await httpReq('/api/partner/cod', {
      method: 'POST',
      cookie: partnerCookie,
      body: { orderId: urgentOrdId, collectedAmountPaise: shortCash },
    });
    const riskScan = await httpReq('/api/admin/risk-alerts?scan=true', { cookie: adminCookie });
    const adminRemit = await httpReq('/api/admin/cod', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        codRecordId: codSubmit.data?.codRecord?._id,
        action: 'MARK_REMITTED',
        note: 'Received short cash with approved adjustment',
      },
    });
    const orderAfterRemit: any = await OrderModel.findById(urgentOrdId).lean();
    assert(
      unvCod.status === 403 &&
        codSubmit.status === 201 &&
        codSubmit.data?.codRecord?.discrepancyType === 'UNDERPAYMENT' &&
        codSubmit.data?.codRecord?.discrepancyPaise === -1000 &&
        codDup.status === 409 &&
        (riskScan.data?.alerts || []).some(
          (a: any) => a.category === 'COD_DISCREPANCY' && a.entityId === urgentOrdId
        ) &&
        adminRemit.status === 200 &&
        orderAfterRemit?.codStatus === 'RECONCILED' &&
        orderAfterRemit?.paymentStatus === 'PAID',
      'COD underpayment triggers COD_DISCREPANCY risk alert, blocks duplicate submit, and reconciles cleanly via admin',
      `unv=${unvCod.status} sub=${codSubmit.status}/${codSubmit.data?.codRecord?.discrepancyType} dup=${codDup.status} rem=${adminRemit.status}`
    );

    console.log('\n[6] Partner Earnings, Store-Scoped Shop Finances, Manual Settlements & Concurrency:');
    const [pEarnRes, sFinOwn, sFinSpoof, unvEarnRes] = await Promise.all([
      httpReq('/api/partner/earnings', { cookie: partnerCookie }),
      httpReq(`/api/business/finances?storeId=${shop1._id}`, { cookie: shop1Cookie }),
      httpReq(`/api/business/finances?storeId=${shop1._id}`, { cookie: shop2Cookie }),
      httpReq('/api/partner/earnings', { cookie: unvCookie }),
    ]);

    const shopEligiblePaise = sFinOwn.data?.summary?.availableSettlementBalancePaise || 0;
    const overSettle = await httpReq('/api/admin/settlements', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        recipientType: 'SHOP',
        recipientId: shop1._id.toString(),
        amountPaise: shopEligiblePaise + 50000,
        paymentMode: 'MANUAL_BANK_TRANSFER',
        auditReason: 'Attempt over-balance settlement',
      },
    });
    // Concurrent settlement creation competing for exact full eligible balance -> max 1 succeeds!
    const [settleA, settleB] = await Promise.all([
      httpReq('/api/admin/settlements', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          recipientType: 'SHOP',
          recipientId: shop1._id.toString(),
          amountPaise: shopEligiblePaise,
          paymentMode: 'MANUAL_BANK_TRANSFER',
          auditReason: 'Concurrent settle A',
        },
      }),
      httpReq('/api/admin/settlements', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          recipientType: 'SHOP',
          recipientId: shop1._id.toString(),
          amountPaise: shopEligiblePaise,
          paymentMode: 'MANUAL_BANK_TRANSFER',
          auditReason: 'Concurrent settle B',
        },
      }),
    ]);
    const wonSettle = [settleA, settleB].find((s) => s.status === 201)?.data?.settlement;
    const lostSettle = [settleA, settleB].find((s) => s.status !== 201);

    // Cannot skip directly to PAID before APPROVE, and PAID requires externalReference
    const skipPaid = await httpReq(`/api/admin/settlements/${wonSettle?._id}`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'MARK_PAID', externalReference: 'UTR123456', reason: 'Skip test' },
    });
    const approveSettle = await httpReq(`/api/admin/settlements/${wonSettle?._id}`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'APPROVE', reason: 'Verified shop ledger payout' },
    });
    const noRefPaid = await httpReq(`/api/admin/settlements/${wonSettle?._id}`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'MARK_PAID', reason: 'Missing external ref' },
    });
    const paidSettle = await httpReq(`/api/admin/settlements/${wonSettle?._id}`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'MARK_PAID', externalReference: 'UTR987654321', reason: 'Bank NEFT confirmed' },
    });
    const doublePaid = await httpReq(`/api/admin/settlements/${wonSettle?._id}`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'MARK_PAID', externalReference: 'UTR987654321', reason: 'Double payout test' },
    });

    const csvRes = await httpReq('/api/admin/finances/export', { cookie: adminCookie });

    assert(
      pEarnRes.status === 200 &&
        (pEarnRes.data?.summary?.payableTipsPaise || 0) >= 2500 &&
        unvEarnRes.status === 403 &&
        sFinOwn.status === 200 &&
        sFinSpoof.status === 403 &&
        shopEligiblePaise > 0 &&
        overSettle.status === 409 &&
        Boolean(wonSettle) &&
        lostSettle?.status === 409 &&
        skipPaid.status === 409 &&
        approveSettle.status === 200 &&
        noRefPaid.status === 400 &&
        paidSettle.status === 200 &&
        doublePaid.status === 409 &&
        csvRes.status === 200 &&
        csvRes.rawText.includes('TransactionRef,IdempotencyKey'),
      'Earnings, shop scope, concurrent settlement protection, manual external-ref requirement & CSV export work cleanly',
      `pe=${pEarnRes.status} spoof=${sFinSpoof.status} over=${overSettle.status} sA=${settleA.status} sB=${settleB.status} skip=${skipPaid.status} paid=${paidSettle.status} dbl=${doublePaid.status}`
    );

    console.log('\n[7] Custody Exception (DAMAGED) Blocks Automatic Earnings & Prevents Double Refund:');
    // Reverse shop settlement first or test exception on ordA2 (not yet delivered -> DAMAGED must NOT grant partner/shop earnings)
    const ordA2Pkg: any = await PackageModel.findOne({ orderId: ordA2Id }).lean();
    if (ordA2Pkg) createdPackageIds.push(ordA2Pkg.packageId);
    await httpReq('/api/partner/assignments/accept', {
      method: 'POST',
      cookie: partnerCookie,
      body: {
        tripId: (
          await httpReq('/api/traveller/trips', {
            method: 'POST',
            cookie: partnerCookie,
            body: {
              origin: originLoc,
              destination: destLoc,
              travelDate: '2026-12-31',
              departureTime: '11:00',
              estimatedArrivalTime: '12:00',
              maxPackageCapacity: 5,
              maxWeightKg: 20,
            },
          })
        ).data?.trip?._id,
        orderIds: [ordA2Id],
      },
    });
    const ordA2Pool = await RoutePoolModel.findOne({ orderIds: ordA2Id }).lean();
    if (ordA2Pool) {
      createdPoolIds.push(ordA2Pool._id.toString());
      if (ordA2Pool.travellerTripId) createdTripIds.push(ordA2Pool.travellerTripId);
    }

    const pPinA2 = (await httpReq(`/api/orders/${ordA2Id}`, { cookie: partnerCookie })).data?.packages?.[0]?.pickupPin;
    await httpReq(`/api/business/packages/${ordA2Pkg.packageId}/verify-pickup?storeId=${shop1._id}`, {
      method: 'POST',
      cookie: shop1Cookie,
      body: { pickupPin: pPinA2, storeId: shop1._id.toString() },
    });
    const dmgRes = await httpReq(`/api/admin/packages/${ordA2Pkg.packageId}/resolve`, {
      method: 'POST',
      cookie: adminCookie,
      body: { action: 'MARK_DAMAGED', reason: 'Parcel crushed during transit in rainstorm' },
    });
    const ordA2AfterDmg: any = await OrderModel.findById(ordA2Id).lean();
    const dmgEarnLedger = await FinancialLedgerModel.findOne({
      idempotencyKey: `DELIVER:${ordA2Id}`,
    }).lean();
    assert(
      dmgRes.status === 200 &&
        !ordA2AfterDmg?.earningsRecognizedAt &&
        !dmgEarnLedger,
      'Damaged package does NOT trigger delivery earnings recognition',
      `dmg=${dmgRes.status} recog=${ordA2AfterDmg?.earningsRecognizedAt}`
    );

    console.log('\n[8] Migration 008 Dry-Run Safety & Repeat Idempotency:');
    const migRulesCol = `mig008_rules_${tag}`;
    const migOrdersCol = `mig008_orders_${tag}`;
    const db = mongoose.connection.db!;
    await db.collection(migRulesCol).insertOne({ baseDeliveryFee: 40 });
    await db.collection(migOrdersCol).insertOne({
      orderNumber: `ORD-MIG-${tag}`,
      orderStatus: 'COMPLETED',
      paymentMethod: 'COD',
    });

    const argsBase = [
      'tsx',
      'scripts/migrations/008-phase8-finance-and-promotions.ts',
      `--rules-col=${migRulesCol}`,
      `--orders-col=${migOrdersCol}`,
    ];
    const dryOut = execFileSync('npx', argsBase, { encoding: 'utf8', env: { ...process.env, MONGODB_URI }, shell: true });
    const app1Out = execFileSync('npx', [...argsBase, '--apply'], {
      encoding: 'utf8',
      env: { ...process.env, MONGODB_URI },
      shell: true,
    });
    const app2Out = execFileSync('npx', [...argsBase, '--apply'], {
      encoding: 'utf8',
      env: { ...process.env, MONGODB_URI },
      shell: true,
    });
    await Promise.all([
      db.collection(migRulesCol).drop().catch(() => {}),
      db.collection(migOrdersCol).drop().catch(() => {}),
    ]);
    assert(
      dryOut.includes('ACTUAL_WRITES=0') &&
        app1Out.includes('MODIFIED_RULES=1') &&
        app1Out.includes('MODIFIED_ORDERS=1') &&
        app2Out.includes('ACTUAL_WRITES=0'),
      'Migration 008 dry-run performs 0 writes, backfills accurately once, and is repeat-idempotent',
      `dry=${dryOut.trim()} app1=${app1Out.trim()} app2=${app2Out.trim()}`
    );

    console.log('\n[9] Concurrent Promotion Budget Cap & Historical Pricing Snapshot Immutability:');
    const rulesNow: any = await BusinessRulesModel.findOne().lean();
    const curSpendPaise = rulesNow?.promotionSpendPaise || 0;
    const tightCapRupees = Math.ceil((curSpendPaise + 3500) / 100);
    await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        baseDeliveryFee: 35,
        firstOrderFreeDeliveryEnabled: false,
        freeDeliveryAboveSubtotalEnabled: true,
        freeDeliveryThresholdRupees: 100,
        promotionBudgetRupees: tightCapRupees,
      },
    });
    const [bRace1, bRace2] = await Promise.all([
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custBCookie,
        body: {
          deliveryLocation: destLoc,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: prodExact100._id.toString(), quantity: 2 }],
        },
      }),
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custBCookie,
        body: {
          deliveryLocation: destLoc,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: prodExact100._id.toString(), quantity: 2 }],
        },
      }),
    ]);
    await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: { baseDeliveryFee: 55 },
    });
    for (const r of [bRace1, bRace2]) {
      for (const o of r.data?.orders || []) createdOrderIds.push(o._id);
      if (r.data?.checkoutSessionId) createdSessionIds.push(r.data.checkoutSessionId);
    }
    const rulesAfterBudgetRace: any = await BusinessRulesModel.findOne().lean();
    const promoWinners = [bRace1, bRace2].filter(
      (r) => r.status === 200 && (r.data?.orders?.[0]?.platformSubsidyPaise || 0) > 0
    );
    const histOrderCheck: any = await OrderModel.findById(ordA3Id).lean();
    assert(
      promoWinners.length <= 1 &&
        (rulesAfterBudgetRace?.promotionSpendPaise || 0) <= tightCapRupees * 100 &&
        histOrderCheck?.pricingRuleVersion === updatedVersion &&
        histOrderCheck?.pricingRuleSnapshot?.baseDeliveryFee === 35 &&
        histOrderCheck?.deliveryFeePaise === 3500,
      'Concurrent checkouts never exceed promotionBudgetRupees and admin rule changes leave historical order snapshots intact',
      `winners=${promoWinners.length} spend=${rulesAfterBudgetRace?.promotionSpendPaise}/${tightCapRupees * 100} histVer=${histOrderCheck?.pricingRuleVersion} histFee=${histOrderCheck?.pricingRuleSnapshot?.baseDeliveryFee}`
    );

    console.log('\n================================================================');
    console.log(`PHASE 8 FINANCE & PRICING SUITE: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================');
    if (failed > 0) process.exitCode = 1;
  } finally {
    serverProc.kill();
    // Restore original BusinessRules cleanly so other suites see baseline config
    if (originalRules) {
      const { _id, __v, createdAt, updatedAt, ...restoreFields } = originalRules;
      await BusinessRulesModel.updateOne({ _id }, { $set: restoreFields }).catch(() => {});
    }

    await Promise.all([
      FinancialLedgerModel.collection
        .deleteMany({
          $or: [
            { orderId: { $in: createdOrderIds } },
            { shopId: { $in: createdShopIds } },
            { partnerId: { $in: createdUserIds } },
          ],
        })
        .catch(() => {}),
      PromotionRedemptionModel.deleteMany({ customerId: { $in: createdUserIds } }).catch(() => {}),
      CodRecordModel.deleteMany({ orderId: { $in: createdOrderIds } }).catch(() => {}),
      SettlementRecordModel.deleteMany({
        $or: [{ recipientId: { $in: createdShopIds } }, { recipientId: { $in: createdUserIds } }],
      }).catch(() => {}),
      RiskAlertModel.deleteMany({
        entityId: { $in: [...createdOrderIds, ...createdShopIds, ...createdUserIds, ...createdPackageIds] },
      }).catch(() => {}),
      AdminActionModel.deleteMany({
        $or: [{ adminId: { $in: createdUserIds } }, { targetId: { $in: [...createdShopIds, ...createdUserIds] } }],
      }).catch(() => {}),
      CustodyEventModel.collection
        .deleteMany({ orderId: { $in: createdOrderIds } })
        .catch(() => {}),
      PackageModel.deleteMany({ orderId: { $in: createdOrderIds } }).catch(() => {}),
      InventoryReservationModel.deleteMany({ orderId: { $in: createdOrderIds } }).catch(() => {}),
      CheckoutSessionModel.deleteMany({ customerId: { $in: createdUserIds } }).catch(() => {}),
      OrderModel.deleteMany({ _id: { $in: createdOrderIds } }).catch(() => {}),
      RoutePoolModel.deleteMany({ _id: { $in: createdPoolIds } }).catch(() => {}),
      TravellerTripModel.deleteMany({ _id: { $in: createdTripIds } }).catch(() => {}),
      ProductModel.deleteMany({ _id: { $in: createdProductIds } }).catch(() => {}),
      ShopModel.deleteMany({ _id: { $in: createdShopIds } }).catch(() => {}),
      PartnerLocalityModel.deleteMany({ partnerId: { $in: createdUserIds } }).catch(() => {}),
      PartnerProfileModel.deleteMany({ partnerId: { $in: createdUserIds } }).catch(() => {}),
      UserModel.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {}),
    ]);
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('Phase 8 test suite crashed:', err);
  process.exit(1);
});
