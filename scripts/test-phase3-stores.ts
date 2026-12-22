/**
 * Phase 3 Failing-First HTTP, Multi-Store Ownership, Spoofing, Upload, Role-Application & Migration Test Suite.
 */
import { spawn, ChildProcess, execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { createSessionToken } from '../lib/session';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { KYCVerificationModel } from '../models/KYCVerification';
import { createLocation } from '../types/location';

const PORT = 3096;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';
const TEST_JWT_SECRET =
  process.env.JWT_SECRET ||
  'waybasket-phase3-test-secret-minimum-64-characters-long-1234567890';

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
    headers?: Record<string, string>;
    rawBody?: BodyInit;
  } = {}
) {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method: opts.method || 'GET',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.headers || {}),
    },
    body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const contentType = res.headers.get('content-type') || '';
  let data: any = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => ({}));
  } else {
    const ab = await res.arrayBuffer().catch(() => new ArrayBuffer(0));
    data = Buffer.from(ab);
  }
  return {
    status: res.status,
    data,
    headers: res.headers,
    setCookie: res.headers.get('set-cookie'),
  };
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
  throw new Error('Test server did not become ready in time');
}

// 1x1 transparent PNG binary magic bytes + header
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 3 MULTI-STORE, SPOOFING, UPLOAD & ROLE-APPLY SUITE');
  console.log('================================================================');

  process.env.JWT_SECRET = TEST_JWT_SECRET;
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
        JWT_SECRET: TEST_JWT_SECRET,
        PIN_SECRET: 'waybasket-phase3-pin-secret-minimum-64-characters-long-xyz9876',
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
      district: 'Sample District',
      state: 'Sample State',
      postalCode: '560001',
    });

  try {
    await waitForServerReady();
    console.log(`\nServer ready at ${BASE_URL}\n`);

    // ------------------------------------------------------------------
    // 1. MULTI-STORE OWNERSHIP & INDEPENDENT VERIFICATION
    // ------------------------------------------------------------------
    console.log('[1] Multi-Store Registration & Independent Verification:');

    const adminUser = await UserModel.create({
      name: 'P3 Admin',
      email: `p3admin_${tag}@test.local`,
      passwordHash: await hashPassword('AdminPass123!'),
      phone: '+91 9000000333',
      role: 'ADMIN',
      activeRole: 'ADMIN',
      roles: ['ADMIN'],
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    createdUserIds.push(adminUser._id.toString());

    const adminLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: adminUser.email, password: 'AdminPass123!' },
    });
    const adminCookie = extractCookie(adminLogin.setCookie);

    const ownerAReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Owner A',
        email: `ownera_${tag}@test.local`,
        password: 'Password123!',
        phone: '+91 9111111101',
        role: 'SHOP',
        consentAccepted: true,
      },
    });
    let ownerACookie = extractCookie(ownerAReg.setCookie);
    const ownerAId = ownerAReg.data?.user?.userId;
    if (ownerAId) createdUserIds.push(ownerAId);

    const ownerBReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Owner B',
        email: `ownerb_${tag}@test.local`,
        password: 'Password123!',
        phone: '+91 9111111102',
        role: 'SHOP',
        consentAccepted: true,
      },
    });
    const ownerBCookie = extractCookie(ownerBReg.setCookie);
    const ownerBId = ownerBReg.data?.user?.userId;
    if (ownerBId) createdUserIds.push(ownerBId);

    const customerReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Buyer One',
        email: `buyer_${tag}@test.local`,
        password: 'Password123!',
        phone: '+91 9111111103',
        role: 'CUSTOMER',
        consentAccepted: true,
      },
    });
    const customerCookie = extractCookie(customerReg.setCookie);
    if (customerReg.data?.user?.userId) createdUserIds.push(customerReg.data.user.userId);

    const partnerReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Partner One',
        email: `partner_${tag}@test.local`,
        password: 'Password123!',
        phone: '+91 9111111104',
        role: 'TRAVELLER',
        consentAccepted: true,
      },
    });
    const partnerCookie = extractCookie(partnerReg.setCookie);
    if (partnerReg.data?.user?.userId) createdUserIds.push(partnerReg.data.user.userId);

    // Owner A registers Store A and Store B
    const storeARes = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerACookie,
      body: {
        businessName: `Store Alpha ${tag}`,
        contactName: 'Owner A',
        phone: '+91 9111111101',
        email: `ownera_${tag}@test.local`,
        category: 'Grocery & Essentials',
        address: '10 Main Road, Town Alpha',
        location: makeLoc('Town Alpha', 12.9716, 77.5946),
        verificationStatus: 'VERIFIED', // spoofed attempt must be ignored
      },
    });
    const storeAId = storeARes.data?.shop?._id || '';
    if (storeAId) createdShopIds.push(storeAId);

    const storeBRes = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerACookie,
      body: {
        businessName: `Store Beta ${tag}`,
        contactName: 'Owner A',
        phone: '+91 9111111101',
        email: `ownera_${tag}@test.local`,
        category: 'Hardware & Tools',
        address: '20 Market Lane, Town Beta',
        location: makeLoc('Town Beta', 12.9816, 77.6046),
      },
    });
    const storeBId = storeBRes.data?.shop?._id || '';
    if (storeBId) createdShopIds.push(storeBId);

    assert(
      storeARes.status === 200 &&
        storeBRes.status === 200 &&
        storeAId !== '' &&
        storeBId !== '' &&
        storeAId !== storeBId,
      'One business owner can register two independent stores'
    );
    assert(
      storeARes.data?.shop?.verificationStatus === 'DRAFT' &&
        storeBRes.data?.shop?.verificationStatus === 'DRAFT',
      'Both newly created stores start in DRAFT verification regardless of payload spoofing'
    );

    // Owner B creates Store C
    const storeCRes = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerBCookie,
      body: {
        businessName: `OwnerB Store C ${tag}`,
        contactName: 'Owner B',
        phone: '+91 9111111102',
        email: `ownerb_${tag}@test.local`,
        category: 'Bakery',
        address: '99 Cross St, Town Gamma',
        location: makeLoc('Town Gamma', 12.99, 77.61),
      },
    });
    const storeCId = storeCRes.data?.shop?._id || '';
    if (storeCId) createdShopIds.push(storeCId);

    // Admin verifies Store A ONLY
    const verifyA = await httpReq('/api/admin/verify-shop', {
      method: 'POST',
      cookie: adminCookie,
      body: { shopId: storeAId, status: 'VERIFIED', note: 'Approved Store A only' },
    });
    const checkB = await httpReq(`/api/shops/${storeBId}`, { cookie: ownerACookie });
    assert(
      verifyA.status === 200 &&
        verifyA.data?.shop?.verificationStatus === 'VERIFIED' &&
        checkB.data?.shop?.verificationStatus === 'DRAFT',
      'Approving Store A does not automatically approve Store B'
    );

    // Add Store A product, Store B (pending) product, Store C product
    const prodARes = await httpReq('/api/products', {
      method: 'POST',
      cookie: ownerACookie,
      body: {
        storeId: storeAId,
        name: `Alpha Water Pump ${tag}`,
        categoryId: 'hardware',
        categoryName: 'Hardware',
        price: 500,
        stock: 10,
        unit: 'piece',
        weightKg: 2,
      },
    });
    const prodAId = prodARes.data?.product?._id || '';
    if (prodAId) createdProductIds.push(prodAId);

    const prodBRes = await httpReq('/api/products', {
      method: 'POST',
      cookie: ownerACookie,
      body: {
        storeId: storeBId,
        name: `Beta Valve ${tag}`,
        categoryId: 'hardware',
        categoryName: 'Hardware',
        price: 250,
        stock: 8,
        unit: 'piece',
        weightKg: 0.5,
      },
    });
    const prodBId = prodBRes.data?.product?._id || '';
    if (prodBId) createdProductIds.push(prodBId);

    const prodCRes = await httpReq('/api/products', {
      method: 'POST',
      cookie: ownerBCookie,
      body: {
        storeId: storeCId,
        name: `OwnerB Secret Cake ${tag}`,
        categoryId: 'bakery',
        categoryName: 'Bakery',
        price: 180,
        stock: 5,
        unit: 'loaf',
        weightKg: 0.5,
      },
    });
    const prodCId = prodCRes.data?.product?._id || '';
    if (prodCId) createdProductIds.push(prodCId);

    const publicShopsRes = await httpReq('/api/shops');
    const publicShopIds = (publicShopsRes.data?.shops || []).map((s: any) => s._id);
    assert(
      publicShopIds.includes(storeAId) && !publicShopIds.includes(storeBId),
      'Pending Store B remains hidden from public shop discovery while Verified Store A appears'
    );

    const pendingCheckout = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: customerCookie,
      body: {
        deliveryLocation: makeLoc('Town Beta', 12.982, 77.605),
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodBId, quantity: 1 }],
      },
    });
    assert(
      pendingCheckout.status === 400,
      'Products belonging to pending Store B cannot be purchased (400)'
    );

    // ------------------------------------------------------------------
    // 2. CROSS-OWNER ISOLATION & STORE SPOOFING (BODY, QUERY, HEADER)
    // ------------------------------------------------------------------
    console.log('\n[2] Store Isolation, Switching & Multi-Vector Spoofing Defense:');

    const dashA = await httpReq(`/api/business/dashboard?storeId=${storeAId}`, {
      cookie: ownerACookie,
    });
    const dashB = await httpReq(`/api/business/dashboard?storeId=${storeBId}`, {
      cookie: ownerACookie,
    });
    const dashAProdNames = (dashA.data?.products || []).map((p: any) => p.name);
    const dashBProdNames = (dashB.data?.products || []).map((p: any) => p.name);
    assert(
      dashA.status === 200 &&
        dashB.status === 200 &&
        dashA.data?.shop?._id === storeAId &&
        dashB.data?.shop?._id === storeBId &&
        dashAProdNames.includes(`Alpha Water Pump ${tag}`) &&
        !dashAProdNames.includes(`Beta Valve ${tag}`) &&
        dashBProdNames.includes(`Beta Valve ${tag}`) &&
        !dashBProdNames.includes(`Alpha Water Pump ${tag}`),
      'Store switching displays only the selected store data and stats'
    );

    // Owner A tries to access/edit Owner B Store C
    const crossReadC = await httpReq(`/api/business/stores/${storeCId}`, { cookie: ownerACookie });
    const crossEditC = await httpReq(`/api/business/stores/${storeCId}`, {
      method: 'PUT',
      cookie: ownerACookie,
      body: { description: 'Hacked C' },
    });
    const crossEditProdC = await httpReq(`/api/products/${prodCId}`, {
      method: 'PUT',
      cookie: ownerACookie,
      body: { price: 1 },
    });
    assert(
      crossReadC.status === 403 && crossEditC.status === 403 && crossEditProdC.status === 403,
      'Owner A cannot access or modify Owner B store or products (403)'
    );

    // Spoof storeId across query, header, and body on every business endpoint
    const spoofChecks = await Promise.all([
      httpReq(`/api/business/dashboard?storeId=${storeCId}`, { cookie: ownerACookie }),
      httpReq('/api/business/dashboard', {
        cookie: ownerACookie,
        headers: { 'x-store-id': storeCId },
      }),
      httpReq('/api/business/stores', {
        method: 'POST',
        cookie: ownerACookie,
        headers: { 'x-store-id': storeCId },
        body: {
          businessName: 'Spoof Header Shop',
          contactName: 'Owner A',
          phone: '+91 9111111101',
          email: `ownera_${tag}@test.local`,
          category: 'Bakery',
          address: 'Spoof Rd',
          location: makeLoc('Town Alpha', 12.97, 77.59),
        },
      }),
      httpReq('/api/products', {
        method: 'POST',
        cookie: ownerACookie,
        body: {
          storeId: storeCId,
          name: 'Spoof Body Prod',
          categoryId: 'bakery',
          categoryName: 'Bakery',
          price: 50,
          stock: 2,
        },
      }),
      httpReq(`/api/products?storeId=${storeCId}`, {
        method: 'POST',
        cookie: ownerACookie,
        body: {
          storeId: storeAId,
          name: 'Conflicting Query Spoof',
          categoryId: 'bakery',
          categoryName: 'Bakery',
          price: 50,
          stock: 2,
        },
      }),
      httpReq(`/api/orders?storeId=${storeCId}`, { cookie: ownerACookie }),
      httpReq('/api/orders', {
        cookie: ownerACookie,
        headers: { 'x-store-id': storeCId },
      }),
    ]);
    assert(
      spoofChecks.every((r) => r.status === 403 || r.status === 400),
      'Spoofed storeId in query string, header, or body is rejected across all business endpoints'
    );

    const invalidStoreIdRes = await httpReq('/api/business/dashboard?storeId=invalid-id-999', {
      cookie: ownerACookie,
    });
    assert(
      invalidStoreIdRes.status === 400 || invalidStoreIdRes.status === 403 || invalidStoreIdRes.status === 404,
      'Manipulated / invalid storeId format is strictly rejected'
    );

    // Non-business roles blocked from business APIs
    const custBiz = await httpReq('/api/business/stores', { cookie: customerCookie });
    const partBiz = await httpReq('/api/business/stores', { cookie: partnerCookie });
    assert(
      custBiz.status === 403 && partBiz.status === 403,
      'Customer and Commuter accounts cannot call business management APIs (403)'
    );

    // Old JWT containing legacy shopId must not break or elevate access to Store C
    const oldSessionToken = await createSessionToken({
      userId: ownerAId,
      name: 'Owner A',
      email: `ownera_${tag}@test.local`,
      role: 'SHOP',
      activeRole: 'SHOP',
      roles: ['SHOP'],
      status: 'ACTIVE',
      shopId: storeCId, // stale / foreign legacy shopId inside JWT!
      tokenVersion: 0,
    });
    const oldJwtCookie = `lm_session=${oldSessionToken}`;
    const oldJwtOwnDash = await httpReq('/api/business/dashboard', { cookie: oldJwtCookie });
    const oldJwtReadC = await httpReq(`/api/business/stores/${storeCId}`, { cookie: oldJwtCookie });
    assert(
      oldJwtOwnDash.status === 200 &&
        oldJwtOwnDash.data?.shop?._id !== storeCId &&
        oldJwtReadC.status === 403,
      'Old session JWT carrying legacy/foreign shopId keeps working for own stores without elevating access'
    );

    // ------------------------------------------------------------------
    // 3. VERIFIED FIELD LOCKS, HISTORICAL ARCHIVING, SUSPENSION & PRIVACY
    // ------------------------------------------------------------------
    console.log('\n[3] Verified Sensitive Locks, Historical Archive & Order Privacy:');

    // In Phase 4 Stage A, sensitive edits on VERIFIED stores are staged into pendingChanges (200) without overwriting live businessName
    const sensitiveEditAttempt = await httpReq(`/api/business/stores/${storeAId}`, {
      method: 'PUT',
      cookie: ownerACookie,
      body: { businessName: 'Renamed Verified Bypass' },
    });
    const nonSensitiveEdit = await httpReq(`/api/business/stores/${storeAId}`, {
      method: 'PUT',
      cookie: ownerACookie,
      body: { openingTime: '07:30', description: 'Updated valid hours' },
    });
    assert(
      sensitiveEditAttempt.status === 200 &&
        sensitiveEditAttempt.data?.shop?.businessName === `Store Alpha ${tag}` &&
        sensitiveEditAttempt.data?.shop?.pendingChanges?.status === 'PENDING_REVIEW' &&
        nonSensitiveEdit.status === 200,
      'Sensitive verified-store changes are staged in pendingChanges while live businessName stays protected and hours update'
    );

    // Buyer places order on Verified Store A
    const orderRes = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: customerCookie,
      body: {
        deliveryLocation: createLocation({
          formattedAddress: 'Flat 404 Secret Villa, Exact St, Town Alpha',
          latitude: 12.972,
          longitude: 77.595,
          city: 'Town Alpha',
          landmark: 'Behind Private Gate',
        }),
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodAId, quantity: 1 }],
      },
    });
    const orderId = orderRes.data?.orders?.[0]?._id || '';
    if (orderId) createdOrderIds.push(orderId);
    assert(orderRes.status === 200 && orderId !== '', 'Customer checkout against Verified Store A succeeds');

    // Shop fetches order -> must exclude phone, exact address, OTP
    const shopOrdersRes = await httpReq(`/api/orders?storeId=${storeAId}`, { cookie: ownerACookie });
    const shopOrder = (shopOrdersRes.data?.orders || []).find((o: any) => o._id === orderId);
    assert(
      Boolean(shopOrder) &&
        shopOrder.customerPhone === undefined &&
        shopOrder.deliveryOtp === undefined &&
        !shopOrder.deliveryLocation?.formattedAddress &&
        shopOrder.deliveryLocation?.city === 'Town Alpha',
      'Shop-facing order DTO hides customer phone, exact address, and OTP while keeping locality'
    );

    // Deleting product referenced by historical order archives instead of physical delete
    const delProdARes = await httpReq(`/api/products/${prodAId}`, {
      method: 'DELETE',
      cookie: ownerACookie,
    });
    const prodAAfterDel = prodAId ? await ProductModel.findById(prodAId).lean() : null;
    assert(
      delProdARes.status === 200 &&
        Boolean(prodAAfterDel) &&
        (prodAAfterDel as any).isArchived === true,
      'Product referenced in historical orders is archived safely instead of physical deletion'
    );

    // Suspended owner & suspended store checks
    await httpReq('/api/admin/users', {
      method: 'PUT',
      cookie: adminCookie,
      body: { userId: ownerAId, status: 'SUSPENDED' },
    });
    const suspendedCreate = await httpReq('/api/business/stores', {
      method: 'POST',
      cookie: ownerACookie,
      body: {
        businessName: 'Blocked While Suspended',
        contactName: 'Owner A',
        phone: '+91 9111111101',
        email: `ownera_${tag}@test.local`,
        category: 'Bakery',
        address: 'Suspended St',
        location: makeLoc('Town Alpha', 12.97, 77.59),
      },
    });
    assert(
      suspendedCreate.status === 401 || suspendedCreate.status === 403,
      'Suspended owner is immediately blocked from creating or modifying stores'
    );
    await httpReq('/api/admin/users', {
      method: 'PUT',
      cookie: adminCookie,
      body: { userId: ownerAId, status: 'ACTIVE' },
    });

    // Re-login after unsuspend & test suspended store checkout rejection
    const ownerARelogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: `ownera_${tag}@test.local`, password: 'Password123!' },
    });
    ownerACookie = extractCookie(ownerARelogin.setCookie);
    const adminVerifyC = await httpReq('/api/admin/verify-shop', {
      method: 'POST',
      cookie: adminCookie,
      body: { shopId: storeCId, status: 'VERIFIED' },
    });
    await httpReq('/api/admin/verify-shop', {
      method: 'POST',
      cookie: adminCookie,
      body: { shopId: storeCId, status: 'SUSPENDED', reason: 'Test suspend compliance check' },
    });
    const suspendedStoreCheckout = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: customerCookie,
      body: {
        deliveryLocation: makeLoc('Town Gamma', 12.99, 77.61),
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        items: [{ productId: prodCId, quantity: 1 }],
      },
    });
    assert(
      adminVerifyC.status === 200 && suspendedStoreCheckout.status === 400,
      'Suspended stores cannot receive new customer orders (400)'
    );

    // ------------------------------------------------------------------
    // 4. SAFE IMAGE UPLOAD VALIDATION
    // ------------------------------------------------------------------
    console.log('\n[4] Image Upload Security (Magic Bytes, Size, Ownership):');

    const badExtForm = new FormData();
    badExtForm.append('storeId', storeBId);
    badExtForm.append('file', new Blob(['<?php echo "pwn"; ?>'], { type: 'image/png' }), 'evil.png');
    const badMagicRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: ownerACookie,
      rawBody: badExtForm,
    });

    const bigForm = new FormData();
    bigForm.append('storeId', storeBId);
    bigForm.append(
      'file',
      new Blob([Buffer.concat([VALID_PNG_BYTES, Buffer.alloc(3 * 1024 * 1024)])], {
        type: 'image/png',
      }),
      'huge.png'
    );
    const bigRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: ownerACookie,
      rawBody: bigForm,
    });

    const foreignUploadForm = new FormData();
    foreignUploadForm.append('storeId', storeCId);
    foreignUploadForm.append(
      'file',
      new Blob([VALID_PNG_BYTES], { type: 'image/png' }),
      'foreign.png'
    );
    const foreignUploadRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: ownerACookie,
      rawBody: foreignUploadForm,
    });

    const validForm = new FormData();
    validForm.append('storeId', storeBId);
    validForm.append(
      'file',
      new Blob([VALID_PNG_BYTES], { type: 'image/png' }),
      '../../etc/passwd.png'
    );
    const validUploadRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: ownerACookie,
      rawBody: validForm,
    });

    const uploadedUrl: string = validUploadRes.data?.url || '';
    if (uploadedUrl) {
      const filename = uploadedUrl.split('/').pop() || '';
      if (filename) uploadedPaths.push(path.join(process.cwd(), 'storage', 'uploads', filename));
    }

    assert(
      badMagicRes.status === 400 &&
        (bigRes.status === 413 || bigRes.status === 400) &&
        foreignUploadRes.status === 403 &&
        validUploadRes.status === 200 &&
        /^\/api\/uploads\/[a-f0-9]{32}\.png$/.test(uploadedUrl),
      'Image upload enforces real PNG/JPEG/WebP magic bytes, size cap, ownership, and random filenames'
    );

    if (uploadedUrl) {
      const fetchUploaded = await httpReq(uploadedUrl);
      assert(
        fetchUploaded.status === 200 &&
          fetchUploaded.headers.get('x-content-type-options') === 'nosniff' &&
          fetchUploaded.headers.get('content-type') === 'image/png',
        'Uploaded images serve safely from non-executable route with nosniff header'
      );
    } else {
      assert(false, 'Uploaded images serve safely from non-executable route with nosniff header');
    }

    // ------------------------------------------------------------------
    // 5. CUSTOMER ROLE APPLICATIONS (BECOME SHOP OWNER / PARTNER)
    // ------------------------------------------------------------------
    console.log('\n[5] Role Applications (Become Shop Owner / Delivery Partner):');

    const applicantReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Applicant Customer',
        email: `applicant_${tag}@test.local`,
        password: 'Password123!',
        phone: '+91 9111111199',
        role: 'CUSTOMER',
        consentAccepted: true,
      },
    });
    const applicantCookie = extractCookie(applicantReg.setCookie);
    const applicantId = applicantReg.data?.user?.userId;
    if (applicantId) createdUserIds.push(applicantId);

    // Attempt ADMIN escalation via apply-role
    const adminApplyRes = await httpReq('/api/auth/apply-role', {
      method: 'POST',
      cookie: applicantCookie,
      body: { applicationType: 'ADMIN', grantRole: 'ADMIN' },
    });
    assert(adminApplyRes.status === 403 || adminApplyRes.status === 400, 'Applying never grants ADMIN');

    // Apply Become Shop Owner -> creates pending store + adds SHOP role
    const shopApplyRes = await httpReq('/api/auth/apply-role', {
      method: 'POST',
      cookie: applicantCookie,
      body: {
        applicationType: 'SHOP_OWNER',
        consentAccepted: true,
        verificationStatus: 'VERIFIED', // must be ignored
        businessName: `Applicant Kirana ${tag}`,
        contactName: 'Applicant Customer',
        phone: '+91 9111111199',
        email: `applicant_${tag}@test.local`,
        category: 'Grocery & Essentials',
        address: '1 Corner St, Town Delta',
        location: makeLoc('Town Delta', 12.95, 77.58),
      },
    });
    const shopApplyCookie = extractCookie(shopApplyRes.setCookie) || applicantCookie;
    const appliedShopId = shopApplyRes.data?.shop?._id || '';
    if (appliedShopId) createdShopIds.push(appliedShopId);
    assert(
      shopApplyRes.status === 200 &&
        shopApplyRes.data?.shop?.verificationStatus === 'DRAFT' &&
        Array.isArray(shopApplyRes.data?.user?.roles) &&
        shopApplyRes.data.user.roles.includes('SHOP') &&
        !shopApplyRes.data.user.roles.includes('ADMIN'),
      'Become Shop Owner adds SHOP role and creates store strictly in DRAFT status'
    );

    // Apply Become Delivery Partner -> adds TRAVELLER role with KYC PENDING (blocked on pool)
    const partnerApplyRes = await httpReq('/api/auth/apply-role', {
      method: 'POST',
      cookie: shopApplyCookie,
      body: {
        applicationType: 'DELIVERY_PARTNER',
        consentAccepted: true,
        status: 'VERIFIED', // must be ignored
        localityName: 'Town Delta Center',
        city: 'Town Delta',
        latitude: 12.95,
        longitude: 77.58,
        radiusKm: 5,
      },
    });
    const partnerApplyCookie = extractCookie(partnerApplyRes.setCookie) || shopApplyCookie;
    const blockedPoolRes = await httpReq('/api/traveller/route-pools', {
      method: 'POST',
      cookie: partnerApplyCookie,
      body: { tripId: '000000000000000000000000', orderIds: [] },
    });
    assert(
      partnerApplyRes.status === 200 &&
        partnerApplyRes.data?.user?.roles?.includes('TRAVELLER') &&
        partnerApplyRes.data?.user?.isKycVerified === false &&
        blockedPoolRes.status === 403,
      'Become Delivery Partner adds TRAVELLER in PENDING verification and blocks route pooling until admin approves'
    );

    // ------------------------------------------------------------------
    // 6. SAFE IDEMPOTENT MULTI-STORE MIGRATION 002
    // ------------------------------------------------------------------
    console.log('\n[6] Safe Idempotent Multi-Store Ownership Migration 002:');

    const migUsersCol = mongoose.connection.collection('mig002_users_test');
    const migShopsCol = mongoose.connection.collection('mig002_shops_test');
    await migUsersCol.deleteMany({});
    await migShopsCol.deleteMany({});

    const ownerUid = new mongoose.Types.ObjectId();
    const otherUid = new mongoose.Types.ObjectId();
    const shopValidId = new mongoose.Types.ObjectId();
    const shopConflictId = new mongoose.Types.ObjectId();
    const shopOrphanId = new mongoose.Types.ObjectId();

    await migUsersCol.insertMany([
      {
        _id: ownerUid,
        name: 'Legacy Owner',
        email: `migowner_${tag}@test.local`,
        passwordHash: '$2a$10$hashpreserved',
        role: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        roles: ['CUSTOMER'],
        status: 'ACTIVE',
        shopId: shopValidId.toString(),
      },
      {
        _id: otherUid,
        name: 'Conflicting User',
        email: `migconf_${tag}@test.local`,
        passwordHash: '$2a$10$hash2preserved',
        role: 'SHOP',
        activeRole: 'SHOP',
        roles: ['SHOP'],
        status: 'ACTIVE',
        shopId: shopValidId.toString(), // conflict: shopValid belongs to ownerUid
      },
    ]);
    await migShopsCol.insertMany([
      {
        _id: shopValidId,
        ownerId: ownerUid.toString(),
        businessName: 'Valid Migrated Shop',
        verificationStatus: 'VERIFIED',
      },
      {
        _id: shopConflictId,
        ownerId: ownerUid.toString(),
        businessName: 'Second Owner Shop',
        verificationStatus: 'PENDING',
      },
      {
        _id: shopOrphanId,
        ownerId: new mongoose.Types.ObjectId().toString(), // orphan!
        businessName: 'Orphaned Store',
        verificationStatus: 'PENDING',
      },
    ]);

    const dryOut = execFileSync(
      'npx',
      [
        'tsx',
        'scripts/migrations/002-multi-store-ownership.ts',
        '--users-col',
        'mig002_users_test',
        '--shops-col',
        'mig002_shops_test',
      ],
      { env: process.env, encoding: 'utf8', shell: true }
    );
    const beforeUser = await migUsersCol.findOne({ _id: ownerUid });
    assert(
      dryOut.includes('MODE=DRY_RUN') &&
        dryOut.includes('ORPHANED_SHOPS=1') &&
        dryOut.includes('OWNERSHIP_CONFLICTS=1') &&
        !beforeUser?.roles?.includes('SHOP'),
      'Migration 002 dry-run reports orphans and conflicts without mutating documents'
    );

    const apply1 = execFileSync(
      'npx',
      [
        'tsx',
        'scripts/migrations/002-multi-store-ownership.ts',
        '--apply',
        '--users-col',
        'mig002_users_test',
        '--shops-col',
        'mig002_shops_test',
      ],
      { env: process.env, encoding: 'utf8', shell: true }
    );
    const apply2 = execFileSync(
      'npx',
      [
        'tsx',
        'scripts/migrations/002-multi-store-ownership.ts',
        '--apply',
        '--users-col',
        'mig002_users_test',
        '--shops-col',
        'mig002_shops_test',
      ],
      { env: process.env, encoding: 'utf8', shell: true }
    );
    const afterUser = await migUsersCol.findOne({ _id: ownerUid });
    const afterShop = await migShopsCol.findOne({ _id: shopValidId });
    await migUsersCol.drop().catch(() => {});
    await migShopsCol.drop().catch(() => {});

    assert(
      apply1.includes('MODIFIED_USERS=1') &&
        apply2.includes('MODIFIED_USERS=0') &&
        afterUser?.roles?.includes('SHOP') &&
        afterUser?.passwordHash === '$2a$10$hashpreserved' &&
        afterShop?.verificationStatus === 'VERIFIED',
      'Migration 002 preserves existing IDs/passwords/statuses and is idempotent on repeat execution'
    );
  } finally {
    serverProc.kill();
    for (const p of uploadedPaths) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    if (createdOrderIds.length > 0) {
      await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    }
    if (createdProductIds.length > 0) {
      await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    }
    if (createdShopIds.length > 0) {
      await ShopModel.deleteMany({ _id: { $in: createdShopIds } });
    }
    if (createdUserIds.length > 0) {
      await mongoose.connection
        .collection('partnerprofiles')
        .deleteMany({ partnerId: { $in: createdUserIds } })
        .catch(() => {});
      await mongoose.connection
        .collection('partnerlocalities')
        .deleteMany({ partnerId: { $in: createdUserIds } })
        .catch(() => {});
      await KYCVerificationModel.deleteMany({ partnerId: { $in: createdUserIds } });
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    await mongoose.disconnect();
  }

  console.log('\n================================================================');
  console.log(`PHASE 3 TEST SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal Phase 3 test error:', err);
  process.exit(1);
});
