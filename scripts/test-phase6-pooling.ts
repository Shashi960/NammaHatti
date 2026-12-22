/**
 * WayBasket Phase 6 — Destination-Wise Delivery Pooling, Corridor Route Matching,
 * Navigation Deep Links, and Consent-Based Partner Live Location Tracking Test Suite.
 *
 * Covers all 32 mandatory scenarios plus Sections 23 & 24.
 */
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { generateSecureOtp, hashOtp, encryptOtp } from '../lib/crypto';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { createLocation } from '../types/location';

const PORT = 3091;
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
  throw new Error('Phase 6 test server did not start in time');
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
  return { status: res.status, data, setCookie: res.headers.get('set-cookie') };
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 6 DESTINATION POOLING & CORRIDOR MATCHING SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);

  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    ALLOW_HTTP_LOCAL: 'true',
    ALLOW_MOCK_INTEGRATIONS: 'false',
    JWT_SECRET:
      process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
        ? process.env.JWT_SECRET
        : 'waybasket-phase6-pooling-test-secret-minimum-64-characters-long-2026',
    PIN_SECRET:
      process.env.PIN_SECRET && process.env.PIN_SECRET.length >= 32
        ? process.env.PIN_SECRET
        : 'waybasket-phase6-pooling-pin-secret-minimum-64-chars-xyz987654321',
  };

  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)],
    { env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  serverProc.stderr?.on('data', (chunk) => {
    const s = chunk.toString();
    if (s.trim()) console.error('[next-stderr]', s.trim());
  });

  const tag = Date.now().toString();
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdTripIds: string[] = [];
  const createdPoolIds: string[] = [];

  try {
    await waitForServerReady();
    const pwdHash = await hashPassword('Password123!');

    // Create users: Customer, Shop Owner A, Shop Owner B, Partner Approved A, Partner Approved B, Partner Pending, Partner Rejected
    const [cust, ownerA, ownerB, partnerA, partnerB, partnerPending, partnerRejected] =
      await Promise.all([
        UserModel.create({
          name: `P6 Cust ${tag}`,
          email: `p6cust_${tag}@waybasket.test`,
          passwordHash: pwdHash,
          phone: '+91 9800001001',
          role: 'CUSTOMER',
          activeRole: 'CUSTOMER',
          roles: ['CUSTOMER'],
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P6 OwnerA ${tag}`,
          email: `p6ownera_${tag}@waybasket.test`,
          passwordHash: pwdHash,
          phone: '+91 9800001002',
          role: 'SHOP',
          activeRole: 'SHOP',
          roles: ['SHOP'],
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P6 OwnerB ${tag}`,
          email: `p6ownerb_${tag}@waybasket.test`,
          passwordHash: pwdHash,
          phone: '+91 9800001003',
          role: 'SHOP',
          activeRole: 'SHOP',
          roles: ['SHOP'],
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P6 PartnerA ${tag}`,
          email: `p6parta_${tag}@waybasket.test`,
          passwordHash: pwdHash,
          phone: '+91 9800001004',
          role: 'TRAVELLER',
          activeRole: 'TRAVELLER',
          roles: ['TRAVELLER'],
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P6 PartnerB ${tag}`,
          email: `p6partb_${tag}@waybasket.test`,
          passwordHash: pwdHash,
          phone: '+91 9800001005',
          role: 'TRAVELLER',
          activeRole: 'TRAVELLER',
          roles: ['TRAVELLER'],
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P6 PartnerPend ${tag}`,
          email: `p6partp_${tag}@waybasket.test`,
          passwordHash: pwdHash,
          phone: '+91 9800001006',
          role: 'TRAVELLER',
          activeRole: 'TRAVELLER',
          roles: ['TRAVELLER'],
          status: 'ACTIVE',
        }),
        UserModel.create({
          name: `P6 PartnerRej ${tag}`,
          email: `p6partr_${tag}@waybasket.test`,
          passwordHash: pwdHash,
          phone: '+91 9800001007',
          role: 'TRAVELLER',
          activeRole: 'TRAVELLER',
          roles: ['TRAVELLER'],
          status: 'ACTIVE',
        }),
      ]);
    createdUserIds.push(
      cust._id.toString(),
      ownerA._id.toString(),
      ownerB._id.toString(),
      partnerA._id.toString(),
      partnerB._id.toString(),
      partnerPending._id.toString(),
      partnerRejected._id.toString()
    );

    // Logins
    const login = async (email: string) =>
      extractCookie(
        (await httpReq('/api/auth/login', { method: 'POST', body: { email, password: 'Password123!' } }))
          .setCookie
      );
    const [custCookie, ownerACookie, ownerBCookie, pACookie, pBCookie, pPendCookie, pRejCookie] =
      await Promise.all([
        login(cust.email),
        login(ownerA.email),
        login(ownerB.email),
        login(partnerA.email),
        login(partnerB.email),
        login(partnerPending.email),
        login(partnerRejected.email),
      ]);

    // Corridor Geometry (Fictional test corridor along longitude 75.50 -> 75.70 at latitude 14.20 ~ 21.5 km total):
    // Origin O: (14.20, 75.50) Town Alpha
    // Mid-Corridor pickup Shop1: (14.205, 75.58) — ~8.6 km from Origin, > 12 km from Destination/Locality, ONLY 0.55 km off corridor!
    // Mid-Corridor pickup Shop2: (14.210, 75.62) — ~13 km from Origin, ONLY 1.1 km off corridor!
    // Off-Corridor shop ShopFarDetour: (14.32, 75.58) — ~13.3 km lateral detour off corridor!
    // Backwards-Order case: Pickup at (14.20, 75.69) near Dest, Delivery at (14.20, 75.55) near Origin -> backwards against corridor!
    // Destination Locality Centroid C: (14.20, 75.70) Town Beta (Partner A & B approved locality radius = 5 km)
    // Drop1 (Dest Group G1): (14.205, 75.705) -> 0.78 km from C (within 5 km)
    // Drop2 (Dest Group G2, same city name "Town Beta", different verified zone ~3.8 km north inside 5km vs >5km!):
    //   Wait: (14.235, 75.705) is ~3.9 km from C (inside 5 km, distinct geo cell/postal from Drop1!)
    //   DropOutOfRadius: (14.270, 75.700) is ~7.8 km from C (exceeds 5 km radius and 7 km max!)
    const locOrigin = createLocation({
      formattedAddress: 'Central Stand, Town Alpha',
      latitude: 14.2,
      longitude: 75.5,
      city: 'Town Alpha',
      postalCode: '581001',
    });
    const locDestCenter = createLocation({
      formattedAddress: 'Market Square, Town Beta',
      latitude: 14.2,
      longitude: 75.7,
      city: 'Town Beta',
      postalCode: '581002',
    });

    const seedVerifiedPartner = async (userId: string, name: string, email: string, phone: string) => {
      await PartnerProfileModel.create({
        partnerId: userId,
        verificationStatus: 'VERIFIED',
        fullName: name,
        email,
        phone,
        profilePhotoUrl: '/api/uploads/p6-avatar.png',
        residentialAddress: 'Verified Residence, Town Beta',
        vehicleType: 'BICYCLE',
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
        consentVersion: 'v1.0-draft',
        consentAcceptedAt: new Date(),
        submissionAttempts: 1,
      });
      await PartnerLocalityModel.create({
        partnerId: userId,
        localityName: 'Town Beta Core',
        city: 'Town Beta',
        postalCode: '581002',
        centroid: {
          latitude: locDestCenter.latitude,
          longitude: locDestCenter.longitude,
          geoJSON: { type: 'Point', coordinates: [locDestCenter.longitude, locDestCenter.latitude] },
        },
        radiusKm: 5,
        verificationStatus: 'ADMIN_APPROVED',
      });
    };

    await Promise.all([
      seedVerifiedPartner(partnerA._id.toString(), partnerA.name, partnerA.email, partnerA.phone),
      seedVerifiedPartner(partnerB._id.toString(), partnerB.name, partnerB.email, partnerB.phone),
      PartnerProfileModel.create({
        partnerId: partnerPending._id.toString(),
        verificationStatus: 'PENDING_VERIFICATION',
        fullName: partnerPending.name,
        email: partnerPending.email,
        phone: partnerPending.phone,
        vehicleType: 'BICYCLE',
        submissionAttempts: 1,
      }),
      PartnerProfileModel.create({
        partnerId: partnerRejected._id.toString(),
        verificationStatus: 'REJECTED',
        decisionReason: 'Docs incomplete',
        fullName: partnerRejected.name,
        email: partnerRejected.email,
        phone: partnerRejected.phone,
        vehicleType: 'BICYCLE',
        submissionAttempts: 1,
      }),
    ]);

    const makeShop = async (
      ownerId: string,
      name: string,
      lat: number,
      lng: number,
      city: string,
      opts: { status?: string; opening?: string; closing?: string } = {}
    ) => {
      const s: any = await ShopModel.create({
        ownerId,
        businessName: name,
        contactName: name,
        phone: '+91 9800002222',
        email: `${name.replace(/\s+/g, '').toLowerCase()}@waybasket.test`,
        category: 'Grocery',
        address: `Main Road, ${city}`,
        openingTime: opts.opening || '07:00',
        closingTime: opts.closing || '22:00',
        verificationStatus: opts.status || 'VERIFIED',
        rating: null,
        reviewCount: 0,
        location: createLocation({
          formattedAddress: `Main Road, ${city}`,
          latitude: lat,
          longitude: lng,
          city,
          postalCode: '581001',
        }),
      });
      createdShopIds.push(s._id.toString());
      return s;
    };

    const [shopMid1, shopMid2, shopDetour, shopNearDest, shopSusp] = await Promise.all([
      makeShop(ownerA._id.toString(), `Corridor Shop 1 ${tag}`, 14.205, 75.58, 'Midway Hamlet'),
      makeShop(ownerB._id.toString(), `Corridor Shop 2 ${tag}`, 14.21, 75.62, 'Junction Market'),
      makeShop(ownerB._id.toString(), `Far Detour Shop ${tag}`, 14.32, 75.58, 'Highland'),
      makeShop(ownerA._id.toString(), `NearDest Backwards Shop ${tag}`, 14.2, 75.69, 'Town Beta'),
      makeShop(ownerB._id.toString(), `Suspended Shop ${tag}`, 14.205, 75.58, 'Midway Hamlet', {
        status: 'SUSPENDED',
      }),
    ]);

    const makeOrder = async (
      shop: any,
      suffix: string,
      destLat: number,
      destLng: number,
      destCity: string,
      destPostal: string,
      opts: {
        status?: string;
        qty?: number;
        weightKg?: number | null;
        deadline?: Date;
        travellerId?: string;
        street?: string;
      } = {}
    ) => {
      const orderObjId = new mongoose.Types.ObjectId();
      const otp = generateSecureOtp();
      const qty = opts.qty ?? 1;
      const itemWeight = opts.weightKg === null ? 0 : opts.weightKg ?? 1;
      const doc: any = await OrderModel.create({
        _id: orderObjId,
        orderNumber: `P6-${tag.slice(-4)}-${suffix}`,
        customerId: cust._id.toString(),
        customerName: cust.name,
        customerPhone: cust.phone,
        shopId: shop._id.toString(),
        shopName: shop.businessName,
        shopLocation: shop.location,
        items: [
          {
            productId: new mongoose.Types.ObjectId().toString(),
            name: `Item ${suffix}`,
            price: 100,
            unitPricePaise: 10000,
            quantity: qty,
            unit: 'pack',
            weightKg: itemWeight,
            subtotal: 100 * qty,
            subtotalPaise: 10000 * qty,
          },
        ],
        subtotal: 100 * qty,
        subtotalPaise: 10000 * qty,
        deliveryFee: 40,
        deliveryFeePaise: 4000,
        platformFee: 5,
        platformFeePaise: 500,
        shopCommissionPaise: 500,
        travellerEarnings: 32,
        travellerEarningsPaise: 3200,
        total: 100 * qty + 45,
        totalPaise: (100 * qty + 45) * 100,
        deliveryLocation: createLocation({
          formattedAddress: opts.street || `Secret House 99-${suffix}, ${destCity}`,
          latitude: destLat,
          longitude: destLng,
          city: destCity,
          postalCode: destPostal,
        }),
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        paymentStatus: 'PENDING',
        orderStatus: opts.status || 'READY_FOR_PICKUP',
        ...(opts.deadline ? { deliveryDeadlineAt: opts.deadline } : {}),
        ...(opts.travellerId ? { travellerId: opts.travellerId } : {}),
        deliveryOtpHash: hashOtp(orderObjId.toString(), otp),
        deliveryOtpEncrypted: encryptOtp(otp),
        deliveryOtpExpiresAt: new Date(Date.now() + 24 * 3600 * 1000),
      });
      createdOrderIds.push(doc._id.toString());
      return { doc, otp };
    };

    const futureDeadline = new Date(Date.now() + 36 * 3600 * 1000);
    const expiredDeadline = new Date(Date.now() - 2 * 3600 * 1000);

    const [
      { doc: ordG1S1a },
      { doc: ordG1S1b },
      { doc: ordG1S2 },
      { doc: ordG2Distinct },
      { doc: ordG2Extra },
      { doc: ordOutOfLocality },
      { doc: ordDetour },
      { doc: ordBackwards },
      { doc: ordExpired },
      { doc: ordUnready },
      { doc: ordHeavyWeight },
      { doc: ordManyPkgs },
      { doc: ordMissingWeight },
      { doc: ordSuspShop },
      { doc: ordCapRace1 },
      { doc: ordCapRace2 },
    ] = await Promise.all([
      // Compatible along corridor -> Dest Group 1 (Town Beta East, postal 581002)
      makeOrder(shopMid1, 'G1S1A', 14.202, 75.702, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 2,
        deadline: futureDeadline,
        street: 'HOUSE-SECRET-77A Market Lane',
      }),
      makeOrder(shopMid1, 'G1S1B', 14.202, 75.703, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 1.5,
        deadline: futureDeadline,
      }),
      makeOrder(shopMid2, 'G1S2', 14.203, 75.702, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 1.5,
        deadline: futureDeadline,
      }),
      // Distinct Destination Group 2 (same city name "Town Beta", 4 km north & postal 581009 — must NOT merge with G1!)
      makeOrder(shopMid2, 'G2DIST', 14.236, 75.702, 'Town Beta', '581009', {
        qty: 1,
        weightKg: 1,
        deadline: futureDeadline,
      }),
      makeOrder(shopMid1, 'G2EX', 14.236, 75.703, 'Town Beta', '581009', {
        qty: 1,
        weightKg: 1,
        deadline: futureDeadline,
      }),
      // Destination outside partner 5km approved locality (~7.8 km north)
      makeOrder(shopMid1, 'OUTLOC', 14.27, 75.7, 'Town FarNorth', '581099', { qty: 1, weightKg: 1 }),
      // Excessive corridor detour (~13.3 km perpendicular)
      makeOrder(shopDetour, 'DETOUR', 14.202, 75.702, 'Town Beta', '581002', { qty: 1, weightKg: 1 }),
      // Wrong travel direction: pickup at 75.69 -> delivery near 75.55 (backwards!)
      makeOrder(shopNearDest, 'BACKWD', 14.2, 75.55, 'Town Alpha', '581001', { qty: 1, weightKg: 1 }),
      // Expired delivery deadline
      makeOrder(shopMid1, 'EXPRD', 14.202, 75.702, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 1,
        deadline: expiredDeadline,
      }),
      // Unready order (PREPARING)
      makeOrder(shopMid1, 'UNRDY', 14.202, 75.702, 'Town Beta', '581002', {
        status: 'PREPARING',
        qty: 1,
        weightKg: 1,
      }),
      // Excess weight (18 kg > trip cap 6 kg)
      makeOrder(shopMid1, 'HEAVY', 14.202, 75.702, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 18,
      }),
      // Excess package count (6 items > trip maxPackageCapacity 4)
      makeOrder(shopMid1, 'PKGS', 14.202, 75.702, 'Town Beta', '581002', {
        qty: 6,
        weightKg: 0.5,
      }),
      // Missing/zero item weight
      makeOrder(shopMid1, 'NOWT', 14.202, 75.702, 'Town Beta', '581002', {
        qty: 1,
        weightKg: null,
      }),
      // Suspended shop
      makeOrder(shopSusp, 'SUSP', 14.202, 75.702, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 1,
      }),
      // Capacity race orders (2 separate orders competing concurrently for a 1-slot trip)
      makeOrder(shopMid1, 'CAPR1', 14.202, 75.702, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 1,
        deadline: futureDeadline,
      }),
      makeOrder(shopMid2, 'CAPR2', 14.202, 75.703, 'Town Beta', '581002', {
        qty: 1,
        weightKg: 1,
        deadline: futureDeadline,
      }),
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);

    // ------------------------------------------------------------------
    // [1] Eligibility, Trip Declaration & Cross-Partner Trip Access (Rules 1-4, 25)
    // ------------------------------------------------------------------
    console.log('\n[1] Partner Eligibility, Trip Declaration & Cross-Partner Guards:');
    const [tripARes, tripBRes, pendTripRes, rejTripRes] = await Promise.all([
      httpReq('/api/traveller/trips', {
        method: 'POST',
        cookie: pACookie,
        body: {
          origin: locOrigin,
          destination: locDestCenter,
          travelDate: todayStr,
          departureTime: '08:00',
          estimatedArrivalTime: '23:30',
          vehicleType: 'TWO_WHEELER',
          maxPackageCapacity: 4,
          maxWeightKg: 6,
          maxDetourKm: 4,
          notes: 'Along highway corridor',
        },
      }),
      httpReq('/api/traveller/trips', {
        method: 'POST',
        cookie: pBCookie,
        body: {
          origin: locOrigin,
          destination: locDestCenter,
          travelDate: todayStr,
          departureTime: '08:00',
          estimatedArrivalTime: '23:30',
          vehicleType: 'TWO_WHEELER',
          maxPackageCapacity: 4,
          maxWeightKg: 6,
          maxDetourKm: 4,
        },
      }),
      httpReq(`/api/partner/opportunities?tripId=pending`, { cookie: pPendCookie }),
      httpReq(`/api/partner/opportunities?tripId=rejected`, { cookie: pRejCookie }),
    ]);

    const tripAId = tripARes.data?.trip?._id;
    const tripBId = tripBRes.data?.trip?._id;
    if (tripAId) createdTripIds.push(tripAId);
    if (tripBId) createdTripIds.push(tripBId);

    // Reversed trip (Dest -> Origin) to verify wrong direction rejection (Rule 13)
    const revTripRes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: pACookie,
      body: {
        origin: locDestCenter,
        destination: locOrigin,
        travelDate: todayStr,
        departureTime: '08:00',
        estimatedArrivalTime: '23:30',
        maxPackageCapacity: 4,
        maxWeightKg: 6,
        maxDetourKm: 4,
      },
    });
    const revTripId = revTripRes.data?.trip?._id;
    if (revTripId) createdTripIds.push(revTripId);

    const crossTripOpp = tripAId
      ? await httpReq(`/api/partner/opportunities?tripId=${tripAId}`, { cookie: pBCookie })
      : { status: 0 };

    assert(
      tripARes.status === 200 &&
        Boolean(tripAId) &&
        pendTripRes.status === 403 &&
        rejTripRes.status === 403 &&
        crossTripOpp.status === 403,
      'Approved partners declare corridor trips while pending/rejected partners (403) and cross-partner trip lookups (403) are blocked',
      `tripA=${tripARes.status} pend=${pendTripRes.status} rej=${rejTripRes.status} cross=${crossTripOpp.status}`
    );

    // ------------------------------------------------------------------
    // [2] Corridor Matching, Locality Rules, Exclusions, Grouping & Privacy (Rules 5-16, 18-20, 26, 29)
    // ------------------------------------------------------------------
    console.log('\n[2] Destination/Shop Grouping, Corridor Exclusions, Navigation URLs & Pre-Assign Privacy:');
    const oppRes = tripAId
      ? await httpReq(`/api/partner/opportunities?tripId=${tripAId}`, { cookie: pACookie })
      : { status: 0, data: null };
    const revOppRes = revTripId
      ? await httpReq(`/api/partner/opportunities?tripId=${revTripId}`, { cookie: pACookie })
      : { status: 0, data: null };

    const groups: any[] = oppRes.data?.destinationGroups || [];
    const allGroupedOrders = groups.flatMap((g) => g.shopGroups.flatMap((sg: any) => sg.orders));
    const groupedOrderIds = new Set(allGroupedOrders.map((o: any) => o._id));
    const rawOppJson = JSON.stringify(oppRes.data || {});

    const g1 = groups.find((g) => g.shopGroups.some((s: any) => s.orders.some((o: any) => o._id === ordG1S1a._id.toString())));
    const g2 = groups.find((g) => g.shopGroups.some((s: any) => s.orders.some((o: any) => o._id === ordG2Distinct._id.toString())));
    const g1Shops = g1?.shopGroups || [];
    const shop1NavUrl = g1Shops[0]?.googleMapsNavigationUrl || '';

    const revEligibleIds = new Set(
      (revOppRes.data?.destinationGroups || []).flatMap((g: any) =>
        g.shopGroups.flatMap((sg: any) => sg.orders.map((o: any) => o._id))
      )
    );

    assert(
      oppRes.status === 200 &&
        groups.length >= 2 &&
        Boolean(g1) &&
        Boolean(g2) &&
        g1.destinationLocalityKey !== g2.destinationLocalityKey &&
        g1Shops.length === 2 &&
        groupedOrderIds.has(ordG1S1a._id.toString()) &&
        groupedOrderIds.has(ordG1S1b._id.toString()) &&
        groupedOrderIds.has(ordG1S2._id.toString()) &&
        !groupedOrderIds.has(ordOutOfLocality._id.toString()) &&
        !groupedOrderIds.has(ordDetour._id.toString()) &&
        !groupedOrderIds.has(ordBackwards._id.toString()) &&
        !groupedOrderIds.has(ordExpired._id.toString()) &&
        !groupedOrderIds.has(ordUnready._id.toString()) &&
        !groupedOrderIds.has(ordHeavyWeight._id.toString()) &&
        !groupedOrderIds.has(ordManyPkgs._id.toString()) &&
        !groupedOrderIds.has(ordMissingWeight._id.toString()) &&
        !groupedOrderIds.has(ordSuspShop._id.toString()) &&
        !revEligibleIds.has(ordG1S1a._id.toString()) &&
        !rawOppJson.includes('HOUSE-SECRET-77A') &&
        !rawOppJson.includes(cust.phone) &&
        shop1NavUrl.includes('google.com/maps') &&
        oppRes.data?.routeSummary?.isEstimate === true &&
        oppRes.data?.routeSummary?.durationMinutes === null &&
        typeof g1Shops[0]?.orders?.[0]?.lateralDeviationKm === 'number' &&
        g1Shops[0]?.orders?.[0]?.estimatedRoadDetourKm === null,
      'Groups distinct localities & multi-shop corridor stops, distinguishes lateral deviation from road detour (null when estimated route & durationMinutes=null), enforces exclusions/direction/missing-weight, exposes Google Maps shop nav, and masks street address/phone before assignment',
      `opp=${oppRes.status} grps=${groups.length} g1Shops=${g1Shops.length} diffKey=${g1?.destinationLocalityKey !== g2?.destinationLocalityKey} hasG1=${groupedOrderIds.has(ordG1S1a._id.toString())} leak=${rawOppJson.includes('HOUSE-SECRET-77A')} nav=${shop1NavUrl} latDev=${g1Shops[0]?.orders?.[0]?.lateralDeviationKm} roadDetour=${g1Shops[0]?.orders?.[0]?.estimatedRoadDetourKm} durMin=${oppRes.data?.routeSummary?.durationMinutes}`
    );

    // ------------------------------------------------------------------
    // [3] Capacity/Unready/Missing-Weight Rejection, Rollback & Concurrent Acceptance (Rules 7-9, 17-24)
    // ------------------------------------------------------------------
    console.log('\n[3] Flexible Selection, Capacity Guards, Rollback & Concurrency Acceptance:');
    const [badHeavy, badPkgs, badMissingWt, badUnready, badSusp, badRollbackMixed] = tripAId
      ? await Promise.all([
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pACookie,
            body: { tripId: tripAId, orderIds: [ordHeavyWeight._id.toString()] },
          }),
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pACookie,
            body: { tripId: tripAId, orderIds: [ordManyPkgs._id.toString()] },
          }),
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pACookie,
            body: { tripId: tripAId, orderIds: [ordMissingWeight._id.toString()] },
          }),
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pACookie,
            body: { tripId: tripAId, orderIds: [ordUnready._id.toString()] },
          }),
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pACookie,
            body: { tripId: tripAId, orderIds: [ordSuspShop._id.toString()] },
          }),
          // Mixed valid G1S1a + expired/unready -> all-or-nothing rollback (G1S1a stays unassigned!)
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: pACookie,
            body: { tripId: tripAId, orderIds: [ordG1S1a._id.toString(), ordExpired._id.toString()] },
          }),
        ])
      : Array(6).fill({ status: 0 });

    const g1AfterRollback: any = await OrderModel.findById(ordG1S1a._id).lean();

    // Concurrent race between Partner A (Trip A) & Partner B (Trip B) claiming [ordG1S1a, ordG1S2] (multi-shop!)
    const [raceA, raceB] =
      tripAId && tripBId
        ? await Promise.all([
            httpReq('/api/partner/assignments/accept', {
              method: 'POST',
              cookie: pACookie,
              body: { tripId: tripAId, orderIds: [ordG1S1a._id.toString(), ordG1S2._id.toString()] },
            }),
            httpReq('/api/partner/assignments/accept', {
              method: 'POST',
              cookie: pBCookie,
              body: { tripId: tripBId, orderIds: [ordG1S1a._id.toString(), ordG1S2._id.toString()] },
            }),
          ])
        : [{ status: 0, data: null }, { status: 0, data: null }];

    const raceWinner = raceA.status === 200 ? { res: raceA, cookie: pACookie, tripId: tripAId, partner: partnerA } : { res: raceB, cookie: pBCookie, tripId: tripBId, partner: partnerB };
    const raceLoser = raceA.status === 200 ? raceB : raceA;
    const winningPoolId = raceWinner.res.data?.routePool?._id;
    if (winningPoolId) createdPoolIds.push(winningPoolId);

    // Concurrent overbook test on winning partner's trip (4 max packages, 2 already used -> race two 3-kg / multi-pkg claims: only 1 fit or capacity cap enforced!)
    // Remaining on winner trip: 4 - 2 = 2 packages, 6 - 3.5 = 2.5 kg. ordG1S1b = 1 pkg / 1.5 kg, ordG2Distinct = 1 pkg / 1.0 kg -> total 2 pkg / 2.5 kg fits ONCE; adding a 2nd overlapping claim fails!
    const dupPoolAttempt = winningPoolId
      ? await httpReq('/api/partner/assignments/accept', {
          method: 'POST',
          cookie: raceWinner.cookie,
          body: { tripId: raceWinner.tripId, orderIds: [ordG1S1a._id.toString()] },
        })
      : { status: 0 };

    // Single-order selection works on remaining capacity
    const singleAcceptRes = await httpReq('/api/partner/assignments/accept', {
      method: 'POST',
      cookie: raceWinner.cookie,
      body: { tripId: raceWinner.tripId, orderIds: [ordG1S1b._id.toString()] },
    });
    if (singleAcceptRes.data?.routePool?._id) createdPoolIds.push(singleAcceptRes.data.routePool._id);

    // Full destination group selection (G2: all orders in G2 across 2 shops on a dedicated trip for Partner B)
    const loserCookie = raceA.status === 200 ? pBCookie : pACookie;
    const loserTripId = raceA.status === 200 ? tripBId : tripAId;
    const fullGroupAcceptRes = await httpReq('/api/partner/assignments/accept', {
      method: 'POST',
      cookie: loserCookie,
      body: {
        tripId: loserTripId,
        orderIds: [ordG2Distinct._id.toString(), ordG2Extra._id.toString()],
      },
    });
    if (fullGroupAcceptRes.data?.routePool?._id) createdPoolIds.push(fullGroupAcceptRes.data.routePool._id);

    // Concurrent trip capacity protection race: tight 1-slot trip + 2 parallel accepts for distinct orders
    const capTripRes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: loserCookie,
      body: {
        origin: locOrigin,
        destination: locDestCenter,
        travelDate: todayStr,
        departureTime: '08:00',
        estimatedArrivalTime: '23:30',
        vehicleType: 'TWO_WHEELER',
        maxPackageCapacity: 1,
        maxWeightKg: 2,
        maxDetourKm: 4,
      },
    });
    const capTripId = capTripRes.data?.trip?._id;
    if (capTripId) createdTripIds.push(capTripId);
    const [capRace1, capRace2] = capTripId
      ? await Promise.all([
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: loserCookie,
            body: { tripId: capTripId, orderIds: [ordCapRace1._id.toString()] },
          }),
          httpReq('/api/partner/assignments/accept', {
            method: 'POST',
            cookie: loserCookie,
            body: { tripId: capTripId, orderIds: [ordCapRace2._id.toString()] },
          }),
        ])
      : [{ status: 0, data: null }, { status: 0, data: null }];
    if (capRace1.data?.routePool?._id) createdPoolIds.push(capRace1.data.routePool._id);
    if (capRace2.data?.routePool?._id) createdPoolIds.push(capRace2.data.routePool._id);
    const capTripFinal: any = capTripId ? await TravellerTripModel.findById(capTripId).lean() : null;

    assert(
      badHeavy.status >= 400 &&
        badPkgs.status >= 400 &&
        badMissingWt.status >= 400 &&
        badUnready.status >= 400 &&
        badSusp.status >= 400 &&
        badRollbackMixed.status >= 400 &&
        !g1AfterRollback?.travellerId &&
        [raceA.status, raceB.status].sort().join('/') === '200/409' &&
        (dupPoolAttempt.status === 409 || dupPoolAttempt.status === 400) &&
        singleAcceptRes.status === 200 &&
        fullGroupAcceptRes.status === 200 &&
        ['200/400', '200/409'].includes([capRace1.status, capRace2.status].sort().join('/')) &&
        (capTripFinal?.currentPackageCount ?? 99) === 1,
      'Rejects overweight/overcount/missing-weight/unready/suspended orders, rolls back failed multi-order batch, allows 1 concurrent winner, blocks duplicate & concurrent trip-capacity overbooking, and accepts single + full destination group selections',
      `wt=${badHeavy.status} pk=${badPkgs.status} mwt=${badMissingWt.status} ur=${badUnready.status} susp=${badSusp.status} rb=${badRollbackMixed.status} rbTr=${Boolean(g1AfterRollback?.travellerId)} races=${raceA.status}/${raceB.status} capRaces=${capRace1.status}/${capRace2.status} capPkgs=${capTripFinal?.currentPackageCount} dup=${dupPoolAttempt.status} single=${singleAcceptRes.status} fullG=${fullGroupAcceptRes.status}`
    );

    // ------------------------------------------------------------------
    // [4] Live Partner Location Sharing, Navigation Post-Assign & Revocation (Sections 23 & 24)
    // ------------------------------------------------------------------
    console.log('\n[4] Navigation Links Post-Assign & Consent-Based Live Partner Location Tracking:');
    const [assignedPoolsRes, shareOk] = await Promise.all([
      httpReq(`/api/traveller/route-pools`, { cookie: raceWinner.cookie }),
      httpReq('/api/partner/location', {
        method: 'POST',
        cookie: raceWinner.cookie,
        body: {
          poolId: winningPoolId,
          latitude: 14.204,
          longitude: 75.579,
          accuracyMeters: 15,
          isSharingActive: true,
        },
      }),
    ]);
    const [ownerATrackBefore, ownerBUnrelatedTrack] = await Promise.all([
      httpReq(`/api/business/partner-tracking?storeId=${shopMid1._id}`, { cookie: ownerACookie }),
      httpReq(`/api/business/partner-tracking?storeId=${shopDetour._id}`, { cookie: ownerBCookie }),
    ]);

    const winningPoolDto = (assignedPoolsRes.data?.routePools || []).find((p: any) => p._id === winningPoolId);
    const assignedOrderDto = (winningPoolDto?.orders || []).find((o: any) => o._id === ordG1S1a._id.toString());
    const shop1TrackRow = (ownerATrackBefore.data?.partners || []).find(
      (p: any) => p.partnerId === raceWinner.partner._id.toString()
    );

    // Pick up ShopMid1 (marks order ordG1S1a PICKED_UP), then check shopMid1 tracking vanishes!
    // First test stale location warning if telemetry is > 90s old while ShopMid1 is unpicked
    await mongoose.connection.collection('partnerlivelocations').updateOne(
      { partnerId: raceWinner.partner._id.toString() },
      { $set: { lastUpdatedAt: new Date(Date.now() - 180 * 1000) } }
    ).catch(() => {});
    const staleTrackRes = await httpReq(`/api/business/partner-tracking?storeId=${shopMid1._id}`, {
      cookie: ownerACookie,
    });
    const staleRow = (staleTrackRes.data?.partners || []).find(
      (p: any) => p.partnerId === raceWinner.partner._id.toString()
    );

    const winnerOrd1View = await httpReq(`/api/orders/${ordG1S1a._id}`, {
      cookie: raceWinner.cookie,
    });
    const winnerPkg1 = winnerOrd1View.data?.packages?.[0];
    const pickupShop1Res =
      winnerPkg1?.packageId && winnerPkg1?.pickupPin
        ? await httpReq(
            `/api/business/packages/${winnerPkg1.packageId}/verify-pickup?storeId=${shopMid1._id}`,
            {
              method: 'POST',
              cookie: ownerACookie,
              body: { pickupPin: winnerPkg1.pickupPin },
            }
          )
        : { status: 0 };
    const ownerATrackAfterPickup = await httpReq(`/api/business/partner-tracking?storeId=${shopMid1._id}`, {
      cookie: ownerACookie,
    });
    const winnerAfterPickupRow = (ownerATrackAfterPickup.data?.partners || []).find(
      (p: any) => p.partnerId === raceWinner.partner._id.toString()
    );

    // Consent withdrawal via DELETE /api/partner/location also revokes tracking immediately on ShopMid2 (owned by ownerB, still unpicked)
    const ownerBTrackShop2BeforeRevoke = await httpReq(`/api/business/partner-tracking?storeId=${shopMid2._id}`, {
      cookie: ownerBCookie,
    });
    const shop2BeforeRevokeRow = (ownerBTrackShop2BeforeRevoke.data?.partners || []).find(
      (p: any) => p.partnerId === raceWinner.partner._id.toString()
    );
    const revokeConsentRes = await httpReq('/api/partner/location', {
      method: 'DELETE',
      cookie: raceWinner.cookie,
    });
    const ownerBTrackShop2AfterRevoke = await httpReq(`/api/business/partner-tracking?storeId=${shopMid2._id}`, {
      cookie: ownerBCookie,
    });
    const shop2AfterRevokeRow = (ownerBTrackShop2AfterRevoke.data?.partners || []).find(
      (p: any) => p.partnerId === raceWinner.partner._id.toString()
    );
    // Re-share for subsequent suspension test
    await httpReq('/api/partner/location', {
      method: 'POST',
      cookie: raceWinner.cookie,
      body: {
        poolId: winningPoolId,
        latitude: 14.205,
        longitude: 75.581,
        isSharingActive: true,
      },
    });

    // Unready order cannot be picked up (Rule 17)
    const pickupUnreadyAttempt = await httpReq(`/api/orders/${ordUnready._id}/status`, {
      method: 'PUT',
      cookie: raceWinner.cookie,
      body: { status: 'PICKED_UP' },
    });

    assert(
      Boolean(assignedOrderDto?.deliveryLocation?.formattedAddress?.includes('HOUSE-SECRET-77A')) &&
        shareOk.status === 200 &&
        ownerATrackBefore.status === 200 &&
        Boolean(shop1TrackRow?.locationAvailable) &&
        shop1TrackRow.partnerName === raceWinner.partner.name &&
        Boolean(staleRow?.isStale) &&
        !JSON.stringify(ownerATrackBefore.data).includes('Verified Residence') &&
        (ownerBUnrelatedTrack.data?.partners || []).length === 0 &&
        pickupShop1Res.status === 200 &&
        winnerAfterPickupRow?.locationAvailable === false &&
        winnerAfterPickupRow?.latitude === null &&
        Boolean(shop2BeforeRevokeRow?.locationAvailable) &&
        revokeConsentRes.status === 200 &&
        shop2AfterRevokeRow?.locationAvailable === false &&
        shop2AfterRevokeRow?.latitude === null &&
        (pickupUnreadyAttempt.status === 400 || pickupUnreadyAttempt.status === 403),
      'Assigned partner unlocks customer address, shares live GPS strictly to assigned unpicked shop without exposing residence, flags stale telemetry, revokes GPS sharing upon pickup completion or consent withdrawal, and blocks unready pickups',
      `addr=${Boolean(assignedOrderDto?.deliveryLocation?.formattedAddress)} share=${shareOk.status} locBefore=${shop1TrackRow?.locationAvailable} stale=${staleRow?.isStale} unrel=${ownerBUnrelatedTrack.data?.partners?.length} locAfter=${winnerAfterPickupRow?.locationAvailable} revoke=${revokeConsentRes.status}/${shop2AfterRevokeRow?.locationAvailable} urPk=${pickupUnreadyAttempt.status}`
    );

    // ------------------------------------------------------------------
    // [5] Cancellation Capacity Release, Collected Guard & Partner Suspension (Rules 4, 27-28)
    // ------------------------------------------------------------------
    console.log('\n[5] Cancellation Capacity Release, Collected Non-Reassignment & Partner Suspension:');
    const tripBeforeCancel: any = await TravellerTripModel.findById(raceWinner.tripId).lean();
    // ordG1S1b is TRAVELLER_ASSIGNED (not yet picked up) -> cancel releases its 1 pkg & 1.5 kg!
    const cancelPrePickupRes = await httpReq(`/api/orders/${ordG1S1b._id}/status`, {
      method: 'PUT',
      cookie: custCookie,
      body: { status: 'CANCELLED', note: 'Cancel before pickup' },
    });
    const tripAfterCancel: any = await TravellerTripModel.findById(raceWinner.tripId).lean();

    // ordG1S1a is ALREADY PICKED_UP -> cannot be silently cancelled / released!
    const cancelPickedUpRes = await httpReq(`/api/orders/${ordG1S1a._id}/status`, {
      method: 'PUT',
      cookie: custCookie,
      body: { status: 'CANCELLED', note: 'Attempt cancel after pickup' },
    });

    // Suspend winning partner -> immediately blocked from opportunities & tracking stopped
    await PartnerProfileModel.updateOne(
      { partnerId: raceWinner.partner._id.toString() },
      { $set: { verificationStatus: 'SUSPENDED', decisionReason: 'Test suspension' } }
    );
    const [suspOppRes, suspShareRes] = await Promise.all([
      httpReq(`/api/partner/opportunities?tripId=${raceWinner.tripId}`, { cookie: raceWinner.cookie }),
      httpReq('/api/partner/location', {
        method: 'POST',
        cookie: raceWinner.cookie,
        body: {
          poolId: winningPoolId,
          latitude: 14.209,
          longitude: 75.619,
          isSharingActive: true,
        },
      }),
    ]);

    assert(
      cancelPrePickupRes.status === 200 &&
        (tripAfterCancel?.currentPackageCount ?? 99) === (tripBeforeCancel?.currentPackageCount ?? 0) - 1 &&
        Math.abs((tripAfterCancel?.currentWeightKg ?? 99) - ((tripBeforeCancel?.currentWeightKg ?? 0) - 1.5)) < 0.05 &&
        cancelPickedUpRes.status === 400 &&
        suspOppRes.status === 403 &&
        suspShareRes.status === 403,
      'Pre-pickup cancel releases trip capacity, picked-up order refuses silent cancellation/release, and suspended partner loses opportunity and location sharing access immediately',
      `cancelPre=${cancelPrePickupRes.status} pkgBefore=${tripBeforeCancel?.currentPackageCount} pkgAfter=${tripAfterCancel?.currentPackageCount} cancelPicked=${cancelPickedUpRes.status} suspOpp=${suspOppRes.status} suspLoc=${suspShareRes.status}`
    );

    // ------------------------------------------------------------------
    // [6] Migration 006 Dry-Run Safety, Conflict Detection & Idempotency (Rule 30)
    // ------------------------------------------------------------------
    console.log('\n[6] Migration 006 Dry-Run Safety, Conflict Reporting & Idempotency:');
    const mTripCol = `mig006_trips_${tag}`;
    const mPoolCol = `mig006_pools_${tag}`;
    const db = mongoose.connection.db!;
    await db.collection(mTripCol).insertOne({
      travellerId: partnerA._id.toString(),
      travellerName: partnerA.name,
      origin: locOrigin,
      destination: locDestCenter,
      travelDate: todayStr,
      departureTime: '09:00',
      estimatedArrivalTime: '11:00',
      status: 'PLANNED',
    });
    const dupOrderId = new mongoose.Types.ObjectId().toString();
    await db.collection(mPoolCol).insertMany([
      {
        poolCode: `DUP1-${tag}`,
        orderIds: [dupOrderId],
        status: 'ACCEPTED',
        origin: locOrigin,
        destination: locDestCenter,
      },
      {
        poolCode: `DUP2-${tag}`,
        orderIds: [dupOrderId],
        status: 'ACCEPTED',
        origin: locOrigin,
        destination: locDestCenter,
      },
    ]);

    const mArgs = [
      'tsx',
      'scripts/migrations/006-phase6-pooling-and-tracking.ts',
      `--trips-col=${mTripCol}`,
      `--pools-col=${mPoolCol}`,
    ];
    const mDry = execFileSync('npx', mArgs, { env: process.env, encoding: 'utf8', shell: true });
    const mApply1 = execFileSync('npx', [...mArgs, '--apply'], { env: process.env, encoding: 'utf8', shell: true });
    const mApply2 = execFileSync('npx', [...mArgs, '--apply'], { env: process.env, encoding: 'utf8', shell: true });
    const poolsAfter = await db.collection(mPoolCol).countDocuments();
    await Promise.all([
      db.collection(mTripCol).drop().catch(() => {}),
      db.collection(mPoolCol).drop().catch(() => {}),
    ]);

    assert(
      mDry.includes('MODE=DRY_RUN') &&
        mDry.includes('ACTUAL_WRITES=0') &&
        mDry.includes('CONFLICTING_ACTIVE_ORDER_POOLS=1') &&
        poolsAfter === 2 &&
        mApply1.includes('CONFLICTING_ACTIVE_ORDER_POOLS=1') &&
        mApply2.includes('MODIFIED_TRIPS=0'),
      'Migration 006 dry-run safe, reports conflicting active assignments without deleting historical rows, and is idempotent',
      `dry=${mDry.trim()}`
    );
  } finally {
    serverProc.kill();
    await Promise.all([
      mongoose.connection.collection('partnerlivelocations').deleteMany({ partnerId: { $in: createdUserIds } }).catch(() => {}),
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
  console.log(`PHASE 6 POOLING SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal Phase 6 test error:', err);
  process.exit(1);
});
