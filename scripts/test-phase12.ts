import fs from 'fs';
import path from 'path';
import assert from 'assert';
import mongoose from 'mongoose';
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
process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase12_test_jwt_secret_1234567890';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'phase12_test_pin_secret_1234567890';
process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

const PORT = 3098;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_phase12?replicaSet=rs0';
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
  console.log('NAMMAPETE PHASE 12 — MASTER CATALOG & RAPID ONBOARDING SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGO_URI);
  await mongoose.connection.db!.dropDatabase();

  const { UserModel } = await import('../models/User');
  const { ShopModel } = await import('../models/Shop');
  const { CategoryModel } = await import('../models/Category');
  const { ProductModel } = await import('../models/Product');
  const { MasterProductModel } = await import('../models/MasterProduct');
  const { ShopTemplateModel } = await import('../models/ShopTemplate');
  const { OrderModel } = await import('../models/Order');
  const { AdminActionModel } = await import('../models/AdminAction');
  const { createSessionToken } = await import('../lib/session');
  const { createLocation } = await import('../types/location');
  const { INITIAL_KARNATAKA_CATALOG, INITIAL_SHOP_TEMPLATES } = await import(
    '../lib/catalog/initialKarnatakaCatalog'
  );
  const { normalizeSearchTerm } = await import('../lib/bilingualSearch');

  await Promise.all([
    MasterProductModel.syncIndexes(),
    ShopTemplateModel.syncIndexes(),
    ProductModel.collection.createIndex(
      { shopId: 1, masterProductId: 1 },
      {
        unique: true,
        partialFilterExpression: {
          masterProductId: { $type: 'string', $gt: '' },
          isArchived: { $eq: false },
        },
        name: 'uniq_shop_master_product',
      }
    ),
  ]);

  // Seed categories, users, 2 verified shops (owner1, owner2) + 1 unverified shop
  await CategoryModel.create([
    { slug: 'groceries', name: 'Groceries & Staples', description: 'Daily staples', iconName: 'ShoppingBag', isActive: true },
    { slug: 'dairy', name: 'Dairy & Bakery', description: 'Dairy', iconName: 'Milk', isActive: true },
    { slug: 'vegetables', name: 'Vegetables & Fruits', description: 'Fresh produce', iconName: 'Leaf', isActive: true },
  ]);

  const [adminUser, owner1, owner2, customerUser] = await UserModel.create([
    { name: 'Admin P12', email: 'admin-p12@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000001' },
    { name: 'Shop Owner 1', email: 'owner1-p12@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000002' },
    { name: 'Shop Owner 2', email: 'owner2-p12@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000003' },
    { name: 'Customer P12', email: 'cust-p12@test.local', passwordHash: 'x', role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE', phone: '9000000004' },
  ]);

  const [shop1, shop2] = await ShopModel.create([
    {
      ownerId: owner1._id,
      shopCode: 'SHP-P12-1',
      businessName: 'Honnavara Kirana Store',
      contactName: 'Shop Owner 1',
      category: 'groceries',
      description: 'Local kirana',
      phone: '9000000002',
      email: 'owner1-p12@test.local',
      address: 'Main Road, Honnavara, Karnataka 581334',
      location: createLocation({ formattedAddress: 'Main Road, Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581334' }),
      verificationStatus: 'VERIFIED',
      isActive: true,
      acceptingOrders: true,
      isOpenNow: true,
    },
    {
      ownerId: owner2._id,
      shopCode: 'SHP-P12-2',
      businessName: 'Gunavante Mart',
      contactName: 'Shop Owner 2',
      category: 'groceries',
      description: 'Village mart',
      phone: '9000000003',
      email: 'owner2-p12@test.local',
      address: 'Temple Road, Gunavante, Karnataka 581342',
      location: createLocation({ formattedAddress: 'Temple Road, Gunavante', latitude: 14.26, longitude: 74.47, city: 'Gunavante', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581342' }),
      verificationStatus: 'VERIFIED',
      isActive: true,
      acceptingOrders: true,
      isOpenNow: true,
    },
  ]);

  const adminToken = await createSessionToken({ userId: String(adminUser._id), email: adminUser.email, name: adminUser.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });
  const owner1Token = await createSessionToken({ userId: String(owner1._id), email: owner1.email, name: owner1.name, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
  const owner2Token = await createSessionToken({ userId: String(owner2._id), email: owner2.email, name: owner2.name, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
  const custToken = await createSessionToken({ userId: String(customerUser._id), email: customerUser.email, name: customerUser.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });

  const cookieFor = (tok: string) => ({ Cookie: `lm_session=${tok}`, Origin: BASE_URL });

  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...process.env, PORT: String(PORT), MONGODB_URI: MONGO_URI }, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  try {
    await waitForServer(BASE_URL);

    // S1-S10: Initial 500-item Karnataka catalog provenance & unit/variant distinction
    await test('S1-S10: Initial 500-item Karnataka catalog distinguishes VERIFIED vs PENDING_REVIEW and variants', async () => {
      assert.ok(INITIAL_KARNATAKA_CATALOG.length >= 500, 'Expected >= 500 initial catalog items');
      for (const item of INITIAL_KARNATAKA_CATALOG) {
        await MasterProductModel.updateOne(
          { masterProductId: item.masterProductId },
          {
            $setOnInsert: {
              ...item,
              normalizedName: normalizeSearchTerm(item.nameEn),
              normalizedBrand: normalizeSearchTerm(item.brand),
              normalizedVariant: normalizeSearchTerm(item.variant),
              normalizedPackageSize: normalizeSearchTerm(item.packageSize),
            },
          },
          { upsert: true }
        );
      }
      for (const tpl of INITIAL_SHOP_TEMPLATES) {
        await ShopTemplateModel.updateOne({ templateId: tpl.templateId }, { $setOnInsert: { ...tpl, isActive: true } }, { upsert: true });
      }
      const verified = await MasterProductModel.countDocuments({ verificationStatus: 'VERIFIED' });
      const pending = await MasterProductModel.countDocuments({ verificationStatus: 'PENDING_REVIEW' });
      assert.ok(verified >= 70 && pending >= 300, `Unexpected counts: verified=${verified}, pending=${pending}`);
      const salt500 = await MasterProductModel.findOne({ nameEn: /Tata Salt.*500 g/i }).lean();
      const salt1kg = await MasterProductModel.findOne({ nameEn: /Tata Salt.*1 kg/i }).lean();
      assert.ok(salt500 && salt1kg && salt500.masterProductId !== salt1kg.masterProductId, '500g and 1kg must remain distinct');
    });

    // S11-S20: Admin Master Catalog CRUD, duplicate barcode/identity 409, and propagation
    let createdMasterId = '';
    await test('S11-S20: Admin Master Catalog create, duplicate 409 rejection, and metadata update', async () => {
      const createRes = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Honnavara Cashew Kernel',
          nameKn: 'ಹೊನ್ನಾವರ ಗೋಡಂಬಿ',
          brand: 'Karavali Farms',
          categoryId: 'groceries',
          categoryName: 'Groceries & Staples',
          variant: 'W320',
          packageSize: '250',
          unit: 'g',
          barcode: '8901234567890',
          verificationStatus: 'VERIFIED',
          transliterationAliases: ['godambi', 'cashew'],
        }),
      });
      assert.strictEqual(createRes.status, 201);
      const createData = await createRes.json();
      createdMasterId = createData.item.masterProductId;

      const dupRes = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Duplicate Cashew',
          categoryId: 'groceries',
          categoryName: 'Groceries & Staples',
          unit: 'g',
          barcode: '8901234567890',
        }),
      });
      assert.strictEqual(dupRes.status, 409, 'Duplicate barcode must return 409');

      // Non-admin blocked
      const forbidRes = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({ nameEn: 'Hack', categoryId: 'groceries', categoryName: 'Groceries', unit: 'kg' }),
      });
      assert.strictEqual(forbidRes.status, 403);
    });

    // S21-S28: Admin CSV preview, import (never auto-VERIFIED), and export
    await test('S21-S28: Admin CSV template download, preview, and non-auto-verified import', async () => {
      const tplRes = await fetch(`${BASE_URL}/api/admin/master-catalog/import?template=1`, { headers: cookieFor(adminToken) });
      assert.strictEqual(tplRes.status, 200);
      const rows = [
        {
          nameEn: 'Test Pepper Pack',
          nameKn: 'ಕಾಳುಮೆಣಸು',
          brand: 'Malnad',
          categoryId: 'groceries',
          categoryName: 'Groceries & Staples',
          subcategory: 'Spices',
          variant: 'Whole',
          packageSize: '100',
          unit: 'g',
          barcode: '8909999000011',
          verifiedMrpPaise: 12000,
          searchAliases: ['pepper'],
          transliterationAliases: ['karimenasu'],
          verificationStatus: 'VERIFIED',
        },
      ];
      const prevRes = await fetch(`${BASE_URL}/api/admin/master-catalog/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ mode: 'preview', rows }),
      });
      assert.strictEqual(prevRes.status, 200);
      const prevData = await prevRes.json();
      assert.strictEqual(prevData.summary.toCreate, 1);

      const impRes = await fetch(`${BASE_URL}/api/admin/master-catalog/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ mode: 'import', rows }),
      });
      assert.strictEqual(impRes.status, 200);
      const imported = await MasterProductModel.findOne({ barcode: '8909999000011' }).lean();
      assert.ok(imported && imported.verificationStatus === 'PENDING_REVIEW', 'CSV import must not auto-verify');
    });

    // S29-S40: Shop Master Catalog browse, bilingual search, draft vs publish, multi-shop independent pricing
    let shop1ProductId = '';
    let shop2ProductId = '';
    await test('S29-S40: Shop selection from Master Catalog (draft vs publish, independent prices, duplicate block, store spoofing blocked)', async () => {
      // Bilingual / transliteration search for 'godambi'
      const searchRes = await fetch(
        `${BASE_URL}/api/business/master-catalog?storeId=${shop1._id}&q=godambi`,
        { headers: cookieFor(owner1Token) }
      );
      assert.strictEqual(searchRes.status, 200);
      const searchData = await searchRes.json();
      assert.ok(searchData.items.some((i: any) => i.masterProductId === createdMasterId));

      // Store spoofing by owner2 on shop1 must fail 403
      const spoofRes = await fetch(
        `${BASE_URL}/api/business/master-catalog?storeId=${shop1._id}`,
        { headers: cookieFor(owner2Token) }
      );
      assert.strictEqual(spoofRes.status, 403);

      // Save as draft without price -> isDraft: true
      const draftRes = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({
          storeId: String(shop1._id),
          mode: 'draft',
          items: [{ masterProductId: createdMasterId }],
        }),
      });
      assert.strictEqual(draftRes.status, 201);
      const draftData = await draftRes.json();
      assert.strictEqual(draftData.products[0].isDraft, true);
      shop1ProductId = draftData.products[0]._id;

      // Draft product must NOT appear in public /api/products or succeed in checkout
      const pubBefore = await fetch(`${BASE_URL}/api/products?q=Cashew`);
      const pubBeforeData = await pubBefore.json();
      assert.ok(!(pubBeforeData.products || []).some((p: any) => p._id === shop1ProductId), 'Draft must be hidden from public');

      const badCheckout = await fetch(`${BASE_URL}/api/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(custToken) },
        body: JSON.stringify({
          items: [{ productId: shop1ProductId, quantity: 1 }],
          deliverySpeed: 'STANDARD',
          paymentMethod: 'COD',
          deliveryAddress: { formattedAddress: 'Honnavara', latitude: 14.28, longitude: 74.44 },
        }),
      });
      assert.strictEqual(badCheckout.status, 400, 'Checkout must reject draft product');

      // Publish shop1 at ₹220 and shop2 at ₹240 independently
      const pub1 = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({
          storeId: String(shop1._id),
          mode: 'publish',
          overwriteExisting: true,
          items: [{ masterProductId: createdMasterId, priceRupees: 220, stock: 15 }],
        }),
      });
      assert.strictEqual(pub1.status, 201);

      const pub2 = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
        body: JSON.stringify({
          storeId: String(shop2._id),
          mode: 'publish',
          items: [{ masterProductId: createdMasterId, priceRupees: 240, stock: 8 }],
        }),
      });
      assert.strictEqual(pub2.status, 201);
      shop2ProductId = (await pub2.json()).products[0]._id;

      // Duplicate without overwriteExisting is skipped
      const dupSkip = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
        body: JSON.stringify({
          storeId: String(shop2._id),
          mode: 'publish',
          items: [{ masterProductId: createdMasterId, priceRupees: 250, stock: 5 }],
        }),
      });
      assert.strictEqual((await dupSkip.json()).skippedDuplicates.length, 1);
    });

    // S41-S50: Cross-shop comparison + Shop price CSV import + Admin metadata propagation preserves price/stock
    await test('S41-S50: Cross-shop comparison, Shop price CSV overwrite guard, and Admin metadata sync preserves price', async () => {
      const offersRes = await fetch(`${BASE_URL}/api/master-products/${createdMasterId}/offers`);
      assert.strictEqual(offersRes.status, 200);
      const offersData = await offersRes.json();
      assert.strictEqual(offersData.offers.length, 2);
      assert.strictEqual(offersData.offers[0].effectivePriceRupees, 220);
      assert.strictEqual(offersData.offers[1].effectivePriceRupees, 240);

      // Shop price CSV preview & overwrite guard
      const priceCsv = `masterProductId,sellingPriceRupees,stock\n${createdMasterId},215,20`;
      const noConfirm = await fetch(`${BASE_URL}/api/business/products/master-prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({ storeId: String(shop1._id), mode: 'import', csvText: priceCsv }),
      });
      assert.strictEqual(noConfirm.status, 409);

      const withConfirm = await fetch(`${BASE_URL}/api/business/products/master-prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({ storeId: String(shop1._id), mode: 'import', csvText: priceCsv, confirmOverwrite: true }),
      });
      assert.strictEqual(withConfirm.status, 200);

      // Admin updates master nameEn -> propagates to shops, preserves ₹215 & ₹240
      const patchRes = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ masterProductId: createdMasterId, nameEn: 'Honnavara Cashew W320' }),
      });
      assert.strictEqual(patchRes.status, 200);
      const p1 = await ProductModel.findById(shop1ProductId).lean();
      const p2 = await ProductModel.findById(shop2ProductId).lean();
      assert.strictEqual(p1?.name, 'Honnavara Cashew W320');
      assert.strictEqual(p1?.price, 215);
      assert.strictEqual(p2?.name, 'Honnavara Cashew W320');
      assert.strictEqual(p2?.price, 240);
    });

    // S51-S62: Shop Templates load-as-draft with exclusions, idempotency, no duplicate MasterProduct
    await test('S51-S62: Shop Templates load as Draft with exclusions and zero MasterProduct duplication', async () => {
      const beforeMasterCount = await MasterProductModel.countDocuments({});
      const listRes = await fetch(`${BASE_URL}/api/business/templates?storeId=${shop1._id}`, {
        headers: cookieFor(owner1Token),
      });
      assert.strictEqual(listRes.status, 200);
      const listData = await listRes.json();
      assert.strictEqual(listData.templates.length, 10, 'Expected all 10 shop templates');
      const dairyTpl = listData.templates.find((t: any) => t.templateId === 'TPL-DAIRY-SHOP');
      assert.ok(dairyTpl && dairyTpl.items.length >= 3);

      const excludedId = dairyTpl.items[0].masterProductId;
      const loadRes = await fetch(`${BASE_URL}/api/business/templates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({
          storeId: String(shop1._id),
          templateId: 'TPL-DAIRY-SHOP',
          excludedMasterProductIds: [excludedId],
        }),
      });
      assert.strictEqual(loadRes.status, 201);
      const loadData = await loadRes.json();
      assert.strictEqual(loadData.created, dairyTpl.items.length - 1);

      const afterMasterCount = await MasterProductModel.countDocuments({});
      assert.strictEqual(afterMasterCount, beforeMasterCount, 'Loading template must not duplicate MasterProducts');

      const excludedListed = await ProductModel.findOne({ shopId: shop1._id, masterProductId: excludedId }).lean();
      assert.strictEqual(excludedListed, null);
    });

    // S63-S74: Custom product submission -> Admin promote to Master Catalog preserving Product._id, price, stock & historical Order
    await test('S63-S74: Custom product submission & Admin promotion preserves Product._id, price, stock, and Order snapshots', async () => {
      const customProd = await ProductModel.create({
        shopId: shop1._id,
        name: 'Homemade Kokum Syrup 500ml',
        description: 'Coastal kokum concentrate',
        categoryId: 'groceries',
        categoryName: 'Groceries & Staples',
        price: 180,
        pricePaise: 18000,
        stock: 12,
        unit: 'bottle',
        weightKg: 0.6,
        sku: 'KOKUM-500',
        availability: 'IN_STOCK',
        isDraft: false,
      });

      const orderSnap = await OrderModel.create({
        orderNumber: 'NP-TEST-P12',
        customerId: customerUser._id,
        customerName: customerUser.name,
        shopId: shop1._id,
        shopName: shop1.businessName,
        shopLocation: shop1.location,
        items: [{ productId: customProd._id, name: customProd.name, price: 180, quantity: 1, subtotal: 180, weightKg: 0.6 }],
        subtotal: 180,
        deliveryFee: 20,
        platformFee: 0,
        travellerEarnings: 20,
        total: 200,
        totalAmount: 200,
        totalWeightKg: 0.6,
        deliverySpeed: 'STANDARD',
        pickupLocation: shop1.location,
        deliveryLocation: shop1.location,
        orderStatus: 'DELIVERED',
        paymentStatus: 'PAID',
        paymentMethod: 'COD',
      });

      const subRes = await fetch(`${BASE_URL}/api/business/products/${customProd._id}/submit-to-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({ storeId: String(shop1._id) }),
      });
      assert.strictEqual(subRes.status, 200);

      const promRes = await fetch(`${BASE_URL}/api/admin/catalog/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          productId: String(customProd._id),
          action: 'promote',
          nameEn: 'Coastal Kokum Syrup 500 ml',
          nameKn: 'ಕೋಕಂ ಶರಬತ್ತು 500 ಮಿ.ಲೀ',
        }),
      });
      assert.strictEqual(promRes.status, 200);
      const promData = await promRes.json();
      assert.ok(promData.masterProductId.startsWith('MP-'));

      const updatedProd = await ProductModel.findById(customProd._id).lean();
      assert.strictEqual(String(updatedProd?._id), String(customProd._id));
      assert.strictEqual(updatedProd?.price, 180);
      assert.strictEqual(updatedProd?.stock, 12);
      assert.strictEqual(updatedProd?.masterProductId, promData.masterProductId);

      const intactOrder = await OrderModel.findById(orderSnap._id).lean();
      assert.strictEqual(intactOrder?.items[0].name, 'Homemade Kokum Syrup 500ml');
      assert.strictEqual(intactOrder?.total, 200);
    });

    // S75-S80: Audit trail, concurrent duplicate listing guard, and 500/1000/5000 scale benchmarks
    await test('S75-S80: AdminAction audit trail, concurrent duplicate protection & 500/1000/5000 scale benchmarks', async () => {
      const audits = await AdminActionModel.countDocuments({
        action: { $in: ['MASTER_PRODUCT_CREATE', 'PROMOTE_TO_MASTER_CATALOG'] },
      });
      assert.ok(audits >= 2, 'Expected AdminAction audit entries');

      // Concurrent duplicate listing creation by same shop for same masterProduct
      const extraMaster = await MasterProductModel.findOne({ verificationStatus: 'VERIFIED', masterProductId: /^MP-KA-/ }).lean();
      assert.ok(extraMaster);
      const [r1, r2] = await Promise.all([
        fetch(`${BASE_URL}/api/business/products/from-master`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
          body: JSON.stringify({
            storeId: String(shop2._id),
            mode: 'publish',
            items: [{ masterProductId: extraMaster!.masterProductId, priceRupees: 55, stock: 10 }],
          }),
        }),
        fetch(`${BASE_URL}/api/business/products/from-master`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
          body: JSON.stringify({
            storeId: String(shop2._id),
            mode: 'publish',
            items: [{ masterProductId: extraMaster!.masterProductId, priceRupees: 55, stock: 10 }],
          }),
        }),
      ]);
      assert.ok(r1.status === 201 || r2.status === 201);
      const dupCount = await ProductModel.countDocuments({
        shopId: shop2._id,
        masterProductId: extraMaster!.masterProductId,
        isArchived: { $ne: true },
      });
      assert.strictEqual(dupCount, 1, 'Concurrent duplicate listing must result in exactly 1 shop product');

      // Scale benchmarks: 500 -> 1000 -> 5000 master products & 100/300/500 shop products
      const bench: Record<string, any> = {};
      const measureSearch = async () => {
        const t0 = Date.now();
        const r = await fetch(`${BASE_URL}/api/business/master-catalog?storeId=${shop1._id}&q=akki&page=1&limit=25`, {
          headers: cookieFor(owner1Token),
        });
        assert.strictEqual(r.status, 200);
        return Date.now() - t0;
      };
      bench.search500Ms = await measureSearch();

      const insertExtraMasters = async (targetTotal: number) => {
        const cur = await MasterProductModel.countDocuments({});
        const needed = Math.max(0, targetTotal - cur);
        if (needed === 0) return;
        const docs = [];
        for (let i = 0; i < needed; i++) {
          const idx = cur + i + 1;
          docs.push({
            masterProductId: `MP-SCALE-${idx}`,
            nameEn: `Scale Item ${idx}`,
            nameKn: `ಪ್ರಮಾಣ ವಸ್ತು ${idx}`,
            brand: 'ScaleBrand',
            categoryId: 'groceries',
            categoryName: 'Groceries & Staples',
            packageSize: String((idx % 5) + 1),
            unit: 'kg',
            variant: `V${idx}`,
            normalizedName: `scale item ${idx}`,
            normalizedBrand: 'scalebrand',
            normalizedSize: String((idx % 5) + 1),
            normalizedVariant: `v${idx}`,
            verificationStatus: 'VERIFIED',
            source: 'SCALE_BENCHMARK',
            createdBy: 'scale',
            updatedBy: 'scale',
          });
        }
        await MasterProductModel.insertMany(docs, { ordered: false });
      };

      await insertExtraMasters(1000);
      bench.search1000Ms = await measureSearch();
      await insertExtraMasters(5000);
      bench.search5000Ms = await measureSearch();

      const tPag = Date.now();
      const pagRes = await fetch(`${BASE_URL}/api/business/master-catalog?storeId=${shop1._id}&page=10&limit=25`, {
        headers: cookieFor(owner1Token),
      });
      assert.strictEqual(pagRes.status, 200);
      bench.pagination5000Ms = Date.now() - tPag;

      // Bulk draft & publish 100, 300, 500 shop products (in bounded batches of 200)
      const scaleIds = (await MasterProductModel.find({ masterProductId: /^MP-SCALE-/ }).limit(500).select('masterProductId').lean()).map((d: any) => d.masterProductId);
      const tBulk100 = Date.now();
      const b100 = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
        body: JSON.stringify({
          storeId: String(shop2._id),
          mode: 'draft',
          items: scaleIds.slice(0, 100).map((id: string) => ({ masterProductId: id })),
        }),
      });
      assert.strictEqual(b100.status, 201);
      bench.bulkDraft100Ms = Date.now() - tBulk100;

      const tBulk300 = Date.now();
      for (const slice of [scaleIds.slice(100, 300)]) {
        const b = await fetch(`${BASE_URL}/api/business/products/from-master`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
          body: JSON.stringify({
            storeId: String(shop2._id),
            mode: 'publish',
            items: slice.map((id: string) => ({ masterProductId: id, priceRupees: 45, stock: 10 })),
          }),
        });
        assert.strictEqual(b.status, 201);
      }
      bench.bulkPublish200BatchMs = Date.now() - tBulk300;

      const tBulk500 = Date.now();
      const b500 = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
        body: JSON.stringify({
          storeId: String(shop2._id),
          mode: 'publish',
          items: scaleIds.slice(300, 500).map((id: string) => ({ masterProductId: id, priceRupees: 50, stock: 15 })),
        }),
      });
      assert.strictEqual(b500.status, 201);
      bench.bulkPublish500TotalMs = bench.bulkDraft100Ms + bench.bulkPublish200BatchMs + (Date.now() - tBulk500);

      console.log('  [Phase 12 Scale Benchmarks]', JSON.stringify(bench));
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
  console.log(`PHASE 12 SUITE SUMMARY: ${passed} passed, ${failed} failed`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
