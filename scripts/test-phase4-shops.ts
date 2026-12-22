/**
 * Phase 4 Stage A Failing-First Test Suite:
 * Shop Verification Lifecycle, Transitions, Optimistic Concurrency, Staged Profile Changes,
 * Contact Verification, Risk Indicators, Report This Shop, S3 Storage Adapter, Consent & Migration 003.
 */
import { spawn, ChildProcess, execFileSync } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { ProblemReportModel } from '../models/ProblemReport';
import { AdminActionModel } from '../models/AdminAction';
import { NotificationModel } from '../models/Notification';
import { createLocation } from '../types/location';
import { storeUploadedImage, fetchStoredImage } from '../lib/uploads';

const PORT = 3095;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';
const TEST_JWT_SECRET =
  process.env.JWT_SECRET ||
  'waybasket-phase4a-test-secret-minimum-64-characters-long-123456789';

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  const match = setCookieHeader.match(/lm_session=[^;]+/);
  return match ? match[0] : '';
}

async function httpReq(
  urlPath: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: any;
    rawBody?: BodyInit;
  } = {}
) {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method: opts.method || 'GET',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
    },
    body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json')
    ? await res.json().catch(() => ({}))
    : await res.text().catch(() => '');
  return { status: res.status, data, headers: res.headers, setCookie: res.headers.get('set-cookie') };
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
  throw new Error('Test server did not start in time');
}

