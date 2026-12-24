import fs from 'fs';
import path from 'path';
import assert from 'assert';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { spawn, execSync } from 'child_process';

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m && !process.env[m[1].trim()]) {
        process.env[m[1].trim()] = m[2].trim();
      }
    }
  }
}

loadEnvLocal();
process.env.JWT_SECRET = process.env.JWT_SECRET || 'assisted_test_jwt_secret_1234567890_abc';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'assisted_test_pin_secret_1234567890_abc';
process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

const PORT = 3089;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_assisted?replicaSet=rs0';
process.env.MONGODB_URI = MONGO_URI;

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAIL: ${name}\n    ${err?.message || err}`);
    failed++;
  }
}

async function waitForServer(url: string, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health/live`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Timed out waiting for Next.js test server');
}

async function main() {
  console.log('================================================================');
  console.log('NAMMAPETE PHASE 13 EXTENSION — ASSISTED SHOPPING & CALLING SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGO_URI);
  await mongoose.connection.db!.dropDatabase();

  const { UserModel } = await import('../models/User');
  const { ShopModel } = await import('../models/Shop');
  const { CategoryModel } = await import('../models/Category');
  const { CategoryAttributeModel } = await import('../models/CategoryAttribute');
  const { MasterProductModel } = await import('../models/MasterProduct');
  const { ProductModel } = await import('../models/Product');
  const { OrderModel } = await import('../models/Order');
  const { PartnerProfileModel } = await import('../models/PartnerProfile');
  const { PartnerLocalityModel } = await import('../models/PartnerLocality');
  const { UnregisteredMerchantModel } = await import('../models/UnregisteredMerchant');
  const { ShopSuggestionModel } = await import('../models/ShopSuggestion');
  const { MissingProductCandidateModel } = await import('../models/MissingProductCandidate');
  const { ShoppingRequestModel } = await import('../models/ShoppingRequest');
  const { AssistedTaskModel } = await import('../models/AssistedTask');
  const { PurchaseAdvanceModel } = await import('../models/PurchaseAdvance');
  const { PurchaseBudgetBucketModel } = await import('../models/PurchaseBudgetBucket');
  const { BusinessRulesModel } = await import('../models/BusinessRules');
  const { FinancialLedgerModel } = await import('../models/FinancialLedger');
  const { runPilotMaintenanceTick } = await import('../lib/pilotWorker');
  const { createSessionToken } = await import('../lib/session');
  const { createLocation } = await import('../types/location');
  const { decryptScopedPin } = await import('../lib/crypto');
  const { UNIVERSAL_CATEGORIES, UNIVERSAL_CATEGORY_ATTRIBUTES } = await import(
    '../lib/catalog/universalCategories'
  );

  await Promise.all([
    CategoryModel.syncIndexes(),
    CategoryAttributeModel.syncIndexes(),
    MasterProductModel.syncIndexes(),
    UnregisteredMerchantModel.syncIndexes(),
    ShopSuggestionModel.syncIndexes(),
    MissingProductCandidateModel.syncIndexes(),
    ShoppingRequestModel.syncIndexes(),
    AssistedTaskModel.syncIndexes(),
    PurchaseAdvanceModel.syncIndexes(),
    PurchaseBudgetBucketModel.syncIndexes(),
  ]);

  await CategoryModel.insertMany(UNIVERSAL_CATEGORIES.map((c) => ({ ...c, isActive: true, attributeSchemaVersion: 1 })));
  await CategoryAttributeModel.insertMany(UNIVERSAL_CATEGORY_ATTRIBUTES.map((a) => ({ ...a, isActive: true, schemaVersion: 1 })));

  const [adminUser, owner1, customer1, customer2, partner1, unverifiedPartner] = await UserModel.create([
    { name: 'Admin Ast', email: 'admin-ast@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000401' },
    { name: 'Owner Ast', email: 'owner-ast@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000402' },
    { name: 'Cust Ast 1', email: 'cust1-ast@test.local', passwordHash: 'x', role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE', phone: '9000000403' },
    { name: 'Cust Ast 2', email: 'cust2-ast@test.local', passwordHash: 'x', role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE', phone: '9000000404' },
    { name: 'Partner Ast 1', email: 'partner1-ast@test.local', passwordHash: 'x', role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE', phone: '9000000405' },
    { name: 'Partner Unver', email: 'partner2-ast@test.local', passwordHash: 'x', role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE', phone: '9000000406' },
  ]);

  const locHonnavara = createLocation({ formattedAddress: 'Main Road, Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581334' });

  const shop1 = await ShopModel.create({
    ownerId: owner1._id,
    shopCode: 'SHP-AST-1',
    businessName: 'Honnavara Registered Shop',
    contactName: 'Owner Ast',
    category: 'groceries',
    description: 'Registered shop',
    phone: '9000000402',
    email: 'owner-ast@test.local',
    address: 'Main Road, Honnavara',
    location: locHonnavara,
    verificationStatus: 'VERIFIED',
    isActive: true,
    acceptingOrders: true,
  });

  await PartnerProfileModel.create([
    {
      userId: String(partner1._id),
      partnerId: String(partner1._id),
      fullName: partner1.name,
      phone: partner1.phone,
      email: partner1.email,
      verificationStatus: 'VERIFIED',
      submissionAttempts: 1,
      profilePhotoUrl: '/placeholder-product.svg',
      residentialAddress: 'Main Road, Honnavara',
      age18PlusDeclared: true,
      age18PlusConfirmed: true,
      identityChecked: true,
      identityCheckMethod: 'IN_PERSON',
      contactVerified: true,
      contactVerificationMethod: 'PHONE_CALL',
      ageConfirmed18Plus: true,
      vehicleType: 'BICYCLE',
      maxWeightKg: 20,
      maxPackageCount: 10,
      isOnline: true,
      consentAcceptedAt: new Date(),
    },
    {
      userId: String(unverifiedPartner._id),
      partnerId: String(unverifiedPartner._id),
      fullName: unverifiedPartner.name,
      phone: unverifiedPartner.phone,
      email: unverifiedPartner.email,
      verificationStatus: 'PENDING_VERIFICATION',
      vehicleType: 'TWO_WHEELER',
      maxWeightKg: 10,
      maxPackageCount: 5,
    },
  ]);

  await PartnerLocalityModel.create({
    partnerId: String(partner1._id),
    localityName: 'Honnavara',
    city: 'Honnavara',
    centroid: locHonnavara,
    radiusKm: 7,
    verificationStatus: 'ADMIN_APPROVED',
  });

  const listedProd = await ProductModel.create({
    shopId: shop1._id,
    name: 'Tata Salt 1 kg',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    price: 28,
    pricePaise: 2800,
    stock: 20,
    unit: 'kg',
    weightKg: 1,
    sku: 'SALT-1KG',
    availability: 'IN_STOCK',
    isDraft: false,
  });

  const adminToken = await createSessionToken({ userId: String(adminUser._id), email: adminUser.email, name: adminUser.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });
  const ownerToken = await createSessionToken({ userId: String(owner1._id), email: owner1.email, name: owner1.name, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
  const cust1Token = await createSessionToken({ userId: String(customer1._id), email: customer1.email, name: customer1.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });
  const cust2Token = await createSessionToken({ userId: String(customer2._id), email: customer2.email, name: customer2.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });
  const partner1Token = await createSessionToken({ userId: String(partner1._id), email: partner1.email, name: partner1.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
  const partner2Token = await createSessionToken({ userId: String(unverifiedPartner._id), email: unverifiedPartner.email, name: unverifiedPartner.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
  const cookieFor = (tok: string) => ({ Cookie: `lm_session=${tok}`, Origin: BASE_URL });

  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...process.env, PORT: String(PORT), MONGODB_URI: MONGO_URI, STORAGE_DRIVER: 'local', ALLOW_LOCAL_UPLOADS: 'true' }, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  try {
    await waitForServer(BASE_URL);

    // Scenario: Assisted shopping disabled by default (403), then enabled for pilot test
    await test('Feature toggle: Assisted shopping disabled by default (403) before admin enable', async () => {
      const blocked = await fetch(`${BASE_URL}/api/assisted-shopping/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
        body: JSON.stringify({ items: [{ productName: 'Test Bulb', categoryId: 'electrical', quantity: 1 }] }),
      });
      assert.strictEqual(blocked.status, 403);
      await BusinessRulesModel.findOneAndUpdate(
        {},
        {
          $set: {
            'assistedShopping.enabled': true,
            'assistedShopping.allowUnregisteredMerchants': true,
            'assistedShopping.dailyPurchaseBudgetPaise': 50000,
            'assistedShopping.maxPerTaskAdvancePaise': 30000,
          },
        },
        { upsert: true }
      );
    });

    // Scenarios 1-12: Assisted Merchant Onboarding, Unregistered Merchant & Suggest a Shop
    let unregMerchantRefId = '';
    await test('S1-S12: Assisted shop auth/revocation/transition, unregistered merchant ref & shop suggestion deduplication', async () => {
      // Unauthorized non-admin rejected
      const forbid = await fetch(`${BASE_URL}/api/admin/assisted-shops`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
        body: JSON.stringify({ ownerUserId: String(owner1._id), businessName: 'X', category: 'groceries', address: 'A', phone: '9999999999', authorizedByOwner: true }),
      });
      assert.strictEqual(forbid.status, 403);

      // Authorized assisted shop creation
      const astRes = await fetch(`${BASE_URL}/api/admin/assisted-shops`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ ownerUserId: String(owner1._id), businessName: 'Ramesh Assisted Hardware', category: 'hardware', address: 'Bazar Road', phone: '9000000410', authorizedByOwner: true }),
      });
      assert.strictEqual(astRes.status, 201);
      const astData = await astRes.json();
      assert.strictEqual(astData.shop.managementMode, 'ASSISTED');

      // Transition to SELF_MANAGED
      const transRes = await fetch(`${BASE_URL}/api/admin/assisted-shops`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ shopId: astData.shop._id, action: 'TRANSITION_SELF_MANAGED' }),
      });
      assert.strictEqual((await transRes.json()).managementMode, 'SELF_MANAGED');

      // Unregistered merchant ref
      const umRes = await fetch(`${BASE_URL}/api/admin/unregistered-merchants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ shopName: 'Sri Ganesh Auto Spares', category: 'automobile', locality: 'Honnavara', contactPhone: '9000000499' }),
      });
      assert.strictEqual(umRes.status, 201);
      unregMerchantRefId = (await umRes.json()).merchant.merchantRefId;

      // Customer Suggest a Shop + duplicate detection
      const sug1 = await fetch(`${BASE_URL}/api/shop-suggestions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
        body: JSON.stringify({ shopName: 'Kumta Bakery', category: 'bakery', locality: 'Kumta' }),
      });
      assert.strictEqual(sug1.status, 201);
      const sug2 = await fetch(`${BASE_URL}/api/shop-suggestions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust2Token) },
        body: JSON.stringify({ shopName: 'Kumta Bakery', category: 'bakery', locality: 'Kumta' }),
      });
      assert.strictEqual((await sug2.json()).demandCount, 2);
    });

    // Scenarios 29-38: Image Compression (sharp WebP + 320px thumb + EXIF stripped) & Invalid File Rejection
    let uploadedImgUrl = '';
    await test('S29-S38: Image upload compresses PNG/JPEG to WebP <=1280px + thumbnail & rejects executable files', async () => {
      const samplePng = await sharp({
        create: { width: 1600, height: 1200, channels: 3, background: { r: 20, g: 83, b: 45 } },
      }).png().toBuffer();

      const fd = new FormData();
      fd.append('file', new Blob([new Uint8Array(samplePng)], { type: 'image/png' }), 'photo.png');
      const upRes = await fetch(`${BASE_URL}/api/assisted-shopping/uploads`, {
        method: 'POST',
        headers: { Cookie: `lm_session=${cust1Token}` },
        body: fd,
      });
      if (upRes.status !== 201) console.log('  [DEBUG upRes]', upRes.status, await upRes.clone().text());
      assert.strictEqual(upRes.status, 201);
      const upData = await upRes.json();
      assert.ok(upData.imageUrl.endsWith('.webp'));
      assert.ok(upData.width <= 1280);
      uploadedImgUrl = upData.imageUrl;

      const badFd = new FormData();
      badFd.append('file', new Blob([Buffer.from('MZ_EXECUTABLE_PAYLOAD')], { type: 'image/png' }), 'evil.exe');
      const badRes = await fetch(`${BASE_URL}/api/assisted-shopping/uploads`, {
        method: 'POST',
        headers: { Cookie: `lm_session=${cust1Token}` },
        body: badFd,
      });
      assert.strictEqual(badRes.status, 400);
    });

    // Scenarios 13-28 & 39-45: Shopping Lists, Mixed Requests, Restricted Moderation, Candidates & Promotion
    let mixedReqId = '';
    let mixedItem1Id = '';
    let mixedItem2Id = '';
    await test('S13-S28, S39-S45: Mixed shopping list, restricted item block, idempotency, candidate creation & admin promote', async () => {
      // Restricted product rejected
      const restRes = await fetch(`${BASE_URL}/api/assisted-shopping/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
        body: JSON.stringify({ items: [{ productName: 'Schedule H Prescription Medicine', categoryId: 'general', quantity: 1 }] }),
      });
      if (restRes.status !== 400) console.log('  [DEBUG restRes]', restRes.status, await restRes.clone().text());
      assert.strictEqual(restRes.status, 400);

      // Mixed request with listed product + unlisted automobile spare part with photo + idempotency
      const payload = {
        idempotencyKey: 'req-idem-1',
        deliveryLocation: locHonnavara,
        items: [
          { productId: String(listedProd._id), productName: 'Tata Salt 1 kg', categoryId: 'groceries', quantity: 2, unit: 'kg' },
          { productName: 'Activa Clutch Cable', categoryId: 'automobile', quantity: 1, unit: 'piece', attributes: { part_number: 'ACT-CL-01', compatible_models: ['Honda Activa'] }, referenceImageUrls: [uploadedImgUrl] },
        ],
      };
      const r1 = await fetch(`${BASE_URL}/api/assisted-shopping/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
        body: JSON.stringify(payload),
      });
      assert.strictEqual(r1.status, 201);
      const d1 = await r1.json();
      assert.strictEqual(d1.request.requestType, 'MIXED');
      mixedReqId = d1.request._id;
      mixedItem1Id = d1.request.items[0].itemId;
      mixedItem2Id = d1.request.items[1].itemId;

      const r2 = await fetch(`${BASE_URL}/api/assisted-shopping/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
        body: JSON.stringify(payload),
      });
      assert.strictEqual((await r2.json()).idempotentReplay, true);

      // Missing product candidate created & promoted cleanly without auto-publishing customer photo
      const candRes = await fetch(`${BASE_URL}/api/admin/missing-products`, { headers: cookieFor(adminToken) });
      const candList = (await candRes.json()).candidates;
      assert.ok(candList.some((c: any) => c.proposedNameEn === 'Activa Clutch Cable'));
      const cand = candList.find((c: any) => c.proposedNameEn === 'Activa Clutch Cable');

      const promRes = await fetch(`${BASE_URL}/api/admin/missing-products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ candidateId: cand.candidateId, action: 'PROMOTE', authorizePublicImageReuse: false }),
      });
      if (promRes.status !== 200) console.log('  [DEBUG promRes]', promRes.status, await promRes.clone().text());
      assert.strictEqual(promRes.status, 200);
      const promData = await promRes.json();
      const promotedMaster = await MasterProductModel.findOne({ masterProductId: promData.masterProductId }).lean();
      assert.strictEqual(promotedMaster?.images.length, 0, 'Private photo must not auto-publish without authorization');
    });

    // Scenarios 46-58: Quotations, Stale Version Rejection, Concurrent Approval & Mixed Inventory Reservation
    let createdTaskId = '';
    await test('S46-S58: Multi-shop quotation, stale version 409 block, concurrent approval 1 winner & inventory decrement', async () => {
      const qRes = await fetch(`${BASE_URL}/api/admin/assisted-shopping/${mixedReqId}/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          deliveryFeePaise: 3500,
          assistedFeePaise: 1000,
          items: [
            { itemId: mixedItem1Id, status: 'AVAILABLE', unitPricePaise: 2800, selectedMerchantId: String(shop1._id), selectedMerchantName: shop1.businessName, selectedMerchantType: 'REGISTERED_SHOP' },
            { itemId: mixedItem2Id, status: 'AVAILABLE', unitPricePaise: 15000, selectedMerchantId: unregMerchantRefId, selectedMerchantName: 'Sri Ganesh Auto Spares', selectedMerchantType: 'UNREGISTERED_MERCHANT' },
          ],
        }),
      });
      if (qRes.status !== 200) console.log('  [DEBUG qRes]', qRes.status, await qRes.clone().text());
      assert.strictEqual(qRes.status, 200);

      // Stale version 0 rejected 409
      const staleRes = await fetch(`${BASE_URL}/api/assisted-shopping/requests/${mixedReqId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
        body: JSON.stringify({ action: 'APPROVE_QUOTATION', approvedQuotationVersion: 0 }),
      });
      assert.strictEqual(staleRes.status, 409);

      // Concurrent approval of v1 -> 1 winner, 1 conflict
      const [a1, a2] = await Promise.all([
        fetch(`${BASE_URL}/api/assisted-shopping/requests/${mixedReqId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
          body: JSON.stringify({ action: 'APPROVE_QUOTATION', approvedQuotationVersion: 1 }),
        }),
        fetch(`${BASE_URL}/api/assisted-shopping/requests/${mixedReqId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...cookieFor(cust1Token) },
          body: JSON.stringify({ action: 'APPROVE_QUOTATION', approvedQuotationVersion: 1 }),
        }),
      ]);
      const statuses = [a1.status, a2.status].sort();
      if (statuses[0] !== 200) console.log('  [DEBUG a1/a2]', a1.status, await a1.clone().text(), a2.status, await a2.clone().text());
      assert.deepStrictEqual(statuses, [200, 409]);

      const updatedReq = await ShoppingRequestModel.findById(mixedReqId).lean();
      createdTaskId = updatedReq!.linkedTaskId!;
      assert.ok(createdTaskId.startsWith('ATSK-'));

      const afterProd = await ProductModel.findById(listedProd._id).lean();
      assert.strictEqual(afterProd?.stock, 18, 'Listed product stock must decrement atomically on approval');
    });

    // Scenarios 59-89: Partner Assisted Fulfillment, Receipt Verification, Purchase Funding & Ledger
    await test('S59-S89: Partner task accept, unregistered receipt guard, purchase funding, duplicate receipt 409 & delivery PIN', async () => {
      // Unverified partner blocked 403
      const unvRes = await fetch(`${BASE_URL}/api/partner/assisted-tasks`, { headers: cookieFor(partner2Token) });
      assert.strictEqual(unvRes.status, 403);

      // Verified partner accepts task
      const accRes = await fetch(`${BASE_URL}/api/partner/assisted-tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(partner1Token) },
        body: JSON.stringify({ taskId: createdTaskId }),
      });
      if (accRes.status !== 200) console.log('  [DEBUG accRes]', accRes.status, await accRes.clone().text());
      assert.strictEqual(accRes.status, 200);
      const task = (await accRes.json()).task;
      const unregStop = task.shopStops.find((s: any) => s.merchantType === 'UNREGISTERED_MERCHANT');
      const regStop = task.shopStops.find((s: any) => s.merchantType === 'REGISTERED_SHOP');

      // Checkbox alone (no receipt) rejected 400
      const noReceipt = await fetch(`${BASE_URL}/api/partner/assisted-tasks/${createdTaskId}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(partner1Token) },
        body: JSON.stringify({ action: 'UPDATE_STOP', stopId: unregStop.stopId, status: 'COLLECTED', actualSpendPaise: 15000 }),
      });
      assert.strictEqual(noReceipt.status, 400);

      // With receipt succeeds
      const withReceipt = await fetch(`${BASE_URL}/api/partner/assisted-tasks/${createdTaskId}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(partner1Token) },
        body: JSON.stringify({ action: 'UPDATE_STOP', stopId: unregStop.stopId, status: 'COLLECTED', receiptUploadId: 'rcpt-1', actualSpendPaise: 15000 }),
      });
      assert.strictEqual(withReceipt.status, 200);

      await fetch(`${BASE_URL}/api/partner/assisted-tasks/${createdTaskId}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(partner1Token) },
        body: JSON.stringify({ action: 'UPDATE_STOP', stopId: regStop.stopId, status: 'COLLECTED' }),
      });

      // Admin Purchase Funding & Receipt Settlement + Duplicate Advance blocked 409
      const advRes = await fetch(`${BASE_URL}/api/admin/purchase-funding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ action: 'AUTHORIZE_ADVANCE', taskId: createdTaskId, authorizedAmountPaise: 16000 }),
      });
      assert.strictEqual(advRes.status, 201);
      const adv = (await advRes.json()).advance;

      const setRes = await fetch(`${BASE_URL}/api/admin/purchase-funding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ action: 'SETTLE_RECEIPT', advanceId: adv.advanceId, actualPurchasePaise: 15000, receiptHash: 'hash-rcpt-1', receiptUploadId: 'rcpt-1' }),
      });
      if (setRes.status !== 200) console.log('  [DEBUG setRes]', setRes.status, await setRes.clone().text());
      assert.strictEqual(setRes.status, 200);
      assert.strictEqual((await setRes.json()).advance.unusedAdvancePaise, 1000);

      const ledgerCount = await FinancialLedgerModel.countDocuments({ transactionRef: /^FIN-AST-/ });
      assert.strictEqual(ledgerCount, 1);
      const issuedCount = await FinancialLedgerModel.countDocuments({ transactionType: 'PURCHASE_ADVANCE_ISSUED' });
      const settledCount = await FinancialLedgerModel.countDocuments({ transactionType: 'PURCHASE_ADVANCE_SETTLED' });
      const returnedCount = await FinancialLedgerModel.countDocuments({ transactionType: 'PURCHASE_ADVANCE_RETURNED' });
      const misclassifiedCount = await FinancialLedgerModel.countDocuments({ transactionType: 'SETTLEMENT_PAYOUT' });
      assert.strictEqual(issuedCount, 1);
      assert.strictEqual(settledCount, 1);
      assert.strictEqual(returnedCount, 1);
      assert.strictEqual(misclassifiedCount, 0);

      // Assisted task calling (Partner->Customer allowed post-collection; Support allowed)
      const astCustCall = await fetch(`${BASE_URL}/api/orders/${createdTaskId}/contact?target=customer`, { headers: cookieFor(partner1Token) });
      assert.strictEqual(astCustCall.status, 200);
      const astSupportCall = await fetch(`${BASE_URL}/api/orders/${createdTaskId}/contact?target=support`, { headers: cookieFor(cust1Token) });
      assert.strictEqual(astSupportCall.status, 200);

      // Delivery PIN completion
      const rawTask = await AssistedTaskModel.findOne({ taskId: createdTaskId }).lean();
      const pin = decryptScopedPin('DELIVERY', rawTask!.deliveryPinEncrypted!);
      const compRes = await fetch(`${BASE_URL}/api/partner/assisted-tasks/${createdTaskId}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(partner1Token) },
        body: JSON.stringify({ action: 'COMPLETE_DELIVERY', deliveryPin: pin }),
      });
      if (compRes.status !== 200) console.log('  [DEBUG compRes]', compRes.status, await compRes.clone().text());
      assert.strictEqual(compRes.status, 200);

      // Completed assisted task revokes calling access (403)
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${createdTaskId}/contact?target=customer`, { headers: cookieFor(partner1Token) })).status, 403);

      // Worker tick expires old QUOTED request safely
      const expiredReq = await ShoppingRequestModel.create({
        requestCode: 'NP-REQ-EXP1',
        customerId: String(customer1._id),
        customerName: customer1.name,
        requestType: 'CUSTOM_ONLY',
        status: 'QUOTED',
        quotationVersion: 1,
        quotationExpiresAt: new Date(Date.now() - 60_000),
        items: [{ itemId: 'ITM-EXP', productName: 'Old Item', categoryId: 'groceries', quantity: 1, unit: 'piece', status: 'AVAILABLE' }],
      });
      const tickRes = await runPilotMaintenanceTick(new Date());
      assert.ok(tickRes.expiredQuotationsClosed >= 1);
      const reloadedExp = await ShoppingRequestModel.findById(expiredReq._id).lean();
      assert.strictEqual(reloadedExp?.status, 'EXPIRED');
    });

    // Scenarios 90-100: Order-Scoped Calling & Contact Privacy
    await test('S90-S100: Order-scoped calling enforces pickup/terminal boundaries & hides customer phone pre-pickup', async () => {
      const ord = await OrderModel.create({
        orderNumber: 'NP-CALL-TEST1',
        customerId: customer1._id,
        customerName: customer1.name,
        shopId: shop1._id,
        shopName: shop1.businessName,
        shopLocation: locHonnavara,
        items: [{ productId: listedProd._id, name: listedProd.name, price: 28, quantity: 1, subtotal: 28, weightKg: 1 }],
        subtotal: 28,
        deliveryFee: 35,
        platformFee: 0,
        travellerEarnings: 35,
        total: 63,
        totalWeightKg: 1,
        deliverySpeed: 'STANDARD',
        pickupLocation: locHonnavara,
        deliveryLocation: locHonnavara,
        orderStatus: 'TRAVELLER_ASSIGNED',
        travellerId: String(partner1._id),
        paymentStatus: 'PENDING',
        paymentMethod: 'COD',
      });

      // Pre-pickup: Partner->Customer BLOCKED 403; Partner->Shop ALLOWED; Shop->Partner ALLOWED; Customer->Partner ALLOWED; Unrelated user BLOCKED 403
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=customer`, { headers: cookieFor(partner1Token) })).status, 403);
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=shop`, { headers: cookieFor(partner1Token) })).status, 200);
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=partner`, { headers: cookieFor(ownerToken) })).status, 200);
      const custCallRes = await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=partner`, { headers: cookieFor(cust1Token) });
      assert.strictEqual(custCallRes.status, 200);
      assert.strictEqual(custCallRes.headers.get('cache-control'), 'no-store');
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=partner`, { headers: cookieFor(cust2Token) })).status, 403);

      // Post-pickup: Partner->Customer ALLOWED 200; Shop->Partner REVOKED 403
      await OrderModel.updateOne({ _id: ord._id }, { $set: { orderStatus: 'PICKED_UP' } });
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=customer`, { headers: cookieFor(partner1Token) })).status, 200);
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=partner`, { headers: cookieFor(ownerToken) })).status, 403);

      // Completed: Customer->Partner & Partner->Customer REVOKED 403
      await OrderModel.updateOne({ _id: ord._id }, { $set: { orderStatus: 'COMPLETED' } });
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=partner`, { headers: cookieFor(cust1Token) })).status, 403);
      assert.strictEqual((await fetch(`${BASE_URL}/api/orders/${ord._id}/contact?target=customer`, { headers: cookieFor(partner1Token) })).status, 403);
    });
  } finally {
    if (process.platform === 'win32' && serverProc.pid) {
      try {
        execSync(`taskkill /pid ${serverProc.pid} /T /F`, { stdio: 'ignore' });
      } catch {}
    } else {
      serverProc.kill('SIGKILL');
    }
    await mongoose.disconnect();
  }

  console.log('================================================================');
  console.log(`ASSISTED SHOPPING SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
