/**
 * WayBasket Phase 4 — Stage B HTTP, Authorization, Manual Verification & Concurrency Test Suite.
 * Covers operational endpoint authorization matrix (pending/rejected/suspended/verified),
 * pilot verification overrides (manual identity/contact/age 18+, no Aadhaar/DOB/emergency contact/ID scans),
 * staged locality changes, private evidence ACL, rate limits (429), optimistic concurrency (409),
 * suspension order/pool flagging + admin resolution, notifications, audit logs, and Migration 004.
 */
import fs from 'fs';
import path from 'path';
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { KYCVerificationModel } from '../models/KYCVerification';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { NotificationModel } from '../models/Notification';
import { AdminActionModel } from '../models/AdminAction';
import { createLocation } from '../types/location';

const PORT = 3094;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';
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
  throw new Error('Test Next.js server did not become ready in time');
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
  return {
    status: res.status,
    data,
    setCookie: res.headers.get('set-cookie'),
    headers: res.headers,
  };
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 4 (STAGE B) DELIVERY PARTNER VERIFICATION SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);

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
          'waybasket-phase4b-test-secret-minimum-64-characters-long-123456',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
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

    const [admin1Doc, admin2Doc] = await Promise.all([
      UserModel.create({
        name: 'StageB Admin One',
        email: `admin4b1_${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9000044111',
        role: 'ADMIN',
        activeRole: 'ADMIN',
        roles: ['ADMIN'],
        status: 'ACTIVE',
      }),
      UserModel.create({
        name: 'StageB Admin Two',
        email: `admin4b2_${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9000044112',
        role: 'ADMIN',
        activeRole: 'ADMIN',
        roles: ['ADMIN'],
        status: 'ACTIVE',
      }),
    ]);
    createdUserIds.push(admin1Doc._id.toString(), admin2Doc._id.toString());

    const [admin1Login, admin2Login] = await Promise.all([
      httpReq('/api/auth/login', {
        method: 'POST',
        body: { email: admin1Doc.email, password: 'Password123!' },
      }),
      httpReq('/api/auth/login', {
        method: 'POST',
        body: { email: admin2Doc.email, password: 'Password123!' },
      }),
    ]);
    const admin1Cookie = extractCookie(admin1Login.setCookie);
    const admin2Cookie = extractCookie(admin2Login.setCookie);

    const [custReg, ownerReg, p1Reg, p2Reg, p3Reg] = await Promise.all([
      httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Customer StageB',
          email: `cust4b_${tag}@test.local`,
          password: 'Password123!',
          phone: '+91 9811144001',
          role: 'CUSTOMER',
          consentAccepted: true,
        },
      }),
      httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Merchant StageB',
          email: `shop4b_${tag}@test.local`,
          password: 'Password123!',
          phone: '+91 9811144002',
          role: 'SHOP',
          consentAccepted: true,
        },
      }),
      httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Partner One Applicant',
          email: `partner1_${tag}@test.local`,
          password: 'Password123!',
          phone: '+91 9811144003',
          role: 'TRAVELLER',
          consentAccepted: true,
        },
      }),
      httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Partner Two Rejected',
          email: `partner2_${tag}@test.local`,
          password: 'Password123!',
          phone: '+91 9811144003', // Intentional duplicate mobile to trigger non-conclusive risk signal
          role: 'TRAVELLER',
          consentAccepted: true,
        },
      }),
      httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Customer Apply Partner',
          email: `custapply_${tag}@test.local`,
          password: 'Password123!',
          phone: '+91 9811144004',
          role: 'CUSTOMER',
          consentAccepted: true,
        },
      }),
    ]);

    const custCookie = extractCookie(custReg.setCookie);
    const ownerCookie = extractCookie(ownerReg.setCookie);
    const p1Cookie = extractCookie(p1Reg.setCookie);
    const p2Cookie = extractCookie(p2Reg.setCookie);
    let p3Cookie = extractCookie(p3Reg.setCookie);

    const custId = custReg.data?.user?.userId;
    const ownerId = ownerReg.data?.user?.userId;
    const p1Id = p1Reg.data?.user?.userId;
    const p2Id = p2Reg.data?.user?.userId;
    const p3Id = p3Reg.data?.user?.userId;
    [custId, ownerId, p1Id, p2Id, p3Id].forEach((id) => id && createdUserIds.push(id));

    // Create Verified Store + Order for customer so operational endpoints have real order/trip targets
    const locA = createLocation({
      formattedAddress: '1 Market Sq, Hub A',
      latitude: 12.9716,
      longitude: 77.5946,
      city: 'Hub A',
    });
    const locB = createLocation({
      formattedAddress: '22 Park Ave, Locality B',
      latitude: 12.9352,
      longitude: 77.6245,
      city: 'Locality B',
      postalCode: '560034',
    });

    const shopCreate = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        businessName: `StageB Store ${tag}`,
        contactName: 'Merchant StageB',
        phone: '+91 9811144002',
        email: `shop4b_${tag}@test.local`,
        category: 'Grocery & Essentials',
        address: '1 Market Sq, Hub A',
        location: locA,
      },
    });
    const shopId = shopCreate.data?.shop?._id || '';
    if (shopId) createdShopIds.push(shopId);

    const shopSubmit = shopId
      ? await httpReq(`/api/business/stores/${shopId}/submit`, {
          method: 'POST',
          cookie: ownerCookie,
          body: { consentAccepted: true },
        })
      : { status: 0 };
    const shopVerify = shopId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId, status: 'VERIFIED' },
        })
      : { status: 0 };

    const prodCreate = shopId
      ? await httpReq('/api/products', {
          method: 'POST',
          cookie: ownerCookie,
          body: {
            storeId: shopId,
            name: `StageB Rice Bag ${tag}`,
            categoryId: 'grocery',
            categoryName: 'Grocery',
            price: 120,
            stock: 10,
            weightKg: 2,
          },
        })
      : { status: 0, data: {} };
    const prodId = prodCreate.data?.product?._id || '';
    if (prodId) createdProductIds.push(prodId);

    const checkoutRes = prodId
      ? await httpReq('/api/checkout', {
          method: 'POST',
          cookie: custCookie,
          body: {
            deliveryLocation: locB,
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            items: [{ productId: prodId, quantity: 1 }],
          },
        })
      : { status: 0, data: {} };
    const orderId = checkoutRes.data?.orders?.[0]?._id || '';
    if (orderId) createdOrderIds.push(orderId);

    if (orderId) {
      await httpReq(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        cookie: ownerCookie,
        body: { status: 'SHOP_CONFIRMED' },
      });
      await httpReq(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        cookie: ownerCookie,
        body: { status: 'PREPARING' },
      });
      await httpReq(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        cookie: ownerCookie,
        body: { status: 'READY_FOR_PICKUP' },
      });
    }

    assert(
      shopSubmit.status === 200 && shopVerify.status === 200 && orderId !== '',
      'Stage A prerequisite store onboarding and READY_FOR_PICKUP order remain functional'
    );

    // ------------------------------------------------------------------
    // 1. LEGAL AGREEMENT DRAFT, APPLY-ROLE & SENSITIVE FIELD BLOCKING
    // ------------------------------------------------------------------
    console.log('\n[1] Partner Agreement Draft, Role-Apply & Pilot Privacy Guardrails:');

    const agreementPageRes = await httpReq('/partner-agreement');
    assert(
      agreementPageRes.status === 200 &&
        String(agreementPageRes.data).includes('DRAFT'),
      '/partner-agreement renders clearly labeled DRAFT legal notice'
    );

    // Customer applies for DELIVERY_PARTNER -> role added in PENDING_VERIFICATION/DRAFT, never VERIFIED
    const applyRes = await httpReq('/api/auth/apply-role', {
      method: 'POST',
      cookie: p3Cookie,
      body: {
        applicationType: 'DELIVERY_PARTNER',
        consentAccepted: true,
        verificationStatus: 'VERIFIED', // must be ignored
        identityChecked: true, // must be ignored
        localityName: 'Locality B',
        city: 'Locality B',
        postalCode: '560034',
        latitude: locB.latitude,
        longitude: locB.longitude,
        radiusKm: 5,
      },
    });
    if (extractCookie(applyRes.setCookie)) p3Cookie = extractCookie(applyRes.setCookie);
    assert(
      applyRes.status === 200 &&
        applyRes.data?.user?.roles?.includes('TRAVELLER') &&
        applyRes.data?.user?.isKycVerified === false &&
        applyRes.data?.verificationStatus !== 'VERIFIED',
      'Applying for TRAVELLER role via /apply-role never grants VERIFIED or operational permissions'
    );

    // Sensitive disallowed pilot fields (Aadhaar, PAN, DL#, RC#, DOB, emergencyContact) rejected with 400
    const forbiddenFieldsPayload = [
      { aadhaarNumber: '123456789012' },
      { panNumber: 'ABCDE1234F' },
      { drivingLicenceNumber: 'KA01-2020-0001' },
      { vehicleRegistrationNumber: 'KA01AB1234' },
      { dob: '1995-05-05' },
      { emergencyContact: '+91 9999900000' },
    ];
    let allForbiddenRejected = true;
    for (const badField of forbiddenFieldsPayload) {
      const badRes = await httpReq('/api/partner/application', {
        method: 'PUT',
        cookie: p1Cookie,
        body: { fullName: 'Partner One Applicant', ...badField },
      });
      if (badRes.status !== 400) {
        allForbiddenRejected = false;
      }
    }
    assert(
      allForbiddenRejected,
      'Pilot privacy policy rejects Aadhaar, PAN, DL#, vehicle RC#, DOB, and emergency contact (400)'
    );

    // Upload Partner One profile photo + safe residence evidence; block ID document filenames
    const photoForm = new FormData();
    photoForm.append('purpose', 'partner_profile');
    photoForm.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'avatar.png');
    const photoRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: p1Cookie,
      rawBody: photoForm,
    });
    const photoUrl = photoRes.data?.url || '';
    if (photoUrl) {
      const fn = photoUrl.split('/').pop();
      if (fn) uploadedPaths.push(path.join(process.cwd(), 'storage', 'uploads', fn));
    }

    const blockedIdUpload = new FormData();
    blockedIdUpload.append('purpose', 'partner_evidence');
    blockedIdUpload.append('visibility', 'private');
    blockedIdUpload.append(
      'file',
      new Blob([VALID_PNG_BYTES], { type: 'image/png' }),
      'aadhaar_front_scan.png'
    );
    const idScanReject = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: p1Cookie,
      rawBody: blockedIdUpload,
    });

    const safeEvForm = new FormData();
    safeEvForm.append('purpose', 'partner_evidence');
    safeEvForm.append('visibility', 'private');
    safeEvForm.append(
      'file',
      new Blob([VALID_PNG_BYTES], { type: 'image/png' }),
      'utility_address_proof.png'
    );
    const evRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: p1Cookie,
      rawBody: safeEvForm,
    });
    const evUrl = evRes.data?.url || '';
    if (evUrl) {
      const fn = evUrl.split('/').pop();
      if (fn) uploadedPaths.push(path.join(process.cwd(), 'storage', 'private-evidence', fn));
    }

    const evAnon = evUrl ? await httpReq(evUrl) : { status: 0 };
    const evCust = evUrl ? await httpReq(evUrl, { cookie: custCookie }) : { status: 0 };
    const evAdmin = evUrl ? await httpReq(evUrl, { cookie: admin1Cookie }) : { status: 0 };
    const evOwner = evUrl ? await httpReq(evUrl, { cookie: p1Cookie }) : { status: 0 };

    assert(
      photoRes.status === 200 &&
        idScanReject.status === 400 &&
        evRes.status === 200 &&
        evAnon.status === 401 &&
        evCust.status === 403 &&
        evOwner.status === 200 &&
        evAdmin.status === 200,
      'Profile photo & private non-ID evidence enforce file checks, reject ID-scan filenames, and restrict ACL to applicant + admin'
    );

    // Save draft first (stays DRAFT), then submit complete application with Delivery Partner Agreement consent
    const draftSave = await httpReq('/api/partner/application', {
      method: 'PUT',
      cookie: p1Cookie,
      body: {
        fullName: 'Partner One Applicant',
        phone: '+91 9811144003',
        residentialAddress: '22 Park Ave, Locality B',
        vehicleType: 'TWO_WHEELER',
        hasValidDrivingLicenceDeclared: true,
        hasVehicleEligibilityDeclared: true,
        maxPackageCapacity: 5,
        maxWeightKg: 15,
        preferredTravelAreas: ['Hub A - Locality B'],
        profilePhotoUrl: photoUrl || '/api/uploads/sample.png',
        supportingEvidenceUrls: evUrl ? [evUrl] : [],
        age18PlusDeclared: true,
        verificationStatus: 'VERIFIED', // spoofed attempt ignored
        locality: {
          localityName: 'Locality B',
          city: 'Locality B',
          postalCode: '560034',
          latitude: locB.latitude,
          longitude: locB.longitude,
          radiusKm: 5,
        },
      },
    });
    const submitP1 = await httpReq('/api/partner/application/submit', {
      method: 'POST',
      cookie: p1Cookie,
      body: { consentAccepted: true },
    });

    // Submit Partner 2 as well so Admin can reject Partner 2
    await httpReq('/api/partner/application', {
      method: 'PUT',
      cookie: p2Cookie,
      body: {
        fullName: 'Partner Two Rejected',
        phone: '+91 9811144003',
        residentialAddress: '50 Side Road, Locality B',
        vehicleType: 'BICYCLE',
        maxPackageCapacity: 3,
        maxWeightKg: 8,
        preferredTravelAreas: ['Locality B'],
        profilePhotoUrl: photoUrl || '/api/uploads/sample2.png',
        age18PlusDeclared: true,
        locality: {
          localityName: 'Locality B',
          city: 'Locality B',
          postalCode: '560034',
          latitude: locB.latitude,
          longitude: locB.longitude,
          radiusKm: 5,
        },
      },
    });
    await httpReq('/api/partner/application/submit', {
      method: 'POST',
      cookie: p2Cookie,
      body: { consentAccepted: true },
    });
    await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: {
        partnerId: p2Id,
        status: 'REJECTED',
        reason: 'Residence address verification incomplete',
      },
    });

    assert(
      draftSave.status === 200 &&
        draftSave.data?.profile?.verificationStatus === 'DRAFT' &&
        submitP1.status === 200 &&
        submitP1.data?.profile?.verificationStatus === 'PENDING_VERIFICATION',
      'Incomplete save stays DRAFT without operational permissions; submit moves to PENDING_VERIFICATION'
    );

    // ------------------------------------------------------------------
    // 2. PARAMETERIZED OPERATIONAL AUTHORIZATION MATRIX (19.E)
    // ------------------------------------------------------------------
    console.log('\n[2] Operational Endpoint Matrix (Pending / Rejected / Suspended Blocked):');

    // Create a placeholder Order/Trip/Pool via Admin/DB strictly to probe authorization gates
    const seedTrip: any = await TravellerTripModel.create({
      travellerId: p1Id,
      travellerName: 'Partner One Applicant',
      travellerPhone: '+91 9811144003',
      origin: locA,
      destination: locB,
      travelDate: '2026-12-28',
      departureTime: '09:00',
      estimatedArrivalTime: '10:00',
      maxPackageCapacity: 4,
      maxWeightKg: 10,
      status: 'PLANNED',
    });
    createdTripIds.push(seedTrip._id.toString());

    const seedPool: any = await RoutePoolModel.create({
      poolCode: `POOL-4B-${tag}`,
      travellerTripId: seedTrip._id.toString(),
      travellerId: p1Id,
      travellerName: 'Partner One Applicant',
      origin: locA,
      destination: locB,
      orderIds: orderId ? [orderId] : [],
      pickupStops: orderId
        ? [
            {
              shopId,
              shopName: `StageB Store ${tag}`,
              shopAddress: '1 Market Sq',
              location: locA,
              orderIds: [orderId],
              packageCount: 1,
              isPickedUp: false,
            },
          ]
        : [],
      packageCount: 1,
      totalWeightKg: 2,
      status: 'OPEN',
      estimatedExtraTimeMinutes: 10,
      estimatedEarnings: 28,
    });
    createdPoolIds.push(seedPool._id.toString());

    const verifyAllOperationalEndpointsBlocked = async (
      actorLabel: string,
      actorCookie: string
    ) => {
      const probes = [
        { name: 'GET /api/traveller/trips', p: '/api/traveller/trips', m: 'GET' },
        {
          name: 'POST /api/traveller/trips',
          p: '/api/traveller/trips',
          m: 'POST',
          b: {
            origin: locA,
            destination: locB,
            travelDate: '2026-12-29',
            departureTime: '10:00',
            estimatedArrivalTime: '11:00',
            maxPackageCapacity: 4,
            maxWeightKg: 10,
          },
        },
        {
          name: 'GET /api/traveller/trips/[id]/matches',
          p: `/api/traveller/trips/${seedTrip._id}/matches`,
          m: 'GET',
        },
        { name: 'GET /api/traveller/route-pools', p: '/api/traveller/route-pools', m: 'GET' },
        {
          name: 'POST /api/traveller/route-pools',
          p: '/api/traveller/route-pools',
          m: 'POST',
          b: { tripId: seedTrip._id.toString(), orderIds: [orderId] },
        },
        {
          name: 'POST /api/traveller/route-pools/[id]/accept',
          p: `/api/traveller/route-pools/${seedPool._id}/accept`,
          m: 'POST',
        },
        {
          name: 'POST /api/traveller/route-pools/[id]/pickup-stop',
          p: `/api/traveller/route-pools/${seedPool._id}/pickup-stop`,
          m: 'POST',
          b: { shopId },
        },
        { name: 'GET /api/orders', p: '/api/orders', m: 'GET' },
        { name: 'GET /api/orders/[id]', p: `/api/orders/${orderId}`, m: 'GET' },
        {
          name: 'PUT /api/orders/[id]/status',
          p: `/api/orders/${orderId}/status`,
          m: 'PUT',
          b: { status: 'PICKED_UP' },
        },
        {
          name: 'POST /api/orders/[id]/verify-otp',
          p: `/api/orders/${orderId}/verify-otp`,
          m: 'POST',
          b: { otp: '000000' },
        },
      ];

      const failures: string[] = [];
      for (const pr of probes) {
        const res = await httpReq(pr.p, { method: pr.m, cookie: actorCookie, body: pr.b });
        if (res.status !== 403) {
          failures.push(`${pr.name}->${res.status}`);
        }
      }

      // Also verify /api/partner/dashboard returns safe status WITHOUT operational route pools or order addresses
      const dashRes = await httpReq('/api/partner/dashboard', { cookie: actorCookie });
      const dashSafe =
        dashRes.status === 200 &&
        Array.isArray(dashRes.data?.routePools) &&
        dashRes.data.routePools.length === 0 &&
        Array.isArray(dashRes.data?.trips) &&
        dashRes.data.trips.length === 0;

      assert(
        failures.length === 0 && dashSafe,
        `${actorLabel} blocked (403) across all 11 operational endpoints and receives no orders/routePools on dashboard`,
        failures.join(', ')
      );
    };

    await verifyAllOperationalEndpointsBlocked('Pending applicant (Partner 1)', p1Cookie);
    await verifyAllOperationalEndpointsBlocked('Rejected applicant (Partner 2)', p2Cookie);

    // Role switch from CUSTOMER <-> TRAVELLER on P3 cannot bypass verification
    const p3SwitchRes = await httpReq('/api/auth/switch-role', {
      method: 'POST',
      cookie: p3Cookie,
      body: { role: 'TRAVELLER', verificationStatus: 'VERIFIED', isKycVerified: true },
    });
    if (extractCookie(p3SwitchRes.setCookie)) p3Cookie = extractCookie(p3SwitchRes.setCookie);
    const p3BlockedTrips = await httpReq('/api/traveller/trips', { cookie: p3Cookie });
    assert(
      p3SwitchRes.status === 200 &&
        p3SwitchRes.data?.user?.isKycVerified === false &&
        p3BlockedTrips.status === 403,
      'Role switching cannot bypass unverified partner restriction (403)'
    );

    // Shared API preservation: legitimate CUSTOMER & SHOP & ADMIN order views keep working
    const [custOrderOk, shopOrderOk, adminOrderOk] = await Promise.all([
      httpReq(`/api/orders/${orderId}`, { cookie: custCookie }),
      httpReq(`/api/orders/${orderId}`, { cookie: ownerCookie }),
      httpReq(`/api/orders/${orderId}`, { cookie: admin1Cookie }),
    ]);
    assert(
      custOrderOk.status === 200 && shopOrderOk.status === 200 && adminOrderOk.status === 200,
      'Centralized partner guard preserves Customer, Shop, and Admin access to shared order APIs'
    );

    // ------------------------------------------------------------------
    // 3. MANUAL VERIFICATION CHECKS, CONCURRENCY (409) & APPROVAL GATE
    // ------------------------------------------------------------------
    console.log('\n[3] Manual Admin Checks, Concurrency (409) & Approval Gate:');

    // Non-admin blocked from admin partner verification APIs
    const nonAdminApprove = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: p1Cookie,
      body: { partnerId: p1Id, status: 'VERIFIED' },
    });
    assert(nonAdminApprove.status === 403, 'Non-admin cannot call admin verify-traveller (403)');

    // Admin cannot approve while manual identity/contact/age/vehicle/locality checks remain incomplete
    const premApprove = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: { partnerId: p1Id, status: 'VERIFIED' },
    });
    assert(
      premApprove.status === 400 && Array.isArray(premApprove.data?.missingChecks),
      'Admin approval strictly blocked until all mandatory manual verification checks complete (400)'
    );

    // Admin moves P1 UNDER_REVIEW with expectedReviewVersion -> Admin2 stale conflict returns 409!
    const p1Ver0 = submitP1.data?.profile?.reviewVersion ?? 1;
    const toUnderReview = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: { partnerId: p1Id, status: 'UNDER_REVIEW', expectedReviewVersion: p1Ver0 },
    });
    const staleConflict = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin2Cookie,
      body: {
        partnerId: p1Id,
        status: 'REJECTED',
        reason: 'Concurrent stale reject',
        expectedReviewVersion: p1Ver0,
      },
    });
    assert(
      toUnderReview.status === 200 && staleConflict.status === 409,
      'Concurrent admin partner decision with stale reviewVersion returns 409 Conflict'
    );

    // Non-conclusive risk indicators surface duplicate mobile signal without blocking approval
    const adminListRes = await httpReq('/api/admin/travellers', { cookie: admin1Cookie });
    const p1Entry = (adminListRes.data?.travellers || []).find((x: any) => x.user?._id === p1Id);
    assert(
      Array.isArray(p1Entry?.riskIndicators) &&
        p1Entry.riskIndicators.some((r: any) => r.code === 'DUPLICATE_PHONE'),
      'Non-conclusive risk indicator surfaces shared phone signal for admin inspection'
    );

    // Record manual pilot checks: Identity (IN_PERSON) + Contact (PHONE_CALL) + Age 18+ + Vehicle/DL + Locality
    const checksRes = await httpReq(`/api/admin/partners/${p1Id}/verify-checks`, {
      method: 'POST',
      cookie: admin1Cookie,
      body: {
        identityChecked: true,
        identityCheckMethod: 'IN_PERSON',
        identityCheckNote: 'Verified applicant in person during pilot onboarding',
        contactVerified: true,
        contactVerificationMethod: 'PHONE_CALL',
        contactVerificationNote: 'Called applicant on listed mobile',
        age18PlusConfirmed: true,
        drivingLicenceChecked: true,
        vehicleDocsChecked: true,
        vehicleCheckNote: 'Inspected licence & two-wheeler papers without storing numbers',
        approveLocality: true,
        expectedReviewVersion: toUnderReview.data?.profile?.reviewVersion,
      },
    });

    // Reject without reason fails (400); approve with checks complete succeeds!
    const rejectMissingReason = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: { partnerId: p2Id, status: 'REJECTED' },
    });

    const approveP1 = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: {
        partnerId: p1Id,
        status: 'VERIFIED',
        reason: 'All manual pilot verification checks passed',
        expectedReviewVersion: checksRes.data?.profile?.reviewVersion,
      },
    });

    assert(
      checksRes.status === 200 &&
        rejectMissingReason.status === 400 &&
        approveP1.status === 200 &&
        approveP1.data?.profile?.verificationStatus === 'VERIFIED',
      'Admin records manual identity/contact/age/vehicle checks and approves Partner 1 while rejecting missing reason'
    );

    // Cleanup seed pool/trip before approved P1 operational flow
    await RoutePoolModel.findByIdAndDelete(seedPool._id);
    await TravellerTripModel.findByIdAndDelete(seedTrip._id);

    // Approved P1 performs legitimate operational actions end-to-end
    const p1TripRes = await httpReq('/api/traveller/trips', {
      method: 'POST',
      cookie: p1Cookie,
      body: {
        origin: locA,
        destination: locB,
        travelDate: '2026-12-30',
        departureTime: '09:00',
        estimatedArrivalTime: '10:00',
        maxPackageCapacity: 5,
        maxWeightKg: 15,
      },
    });
    const p1TripId = p1TripRes.data?.trip?._id || '';
    if (p1TripId) createdTripIds.push(p1TripId);

    const p1MatchRes = p1TripId
      ? await httpReq(`/api/traveller/trips/${p1TripId}/matches`, { cookie: p1Cookie })
      : { status: 0, data: {} };
    const p1PoolCreate = p1TripId
      ? await httpReq('/api/traveller/route-pools', {
          method: 'POST',
          cookie: p1Cookie,
          body: { tripId: p1TripId, orderIds: [orderId] },
        })
      : { status: 0, data: {} };
    const p1PoolId = p1PoolCreate.data?.routePool?._id || '';
    if (p1PoolId) createdPoolIds.push(p1PoolId);

    const p1Accept = p1PoolId
      ? await httpReq(`/api/traveller/route-pools/${p1PoolId}/accept`, {
          method: 'POST',
          cookie: p1Cookie,
        })
      : { status: 0 };
    const p1OrderView = orderId
      ? await httpReq(`/api/orders/${orderId}`, { cookie: p1Cookie })
      : { status: 0 };
    const p1Pickup = p1PoolId
      ? await httpReq(`/api/traveller/route-pools/${p1PoolId}/pickup-stop`, {
          method: 'POST',
          cookie: p1Cookie,
          body: { shopId },
        })
      : { status: 0 };

    assert(
      p1TripRes.status === 200 &&
        p1MatchRes.status === 200 &&
        p1PoolCreate.status === 200 &&
        p1Accept.status === 200 &&
        p1OrderView.status === 200 &&
        p1Pickup.status === 200,
      'Verified partner succeeds across trip creation, matches, pool creation, accept, order view, and pickup stop'
    );

    // ------------------------------------------------------------------
    // 4. LOCALITY CHANGE STAGING, SUSPENSION FLAGGING & MOCK GUARD
    // ------------------------------------------------------------------
    console.log('\n[4] Staged Locality Changes, Suspension Flagging & Audit/Notifs:');

    // Partner 1 requests locality change -> stays pending while existing ADMIN_APPROVED locality stays active!
    const locChangeReq = await httpReq('/api/traveller/locality', {
      method: 'POST',
      cookie: p1Cookie,
      body: {
        localityName: 'Requested Zone C',
        city: 'City C',
        postalCode: '560088',
        latitude: 13.05,
        longitude: 77.7,
        radiusKm: 6,
        reason: 'Moved apartment within City C',
      },
    });
    const locAfterReq: any = await PartnerLocalityModel.findOne({ partnerId: p1Id }).lean();

    const rejectLoc = await httpReq('/api/admin/update-locality', {
      method: 'POST',
      cookie: admin1Cookie,
      body: { partnerId: p1Id, decision: 'REJECT', reason: 'Utility proof blurred' },
    });
    const locAfterReject: any = await PartnerLocalityModel.findOne({ partnerId: p1Id }).lean();

    // Resubmit & approve locality change
    await httpReq('/api/traveller/locality', {
      method: 'POST',
      cookie: p1Cookie,
      body: {
        localityName: 'Approved Zone D',
        city: 'City D',
        postalCode: '560089',
        latitude: 12.94,
        longitude: 77.63,
        radiusKm: 5,
        reason: 'Resubmitted clear address evidence',
      },
    });
    const approveLoc = await httpReq('/api/admin/update-locality', {
      method: 'POST',
      cookie: admin1Cookie,
      body: { partnerId: p1Id, decision: 'APPROVE_PENDING' },
    });
    const locAfterApprove: any = await PartnerLocalityModel.findOne({ partnerId: p1Id }).lean();

    assert(
      locChangeReq.status === 200 &&
        locAfterReq?.localityName === 'Locality B' &&
        locAfterReq?.pendingChange?.status === 'PENDING_VERIFICATION' &&
        rejectLoc.status === 200 &&
        locAfterReject?.localityName === 'Locality B' &&
        locAfterReject?.pendingChange?.status === 'REJECTED' &&
        approveLoc.status === 200 &&
        locAfterApprove?.localityName === 'Approved Zone D' &&
        (locAfterApprove?.history?.length || 0) >= 1,
      'Staged locality changes preserve approved locality through pending & reject and update safely on admin approval'
    );

    // Suspend active Partner 1 -> blocks ALL operational APIs immediately & flags in-flight orders/pools!
    const suspendP1 = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: {
        partnerId: p1Id,
        status: 'SUSPENDED',
        reason: 'Safety check following parcel delay report',
        expectedReviewVersion: approveP1.data?.profile?.reviewVersion,
      },
    });
    const [flaggedOrder, flaggedPool]: [any, any] = await Promise.all([
      orderId ? OrderModel.findById(orderId).lean() : Promise.resolve(null),
      p1PoolId ? RoutePoolModel.findById(p1PoolId).lean() : Promise.resolve(null),
    ]);

    await verifyAllOperationalEndpointsBlocked('Suspended partner (Partner 1)', p1Cookie);
    assert(
      suspendP1.status === 200 &&
        flaggedOrder?.requiresAdminResolution === true &&
        flaggedPool?.requiresAdminResolution === true &&
        flaggedOrder?.orderStatus === 'PICKED_UP',
      'Suspending partner preserves in-flight order/pool custody, flags for admin resolution, and blocks operational access'
    );

    // Restore Partner 1 requires reason -> then verify OTP completes the order!
    const restoreNoReason = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: {
        partnerId: p1Id,
        status: 'VERIFIED',
        expectedReviewVersion: suspendP1.data?.profile?.reviewVersion,
      },
    });
    const restoreP1 = await httpReq('/api/admin/verify-traveller', {
      method: 'POST',
      cookie: admin1Cookie,
      body: {
        partnerId: p1Id,
        status: 'VERIFIED',
        reason: 'Resolved customer query with partner',
        expectedReviewVersion: suspendP1.data?.profile?.reviewVersion,
      },
    });
    const custOrderOtpRes = await httpReq(`/api/orders/${orderId}`, { cookie: custCookie });
    const otpVerifyOk = await httpReq(`/api/orders/${orderId}/verify-otp`, {
      method: 'POST',
      cookie: p1Cookie,
      body: { otp: custOrderOtpRes.data?.order?.deliveryOtp },
    });
    assert(
      restoreNoReason.status === 400 &&
        restoreP1.status === 200 &&
        otpVerifyOk.status === 200 &&
        otpVerifyOk.data?.order?.orderStatus === 'COMPLETED',
      'Restoring suspended partner requires reason and re-enables OTP completion'
    );

    // Mock KYC production guard test: isDevelopmentMockVerification=true fails when ALLOW_MOCK_INTEGRATIONS is unset
    await PartnerProfileModel.updateOne(
      { partnerId: p1Id },
      { $set: { isDevelopmentMockVerification: true } }
    );
    await KYCVerificationModel.updateOne(
      { partnerId: p1Id },
      { $set: { providerName: 'MockKYCProvider' } }
    );
    const { authorizeOperationalDeliveryPartner } = await import('../lib/partnerAuth');
    const prevAllowMock = process.env.ALLOW_MOCK_INTEGRATIONS;
    const prevNodeEnv = process.env.NODE_ENV;
    delete process.env.ALLOW_MOCK_INTEGRATIONS;
    (process.env as any).NODE_ENV = 'production';
    let mockProdBlocked: any = { authorized: true };
    try {
      mockProdBlocked = await authorizeOperationalDeliveryPartner({
        userId: p1Id,
        name: 'Partner One Applicant',
        email: `partner1_${tag}@test.local`,
        phone: '+91 9811144003',
        role: 'TRAVELLER',
        activeRole: 'TRAVELLER',
        roles: ['TRAVELLER'],
        status: 'ACTIVE',
        tokenVersion: 0,
      });
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv;
      if (prevAllowMock !== undefined) process.env.ALLOW_MOCK_INTEGRATIONS = prevAllowMock;
    }
    assert(
      mockProdBlocked.authorized === false,
      'Production authorization guard blocks legacy MockKYCProvider verification records'
    );

    // Audit logs & notifications generated
    const [p1Logs, p1Notifs] = await Promise.all([
      AdminActionModel.find({ targetId: p1Id }).lean(),
      NotificationModel.find({ userId: p1Id }).lean(),
    ]);
    assert(
      p1Logs.length >= 4 && p1Notifs.length >= 4,
      'Admin decisions generate append-only audit logs and applicant notifications'
    );

    // Rate limit tests: locality changes (6/15m), partner submit/resubmit (6/15m), and partner photo upload (10/15m)
    let hitLocalityRate = false;
    for (let i = 0; i < 10; i++) {
      const r = await httpReq('/api/traveller/locality', {
        method: 'POST',
        cookie: p1Cookie,
        body: {
          localityName: `Spam Zone ${i}`,
          city: 'City D',
          latitude: 12.94,
          longitude: 77.63,
          radiusKm: 5,
        },
      });
      if (r.status === 429) {
        hitLocalityRate = true;
        break;
      }
    }

    let hitSubmitRate = false;
    for (let i = 0; i < 10; i++) {
      const r = await httpReq('/api/partner/application/submit', {
        method: 'POST',
        cookie: p3Cookie,
        body: { consentAccepted: true },
      });
      if (r.status === 429) {
        hitSubmitRate = true;
        break;
      }
    }

    let hitUploadRate = false;
    for (let i = 0; i < 14; i++) {
      const f = new FormData();
      f.append('purpose', 'partner_profile');
      f.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), `spam${i}.png`);
      const r = await httpReq('/api/uploads', { method: 'POST', cookie: p3Cookie, rawBody: f });
      if (r.status === 200 && r.data?.filename) {
        uploadedPaths.push(path.join(process.cwd(), 'storage', 'uploads', r.data.filename));
      }
      if (r.status === 429) {
        hitUploadRate = true;
        break;
      }
    }

    assert(
      hitLocalityRate && hitSubmitRate && hitUploadRate,
      'Rate limiting returns 429 on excessive locality changes, partner submissions, and partner uploads'
    );

    // ------------------------------------------------------------------
    // 5. IDEMPOTENT MIGRATION 004 (LEGACY MOCK KYC QUARANTINE)
    // ------------------------------------------------------------------
    console.log('\n[5] Idempotent Migration 004 (Legacy Partner Quarantine):');

    const db = mongoose.connection.db!;
    const uCol = db.collection('mig004_users');
    const kCol = db.collection('mig004_kyc');
    const lCol = db.collection('mig004_loc');
    const pCol = db.collection('mig004_profiles');
    await Promise.all([
      uCol.deleteMany({}),
      kCol.deleteMany({}),
      lCol.deleteMany({}),
      pCol.deleteMany({}),
    ]);

    const legId = new mongoose.Types.ObjectId();
    await uCol.insertOne({
      _id: legId,
      name: 'Legacy Mock Rider',
      email: 'legmock@waybasket.test',
      phone: '+91 9000011122',
      role: 'TRAVELLER',
      roles: ['TRAVELLER'],
    });
    await kCol.insertOne({
      partnerId: legId.toString(),
      status: 'VERIFIED',
      providerName: 'MockKYCProvider',
      providerReferenceId: 'MOCK-KYC-123',
      documentType: 'GOVERNMENT_ID',
    });
    await lCol.insertOne({
      partnerId: legId.toString(),
      localityName: 'Legacy Hub',
      city: 'Old Town',
      postalCode: '560001',
      centroid: {
        latitude: 12.97,
        longitude: 77.59,
        geoJSON: { type: 'Point', coordinates: [77.59, 12.97] },
      },
      radiusKm: 5,
      verificationStatus: 'ADMIN_APPROVED',
    });

    const args = [
      'tsx',
      'scripts/migrations/004-partner-verification-lifecycle.ts',
      '--users-col=mig004_users',
      '--kyc-col=mig004_kyc',
      '--loc-col=mig004_loc',
      '--profiles-col=mig004_profiles',
    ];
    const m4Dry = execFileSync('npx', args, { env: process.env, encoding: 'utf8', shell: true });
    const dryCount = await pCol.countDocuments();
    const m4Apply1 = execFileSync('npx', [...args, '--apply'], {
      env: process.env,
      encoding: 'utf8',
      shell: true,
    });
    const m4Apply2 = execFileSync('npx', [...args, '--apply'], {
      env: process.env,
      encoding: 'utf8',
      shell: true,
    });
    const migratedProf: any = await pCol.findOne({ partnerId: legId.toString() });
    const migratedKyc: any = await kCol.findOne({ partnerId: legId.toString() });
    await Promise.all([uCol.drop(), kCol.drop(), lCol.drop(), pCol.drop()].map((p) => p.catch(() => {})));

    assert(
      m4Dry.includes('MODE=DRY_RUN') &&
        dryCount === 0 &&
        m4Apply1.includes('LEGACY_MOCK_COUNT=1') &&
        m4Apply2.includes('MODIFIED_PROFILES=0') &&
        m4Apply2.includes('MODIFIED_KYC=0') &&
        migratedProf?.verificationStatus === 'PENDING_VERIFICATION' &&
        migratedProf?.requiresManualLegacyReview === true &&
        migratedProf?.isDevelopmentMockVerification === true &&
        migratedKyc?.status === 'PENDING_VERIFICATION',
      'Migration 004 dry-run safe, quarantines MockKYC without promoting, and is idempotent'
    );
  } finally {
    serverProc.kill();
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
        mongoose.connection
          .collection('consentrecords')
          .deleteMany({ userId: { $in: createdUserIds } })
          .catch(() => {}),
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
  console.log(`PHASE 4 STAGE B SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal Phase 4 Stage B test error:', err);
  process.exit(1);
});