const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 4 (STAGE A) SHOP VERIFICATION & TRUST SUITE');
  console.log('================================================================');

  process.env.JWT_SECRET = TEST_JWT_SECRET;
  await mongoose.connect(MONGODB_URI);

  // Ephemeral local mock S3 server to verify S3-compatible upload/download adapter without external calls
  const s3Objects = new Map<string, { body: Buffer; contentType: string; authHeader: string }>();
  const s3MockServer = http.createServer((req, res) => {
    const key = req.url || '/';
    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        s3Objects.set(key, {
          body: Buffer.concat(chunks),
          contentType: String(req.headers['content-type'] || 'application/octet-stream'),
          authHeader: String(req.headers['authorization'] || ''),
        });
        res.writeHead(200, { ETag: '"mock-etag"' });
        res.end();
      });
      return;
    }
    if (req.method === 'GET') {
      const obj = s3Objects.get(key);
      if (!obj) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': obj.contentType });
      res.end(obj.body);
      return;
    }
    res.writeHead(405);
    res.end();
  });
  await new Promise<void>((resolve) => s3MockServer.listen(0, '127.0.0.1', resolve));
  const s3Port = (s3MockServer.address() as any).port;

  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)],
    {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ALLOW_HTTP_LOCAL: 'true',
        ALLOW_LOCAL_UPLOADS: 'true',
        ALLOW_MOCK_INTEGRATIONS: 'true',
        JWT_SECRET: TEST_JWT_SECRET,
        PIN_SECRET: 'waybasket-phase4a-pin-secret-minimum-64-characters-long-xyz9876',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const uploadedPaths: string[] = [];
  const tag = Date.now().toString();

  const makeLoc = (city: string, lat: number, lng: number) =>
    createLocation({
      formattedAddress: `Market Road, ${city}`,
      latitude: lat,
      longitude: lng,
      city,
      district: 'Demo District',
      state: 'Demo State',
      postalCode: '560001',
    });

  try {
    await waitForServerReady();
    console.log(`\nServer ready at ${BASE_URL}\n`);

    // ------------------------------------------------------------------
    // 1. LEGAL DRAFT PAGES & REGISTRATION CONSENT RECORDING
    // ------------------------------------------------------------------
    console.log('[1] Consent Checkboxes & Legal Draft Pages:');

    const [termsRes, privacyRes, agreementRes] = await Promise.all([
      httpReq('/terms'),
      httpReq('/privacy'),
      httpReq('/shop-agreement'),
    ]);
    assert(
      termsRes.status === 200 &&
        String(termsRes.data).includes('DRAFT') &&
        privacyRes.status === 200 &&
        String(privacyRes.data).includes('DRAFT') &&
        agreementRes.status === 200 &&
        String(agreementRes.data).includes('DRAFT'),
      '/terms, /privacy, and /shop-agreement pages render with clear DRAFT legal-review notices'
    );

    const noConsentReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'No Consent',
        email: `noconsent_${tag}@test.local`,
        password: 'Password123!',
        phone: '+91 9110000000',
        role: 'CUSTOMER',
      },
    });
    assert(noConsentReg.status === 400, 'Public registration requires explicit legal consent (400)');

    // Provision two Admins to test concurrency + Customer + Owner
    const [admin1, admin2] = await Promise.all([
      UserModel.create({
        name: 'Admin One',
        email: `p4a1_${tag}@test.local`,
        passwordHash: await hashPassword('AdminPass123!'),
        phone: '+91 9000000401',
        role: 'ADMIN',
        activeRole: 'ADMIN',
        roles: ['ADMIN'],
        status: 'ACTIVE',
      }),
      UserModel.create({
        name: 'Admin Two',
        email: `p4a2_${tag}@test.local`,
        passwordHash: await hashPassword('AdminPass123!'),
        phone: '+91 9000000402',
        role: 'ADMIN',
        activeRole: 'ADMIN',
        roles: ['ADMIN'],
        status: 'ACTIVE',
      }),
    ]);
    createdUserIds.push(admin1._id.toString(), admin2._id.toString());

    const [a1Login, a2Login] = await Promise.all([
      httpReq('/api/auth/login', { method: 'POST', body: { email: admin1.email, password: 'AdminPass123!' } }),
      httpReq('/api/auth/login', { method: 'POST', body: { email: admin2.email, password: 'AdminPass123!' } }),
    ]);
    const admin1Cookie = extractCookie(a1Login.setCookie);
    const admin2Cookie = extractCookie(a2Login.setCookie);

    const [custReg, ownerReg] = await Promise.all([
      httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Phase4 Buyer',
          email: `p4buyer_${tag}@test.local`,
          password: 'Password123!',
          phone: '+91 9110000001',
          role: 'CUSTOMER',
          consentAccepted: true,
        },
      }),
      httpReq('/api/auth/register', {
        method: 'POST',
        body: {
          name: 'Phase4 Owner',
          email: `p4owner_${tag}@test.local`,
          password: 'Password123!',
          phone: '+91 9110000002',
          role: 'SHOP',
          consentAccepted: true,
        },
      }),
    ]);
    const custCookie = extractCookie(custReg.setCookie);
    const ownerCookie = extractCookie(ownerReg.setCookie);
    const custId = custReg.data?.user?.userId;
    const ownerId = ownerReg.data?.user?.userId;
    if (custId) createdUserIds.push(custId);
    if (ownerId) createdUserIds.push(ownerId);

    const consentCol = mongoose.connection.collection('consentrecords');
    const regConsent = ownerId
      ? await consentCol.findOne({ userId: ownerId, consentType: 'USER_REGISTER' })
      : null;
    assert(
      custReg.status === 200 && ownerReg.status === 200 && Boolean(regConsent?.consentVersion),
      'Accepted registration records user consent version and timestamp'
    );

    // ------------------------------------------------------------------
    // 2. DRAFT -> PENDING_VERIFICATION, TRANSITIONS & ADMIN WORKSPACE
    // ------------------------------------------------------------------
    console.log('\n[2] Draft Creation, Submission Checklist & Status Transitions:');

    const storeARes = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        businessName: `Store A Primary ${tag}`,
        contactName: 'Phase4 Owner',
        phone: '+91 9110000002',
        email: `p4owner_${tag}@test.local`,
        category: 'Hardware',
        address: '10 Bridge St, Town A',
        location: makeLoc('Town A', 12.9716, 77.5946),
      },
    });
    const storeBRes = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        businessName: `Store B Secondary ${tag}`,
        contactName: 'Phase4 Owner',
        phone: '+91 9110000002',
        email: `p4owner_${tag}@test.local`,
        category: 'Hardware',
        address: '12 Bridge St, Town A',
        location: makeLoc('Town A', 12.97161, 77.59461), // deliberately duplicate phone & close coords for risk indicators!
      },
    });
    const storeAId = storeARes.data?.shop?._id || '';
    const storeBId = storeBRes.data?.shop?._id || '';
    if (storeAId) createdShopIds.push(storeAId);
    if (storeBId) createdShopIds.push(storeBId);

    assert(
      storeARes.status === 200 &&
        storeBRes.status === 200 &&
        storeARes.data?.shop?.verificationStatus === 'DRAFT' &&
        storeBRes.data?.shop?.verificationStatus === 'DRAFT',
      'New stores always start in DRAFT status'
    );

    // Submitting without shop-agreement consent fails; with consent moves DRAFT -> PENDING_VERIFICATION
    const subNoConsent = storeAId
      ? await httpReq(`/api/business/stores/${storeAId}/submit`, {
          method: 'POST',
          cookie: ownerCookie,
          body: {},
        })
      : { status: 0, data: {} };
    const subA = storeAId
      ? await httpReq(`/api/business/stores/${storeAId}/submit`, {
          method: 'POST',
          cookie: ownerCookie,
          body: { consentAccepted: true },
        })
      : { status: 0, data: {} };
    const subB = storeBId
      ? await httpReq(`/api/business/stores/${storeBId}/submit`, {
          method: 'POST',
          cookie: ownerCookie,
          body: { consentAccepted: true },
        })
      : { status: 0, data: {} };
    assert(
      subNoConsent.status === 400 &&
        subA.status === 200 &&
        subA.data?.shop?.verificationStatus === 'PENDING_VERIFICATION' &&
        subB.status === 200 &&
        subB.data?.shop?.verificationStatus === 'PENDING_VERIFICATION',
      'Store submission requires shop agreement consent and moves DRAFT -> PENDING_VERIFICATION'
    );

    // Owner cannot self-approve, and non-admin cannot call admin verify-shop
    const ownerSelfApprove = storeAId
      ? await httpReq(`/api/business/stores/${storeAId}`, {
          method: 'PUT',
          cookie: ownerCookie,
          body: { verificationStatus: 'VERIFIED' },
        })
      : { status: 0 };
    const nonAdminVerify = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: custCookie,
          body: { shopId: storeAId, status: 'VERIFIED' },
        })
      : { status: 0 };
    assert(
      ownerSelfApprove.status === 403 && nonAdminVerify.status === 403,
      'Non-admins and owners cannot self-approve stores (403)'
    );

    // Risk indicators show duplicate phone / close coordinates without auto-rejecting Store B
    const adminShopsRes = await httpReq('/api/admin/shops', { cookie: admin1Cookie });
    const adminStoreB = (adminShopsRes.data?.shops || []).find((s: any) => s._id === storeBId);
    const riskCodes = (adminStoreB?.riskIndicators || []).map((r: any) => r.code);
    assert(
      Boolean(adminStoreB) &&
        adminStoreB.verificationStatus === 'PENDING_VERIFICATION' &&
        (riskCodes.includes('DUPLICATE_PHONE') || riskCodes.includes('PROXIMATE_COORDINATES')),
      'Non-conclusive risk indicators surface duplicate signals to admins without auto-rejecting'
    );

    // Products added to DRAFT/PENDING_VERIFICATION/REJECTED store stay hidden & unorderable
    const [prodARes, prodBRes] = await Promise.all([
      storeAId
        ? httpReq('/api/products', {
            method: 'POST',
            cookie: ownerCookie,
            body: {
              storeId: storeAId,
              name: `Water Pump A ${tag}`,
              categoryId: 'hardware',
              categoryName: 'Hardware',
              price: 400,
              stock: 5,
            },
          })
        : Promise.resolve({ status: 0, data: {} }),
      storeBId
        ? httpReq('/api/products', {
            method: 'POST',
            cookie: ownerCookie,
            body: {
              storeId: storeBId,
              name: `Blocked Pipe B ${tag}`,
              categoryId: 'hardware',
              categoryName: 'Hardware',
              price: 150,
              stock: 5,
            },
          })
        : Promise.resolve({ status: 0, data: {} }),
    ]);
    const prodAId = prodARes.data?.product?._id || '';
    const prodBId = prodBRes.data?.product?._id || '';
    if (prodAId) createdProductIds.push(prodAId);
    if (prodBId) createdProductIds.push(prodBId);

    const rejectNoReason = storeBId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId: storeBId, status: 'REJECTED' },
        })
      : { status: 0 };
    assert(rejectNoReason.status === 400, 'Rejecting a shop requires an explicit reason (400)');

    // Workflow: Admin1 puts Store A UNDER_REVIEW -> ADDITIONAL_INFORMATION_REQUIRED -> Owner responds -> Admin1 VERIFIES Store A, REJECTS Store B
    const subRev = subA.data?.shop?.reviewVersion ?? 0;
    const toUnderReview = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId: storeAId, status: 'UNDER_REVIEW', expectedReviewVersion: subRev },
        })
      : { status: 0, data: {} };

    // Optimistic concurrency: Admin2 still holds subRev and tries overwriting -> 409 Conflict!
    const staleOverwrite = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin2Cookie,
          body: {
            shopId: storeAId,
            status: 'REJECTED',
            reason: 'Stale decision',
            expectedReviewVersion: subRev,
          },
        })
      : { status: 0 };
    assert(
      toUnderReview.status === 200 && staleOverwrite.status === 409,
      'Concurrent admin decision with stale reviewVersion is blocked (409 Conflict)'
    );

    const reqMoreInfo = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: {
            shopId: storeAId,
            status: 'ADDITIONAL_INFORMATION_REQUIRED',
            reason: 'Please confirm opening hours',
            expectedReviewVersion: toUnderReview.data?.shop?.reviewVersion,
          },
        })
      : { status: 0 };
    const ownerRespond = storeAId
      ? await httpReq(`/api/business/stores/${storeAId}/submit`, {
          method: 'POST',
          cookie: ownerCookie,
          body: { consentAccepted: true, responseNote: 'Confirmed 8am-9pm' },
        })
      : { status: 0, data: {} };
    const approveA = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: {
            shopId: storeAId,
            status: 'VERIFIED',
            reason: 'Store A verified',
            expectedReviewVersion: ownerRespond.data?.shop?.reviewVersion,
          },
        })
      : { status: 0, data: {} };
    const rejectB = storeBId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId: storeBId, status: 'REJECTED', reason: 'Incomplete shopfront details' },
        })
      : { status: 0, data: {} };

    assert(
      reqMoreInfo.status === 200 &&
        ownerRespond.status === 200 &&
        approveA.status === 200 &&
        approveA.data?.shop?.verificationStatus === 'VERIFIED' &&
        rejectB.status === 200 &&
        rejectB.data?.shop?.verificationStatus === 'REJECTED',
      'Full lifecycle UNDER_REVIEW -> ADDITIONAL_INFORMATION_REQUIRED -> resubmit -> VERIFIED works and independent Store B rejection holds'
    );

    // Notifications and Audit Logs generated for decisions
    const [ownerNotifs, auditLogs] = await Promise.all([
      ownerId ? NotificationModel.find({ userId: ownerId }).lean() : Promise.resolve([]),
      storeAId ? AdminActionModel.find({ targetId: storeAId }).lean() : Promise.resolve([]),
    ]);
    assert(
      ownerNotifs.length >= 3 && auditLogs.some((l: any) => l.action === 'SHOP_VERIFICATION_VERIFIED'),
      'Verification decisions generate shop owner notifications and append-only audit logs'
    );

    // Rejected Store B cannot appear publicly or receive orders
    const rejectedCheckout = prodBId
      ? await httpReq('/api/checkout', {
          method: 'POST',
          cookie: custCookie,
          body: {
            deliveryLocation: makeLoc('Town A', 12.972, 77.595),
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            items: [{ productId: prodBId, quantity: 1 }],
          },
        })
      : { status: 0 };
    assert(rejectedCheckout.status === 400, 'Rejected stores cannot receive customer orders (400)');

    // ------------------------------------------------------------------
    // 3. MANUAL CONTACT VERIFICATION & STAGED SENSITIVE CHANGES
    // ------------------------------------------------------------------
    console.log('\n[3] Manual Contact Verification & Staged Pending Changes:');

    const nonAdminContactVerify = storeAId
      ? await httpReq(`/api/admin/shops/${storeAId}/verify-contact`, {
          method: 'POST',
          cookie: ownerCookie,
          body: { method: 'PHONE_CALL' },
        })
      : { status: 0 };
    const contactVerifyRes = storeAId
      ? await httpReq(`/api/admin/shops/${storeAId}/verify-contact`, {
          method: 'POST',
          cookie: admin1Cookie,
          body: {
            method: 'PHONE_CALL',
            note: 'Called owner and confirmed store landline',
            expectedReviewVersion: approveA.data?.shop?.reviewVersion,
          },
        })
      : { status: 0, data: {} };
    assert(
      nonAdminContactVerify.status === 403 &&
        contactVerifyRes.status === 200 &&
        contactVerifyRes.data?.shop?.contactVerified === true &&
        contactVerifyRes.data?.shop?.contactVerificationMethod === 'PHONE_CALL',
      'Admin manual phone contact verification records verifier ID, timestamp, and method'
    );

    // Owner submits sensitive change on VERIFIED Store A -> saved to pendingChanges; live name stays Store A Primary!
    const stagedEditRes = storeAId
      ? await httpReq(`/api/business/stores/${storeAId}`, {
          method: 'PUT',
          cookie: ownerCookie,
          body: {
            businessName: `Store A Renamed Proposed ${tag}`,
            address: '99 New Address, Town A',
          },
        })
      : { status: 0, data: {} };
    const pubAfterStaged = storeAId ? await httpReq(`/api/shops/${storeAId}`) : { data: {} };
    assert(
      stagedEditRes.status === 200 &&
        stagedEditRes.data?.shop?.pendingChanges?.status === 'PENDING_REVIEW' &&
        pubAfterStaged.data?.shop?.businessName === `Store A Primary ${tag}`,
      'Sensitive edits on verified store stage into pendingChanges while approved live details remain active'
    );

    // Admin rejects pendingChanges -> approved businessName stays untouched
    const rejectChangesRes = storeAId
      ? await httpReq(`/api/admin/shops/${storeAId}/pending-changes`, {
          method: 'POST',
          cookie: admin1Cookie,
          body: { decision: 'REJECT', reason: 'Unverified new street address' },
        })
      : { status: 0, data: {} };
    assert(
      rejectChangesRes.status === 200 &&
        rejectChangesRes.data?.shop?.businessName === `Store A Primary ${tag}` &&
        rejectChangesRes.data?.shop?.pendingChanges == null,
      'Rejecting staged profile changes preserves approved shop details'
    );

    // Re-submit sensitive change & Admin approves -> live name updates cleanly!
    if (storeAId) {
      await httpReq(`/api/business/stores/${storeAId}`, {
        method: 'PUT',
        cookie: ownerCookie,
        body: { businessName: `Store A Approved NewName ${tag}` },
      });
    }
    const approveChangesRes = storeAId
      ? await httpReq(`/api/admin/shops/${storeAId}/pending-changes`, {
          method: 'POST',
          cookie: admin1Cookie,
          body: { decision: 'APPROVE', reason: 'Verified updated signage' },
        })
      : { status: 0, data: {} };
    assert(
      approveChangesRes.status === 200 &&
        approveChangesRes.data?.shop?.businessName === `Store A Approved NewName ${tag}` &&
        approveChangesRes.data?.shop?.pendingChanges == null,
      'Approving staged profile changes promotes proposed details to live store'
    );

    // ------------------------------------------------------------------
    // 4. REPORT THIS SHOP, SUSPENSION & ACTIVE ORDER FLAGGING
    // ------------------------------------------------------------------
    console.log('\n[4] Customer Report This Shop & Suspension Preservation:');

    const anonReport = storeAId
      ? await httpReq('/api/reports', {
          method: 'POST',
          body: { shopId: storeAId, category: 'FAKE_SHOP', description: 'Anonymous spam test report' },
        })
      : { status: 0 };
    const validReport = storeAId
      ? await httpReq('/api/reports', {
          method: 'POST',
          cookie: custCookie,
          body: {
            shopId: storeAId,
            category: 'MISLEADING_LISTING',
            description: 'Product weight listed in description mismatches label.',
          },
        })
      : { status: 0, data: {} };
    const dupReport = storeAId
      ? await httpReq('/api/reports', {
          method: 'POST',
          cookie: custCookie,
          body: {
            shopId: storeAId,
            category: 'MISLEADING_LISTING',
            description: 'Second duplicate report by same user for same store.',
          },
        })
      : { status: 0 };
    const adminReportsRes = await httpReq('/api/admin/reports', { cookie: admin1Cookie });
    const shopStillVerified = storeAId ? await httpReq(`/api/shops/${storeAId}`) : { data: {} };
    assert(
      anonReport.status === 401 &&
        validReport.status === 200 &&
        dupReport.status === 409 &&
        (adminReportsRes.data?.reports || []).some((r: any) => r.shopId === storeAId) &&
        shopStillVerified.data?.shop?.verificationStatus === 'VERIFIED',
      'Report This Shop requires login, deduplicates per user+shop, lands in admin queue, and never auto-suspends'
    );

    // Place valid order on Store A before suspending -> verify suspension blocks new orders, keeps old order, and reinstate requires reason!
    const preSuspOrder = prodAId
      ? await httpReq('/api/checkout', {
          method: 'POST',
          cookie: custCookie,
          body: {
            deliveryLocation: makeLoc('Town A', 12.972, 77.595),
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            items: [{ productId: prodAId, quantity: 1 }],
          },
        })
      : { status: 0, data: {} };
    const orderId = preSuspOrder.data?.orders?.[0]?._id || '';
    if (orderId) createdOrderIds.push(orderId);

    const suspendNoReason = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId: storeAId, status: 'SUSPENDED' },
        })
      : { status: 0 };
    const suspendOk = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId: storeAId, status: 'SUSPENDED', reason: 'Temporary quality audit hold' },
        })
      : { status: 0, data: {} };
    const postSuspCheckout = prodAId
      ? await httpReq('/api/checkout', {
          method: 'POST',
          cookie: custCookie,
          body: {
            deliveryLocation: makeLoc('Town A', 12.972, 77.595),
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            items: [{ productId: prodAId, quantity: 1 }],
          },
        })
      : { status: 0 };
    const preservedOrder = orderId ? await OrderModel.findById(orderId).lean() : null;
    const restoreNoReason = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId: storeAId, status: 'VERIFIED' },
        })
      : { status: 0 };
    const restoreOk = storeAId
      ? await httpReq('/api/admin/verify-shop', {
          method: 'POST',
          cookie: admin1Cookie,
          body: { shopId: storeAId, status: 'VERIFIED', reason: 'Audit cleared by supervisor' },
        })
      : { status: 0, data: {} };
    assert(
      suspendNoReason.status === 400 &&
        suspendOk.status === 200 &&
        (suspendOk.data?.flaggedActiveOrders ?? 0) >= 1 &&
        postSuspCheckout.status === 400 &&
        Boolean(preservedOrder) &&
        restoreNoReason.status === 400 &&
        restoreOk.status === 200 &&
        restoreOk.data?.shop?.verificationStatus === 'VERIFIED',
      'Shop suspension & restoration require reasons, block new orders, and preserve/flag active orders'
    );

    // ------------------------------------------------------------------
    // 5. PRIVATE EVIDENCE ACCESS & S3/LOCAL STORAGE ADAPTER
    // ------------------------------------------------------------------
    console.log('\n[5] Private Evidence Access & S3-Compatible Adapter:');

    const privForm = new FormData();
    privForm.append('storeId', storeAId);
    privForm.append('visibility', 'private');
    privForm.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'evidence.png');
    const privUploadRes = storeAId
      ? await httpReq('/api/uploads', { method: 'POST', cookie: ownerCookie, rawBody: privForm })
      : { status: 0, data: {} };
    const privUrl = privUploadRes.data?.url || '';
    if (privUrl) {
      const fn = privUrl.split('/').pop();
      if (fn) uploadedPaths.push(path.join(process.cwd(), 'storage', 'uploads', fn));
    }

    const anonFetchPriv = privUrl ? await httpReq(privUrl) : { status: 0 };
    const foreignFetchPriv = privUrl ? await httpReq(privUrl, { cookie: custCookie }) : { status: 0 };
    const adminFetchPriv = privUrl ? await httpReq(privUrl, { cookie: admin1Cookie }) : { status: 0 };
    assert(
      privUploadRes.status === 200 &&
        anonFetchPriv.status === 401 &&
        foreignFetchPriv.status === 403 &&
        adminFetchPriv.status === 200,
      'Private verification evidence rejects public/customer callers while permitting owner and admin'
    );

    // Verify S3 adapter against local HTTP S3 mock server AND fail-closed behavior in unconfigured production
    const prevEnv = { ...process.env };
    let failedClosedLocal = false;
    let failedClosedS3 = false;
    let s3RoundTripOk = false;
    try {
      (process.env as any).NODE_ENV = 'production';
      delete process.env.ALLOW_LOCAL_UPLOADS;
      delete process.env.ALLOW_HTTP_LOCAL;
      process.env.STORAGE_DRIVER = 'local';
      try {
        await storeUploadedImage(Buffer.from('89504e470d0a1a0a0000000d', 'hex'), 'png', 'public');
      } catch {
        failedClosedLocal = true;
      }

      process.env.STORAGE_DRIVER = 's3';
      delete process.env.STORAGE_S3_ACCESS_KEY_ID;
      try {
        await storeUploadedImage(Buffer.from('89504e470d0a1a0a0000000d', 'hex'), 'png', 'public');
      } catch {
        failedClosedS3 = true;
      }

      process.env.STORAGE_S3_ENDPOINT = `http://127.0.0.1:${s3Port}`;
      process.env.STORAGE_S3_REGION = 'auto';
      process.env.STORAGE_S3_BUCKET_PUBLIC = 'wb-public';
      process.env.STORAGE_S3_BUCKET_PRIVATE = 'wb-private';
      process.env.STORAGE_S3_ACCESS_KEY_ID = 'mockaccesskey';
      process.env.STORAGE_S3_SECRET_ACCESS_KEY = 'mocksecretkey';
      process.env.STORAGE_S3_FORCE_PATH_STYLE = 'true';
      const saved = await storeUploadedImage(
        Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
        'png',
        'private'
      );
      const fetched = await fetchStoredImage(saved.filename, 'private', saved.storageKey);
      s3RoundTripOk =
        saved.storageMode === 'S3_COMPATIBLE' && Boolean(fetched && fetched.length > 0);
    } finally {
      Object.keys(process.env).forEach((k) => {
        if (!(k in prevEnv)) delete process.env[k];
      });
      Object.assign(process.env, prevEnv);
    }
    assert(
      failedClosedLocal && failedClosedS3 && s3RoundTripOk && s3Objects.size === 1,
      'S3/R2 adapter uploads & fetches private/public objects via SigV4 and fails closed in unconfigured prod'
    );

    // ------------------------------------------------------------------
    // 6. MIGRATION 003-verification-lifecycle.ts
    // ------------------------------------------------------------------
    console.log('\n[6] Idempotent Migration 003 (Verification Lifecycle):');

    const migShopsCol = mongoose.connection.collection('mig003_shops_test');
    await migShopsCol.deleteMany({});
    await migShopsCol.insertMany([
      {
        _id: new mongoose.Types.ObjectId(),
        businessName: 'Legacy Pending Store',
        verificationStatus: 'PENDING',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        businessName: 'Legacy Verified Store',
        verificationStatus: 'VERIFIED',
      },
    ]);

    const m3Dry = execFileSync(
      'npx',
      ['tsx', 'scripts/migrations/003-verification-lifecycle.ts', '--shops-col', 'mig003_shops_test'],
      { env: process.env, encoding: 'utf8', shell: true }
    );
    const m3Apply1 = execFileSync(
      'npx',
      [
        'tsx',
        'scripts/migrations/003-verification-lifecycle.ts',
        '--apply',
        '--shops-col',
        'mig003_shops_test',
      ],
      { env: process.env, encoding: 'utf8', shell: true }
    );
    const m3Apply2 = execFileSync(
      'npx',
      [
        'tsx',
        'scripts/migrations/003-verification-lifecycle.ts',
        '--apply',
        '--shops-col',
        'mig003_shops_test',
      ],
      { env: process.env, encoding: 'utf8', shell: true }
    );

    const migDocs = await migShopsCol.find({}).toArray();
    await migShopsCol.drop().catch(() => {});

    const legPending = migDocs.find((d: any) => d.businessName === 'Legacy Pending Store');
    const legVerified = migDocs.find((d: any) => d.businessName === 'Legacy Verified Store');
    assert(
      m3Dry.includes('MODE=DRY_RUN') &&
        m3Apply1.includes('MODIFIED_SHOPS=2') &&
        m3Apply2.includes('MODIFIED_SHOPS=0') &&
        legPending?.verificationStatus === 'PENDING_VERIFICATION' &&
        legVerified?.verificationStatus === 'VERIFIED' &&
        legPending?.reviewVersion === 0 &&
        legPending?.pendingChanges === null,
      'Migration 003 dry-run safe, normalizes PENDING -> PENDING_VERIFICATION without auto-approving, and is idempotent'
    );
  } finally {
    serverProc.kill();
    s3MockServer.close();
    for (const p of uploadedPaths) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    if (createdOrderIds.length > 0) await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    if (createdProductIds.length > 0) await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    if (createdShopIds.length > 0) {
      await ProblemReportModel.deleteMany({ shopId: { $in: createdShopIds } });
      await mongoose.connection
        .collection('adminactions')
        .deleteMany({ targetId: { $in: createdShopIds } })
        .catch(() => {});
      await ShopModel.deleteMany({ _id: { $in: createdShopIds } });
    }
    if (createdUserIds.length > 0) {
      await mongoose.connection
        .collection('consentrecords')
        .deleteMany({ userId: { $in: createdUserIds } })
        .catch(() => {});
      await NotificationModel.deleteMany({ userId: { $in: createdUserIds } });
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    await mongoose.disconnect();
  }

  console.log('\n================================================================');
  console.log(`PHASE 4 STAGE A SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal Phase 4 Stage A test error:', err);
  process.exit(1);
});
