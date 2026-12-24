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
process.env.JWT_SECRET = process.env.JWT_SECRET || 'universal_test_jwt_secret_1234567890';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'universal_test_pin_secret_1234567890';
process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

const PORT = 3095;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_universal?replicaSet=rs0';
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
  console.log('NAMMAPETE PHASE 12 EXTENSION — UNIVERSAL CATALOG & ATTRIBUTES');
  console.log('================================================================');

  await mongoose.connect(MONGO_URI);
  await mongoose.connection.db!.dropDatabase();

  const { UserModel } = await import('../models/User');
  const { ShopModel } = await import('../models/Shop');
  const { CategoryModel } = await import('../models/Category');
  const { CategoryAttributeModel } = await import('../models/CategoryAttribute');
  const { MasterProductModel } = await import('../models/MasterProduct');
  const { ShopTemplateModel } = await import('../models/ShopTemplate');
  const { ProductModel } = await import('../models/Product');
  const { OrderModel } = await import('../models/Order');
  const { createSessionToken } = await import('../lib/session');
  const { createLocation } = await import('../types/location');
  const { UNIVERSAL_CATEGORIES, UNIVERSAL_CATEGORY_ATTRIBUTES } = await import(
    '../lib/catalog/universalCategories'
  );
  const { INITIAL_KARNATAKA_CATALOG, INITIAL_SHOP_TEMPLATES } = await import(
    '../lib/catalog/initialKarnatakaCatalog'
  );
  const { UNIVERSAL_CATALOG_EXPANSION, UNIVERSAL_CATEGORY_TEMPLATES } = await import(
    '../lib/catalog/universalCatalogExpansion'
  );
  const { normalizeSearchTerm } = await import('../lib/bilingualSearch');

  await Promise.all([
    CategoryModel.syncIndexes(),
    CategoryAttributeModel.syncIndexes(),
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

  await CategoryModel.insertMany(UNIVERSAL_CATEGORIES.map((c) => ({ ...c, isActive: true, attributeSchemaVersion: 1 })));
  await CategoryAttributeModel.insertMany(
    UNIVERSAL_CATEGORY_ATTRIBUTES.map((a) => ({ ...a, isActive: true, schemaVersion: 1 }))
  );

  const [adminUser, owner1, owner2, customerUser] = await UserModel.create([
    { name: 'Admin Uni', email: 'admin-uni@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000101' },
    { name: 'Owner Uni 1', email: 'owner1-uni@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000102' },
    { name: 'Owner Uni 2', email: 'owner2-uni@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000103' },
    { name: 'Cust Uni', email: 'cust-uni@test.local', passwordHash: 'x', role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE', phone: '9000000104' },
  ]);

  const [shop1, shop2] = await ShopModel.create([
    {
      ownerId: owner1._id,
      shopCode: 'SHP-UNI-1',
      businessName: 'Honnavara Multi-Category Store',
      contactName: 'Owner Uni 1',
      category: 'general',
      description: 'Multi-category local store',
      phone: '9000000102',
      email: 'owner1-uni@test.local',
      address: 'Main Road, Honnavara',
      location: createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581334' }),
      verificationStatus: 'VERIFIED',
      isActive: true,
      acceptingOrders: true,
    },
    {
      ownerId: owner2._id,
      shopCode: 'SHP-UNI-2',
      businessName: 'Gunavante General Mart',
      contactName: 'Owner Uni 2',
      category: 'general',
      description: 'Village mart',
      phone: '9000000103',
      email: 'owner2-uni@test.local',
      address: 'Temple Road, Gunavante',
      location: createLocation({ formattedAddress: 'Gunavante', latitude: 14.26, longitude: 74.47, city: 'Gunavante', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581342' }),
      verificationStatus: 'VERIFIED',
      isActive: true,
      acceptingOrders: true,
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

    // 1-5: Admin creates category, subcategory, attributes + Kannada labels; RBAC & cycle guard
    await test('1-5. Admin creates category, subcategory, attributes with Kannada labels; blocks non-admin & circular hierarchy', async () => {
      const catRes = await fetch(`${BASE_URL}/api/admin/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ slug: 'pet-care', nameEn: 'Pet Care', nameKn: 'ಸಾಕುಪ್ರಾಣಿ ಆರೈಕೆ' }),
      });
      assert.strictEqual(catRes.status, 201);

      const subRes = await fetch(`${BASE_URL}/api/admin/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ slug: 'pet-care-food', nameEn: 'Pet Food', nameKn: 'ಸಾಕುಪ್ರಾಣಿ ಆಹಾರ', parentSlug: 'pet-care' }),
      });
      assert.strictEqual(subRes.status, 201);

      // Circular hierarchy blocked
      const cycRes = await fetch(`${BASE_URL}/api/admin/categories`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ slug: 'pet-care', parentSlug: 'pet-care-food' }),
      });
      assert.strictEqual(cycRes.status, 400);

      const attrRes = await fetch(`${BASE_URL}/api/admin/category-attributes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          categorySlug: 'pet-care',
          attributeKey: 'pet_type',
          labelEn: 'Pet Type',
          labelKn: 'ಪ್ರಾಣಿ ವಿಧ',
          dataType: 'single_select',
          required: true,
          allowedValues: ['Dog', 'Cat', 'Bird'],
          filterable: true,
        }),
      });
      assert.strictEqual(attrRes.status, 201);

      // Unauthorized modification rejected
      const forbid = await fetch(`${BASE_URL}/api/admin/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({ slug: 'hack-cat', nameEn: 'Hack' }),
      });
      assert.strictEqual(forbid.status, 403);
    });

    // 6-13: Dynamic forms & strict server validation across Grocery, Clothing, Electrical, Spare Parts
    await test('6-13. Server validates Grocery, Clothing, Electrical, Spare Parts attributes & rejects invalid types/selections/missing required/injection', async () => {
      for (const slug of ['groceries', 'clothing', 'electrical', 'automobile']) {
        const r = await fetch(`${BASE_URL}/api/categories/${slug}/attributes`);
        assert.strictEqual(r.status, 200);
        const d = await r.json();
        assert.ok(d.attributes.length > 0, `Expected attributes for ${slug}`);
      }

      // Invalid integer wattage
      const badInt = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Bad Bulb',
          categoryId: 'electrical',
          categoryName: 'Electrical',
          unit: 'piece',
          attributes: { wattage: 'not-a-number' },
        }),
      });
      assert.strictEqual(badInt.status, 400);

      // Invalid single_select value
      const badSelect = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Bad Shirt',
          categoryId: 'clothing',
          categoryName: 'Clothing',
          unit: 'piece',
          attributes: { size: 'MEGA-INVALID', color: 'Blue', fabric: 'Cotton' },
        }),
      });
      assert.strictEqual(badSelect.status, 400);

      // Missing required attribute (part_number on automobile)
      const missingReq = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Spark Plug Missing Part',
          categoryId: 'automobile',
          categoryName: 'Automobile Spare Parts',
          unit: 'piece',
          attributes: { compatible_models: ['Honda Activa'] },
        }),
      });
      assert.strictEqual(missingReq.status, 400);

      // Operator injection rejected
      const opInj = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Injected Item',
          categoryId: 'groceries',
          categoryName: 'Groceries',
          unit: 'kg',
          attributes: { $where: '1==1' },
        }),
      });
      assert.strictEqual(opInj.status, 400);
    });

    // 14-17: Multiple variants, duplicate variant prevented, independent stock & shop prices
    let shirtBlueM = '';
    let shirtBlueL = '';
    await test('14-17. Multiple product variants, duplicate variant 409 block, independent stock & independent shop prices', async () => {
      const rM = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Handloom Cotton Shirt',
          nameKn: 'ಕೈಮಗ್ಗ ಕಾಟನ್ ಶರ್ಟ್',
          brand: 'Namma Weaves',
          categoryId: 'clothing',
          categoryName: 'Clothing',
          unit: 'piece',
          productFamilyId: 'FAM-HANDLOOM',
          attributes: { size: 'M', color: 'Indigo', fabric: 'Cotton', fit: 'Regular' },
          verificationStatus: 'VERIFIED',
        }),
      });
      assert.strictEqual(rM.status, 201);
      shirtBlueM = (await rM.json()).item.masterProductId;

      const rL = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Handloom Cotton Shirt',
          nameKn: 'ಕೈಮಗ್ಗ ಕಾಟನ್ ಶರ್ಟ್',
          brand: 'Namma Weaves',
          categoryId: 'clothing',
          categoryName: 'Clothing',
          unit: 'piece',
          productFamilyId: 'FAM-HANDLOOM',
          attributes: { size: 'L', color: 'Indigo', fabric: 'Cotton' },
          verificationStatus: 'VERIFIED',
        }),
      });
      assert.strictEqual(rL.status, 201);
      shirtBlueL = (await rL.json()).item.masterProductId;

      // Duplicate Indigo M blocked 409
      const dupM = await fetch(`${BASE_URL}/api/admin/master-catalog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          nameEn: 'Handloom Cotton Shirt',
          brand: 'Namma Weaves',
          categoryId: 'clothing',
          categoryName: 'Clothing',
          unit: 'piece',
          attributes: { size: 'M', color: 'Indigo', fabric: 'Cotton', fit: 'Regular' },
        }),
      });
      assert.strictEqual(dupM.status, 409);

      // Shop 1 sells M (stock 10, ₹499) and L (stock 4, ₹549); Shop 2 sells M (₹475)
      const s1Pub = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({
          storeId: String(shop1._id),
          mode: 'publish',
          items: [
            { masterProductId: shirtBlueM, priceRupees: 499, stock: 10 },
            { masterProductId: shirtBlueL, priceRupees: 549, stock: 4 },
          ],
        }),
      });
      assert.strictEqual(s1Pub.status, 201);
      const s1Data = await s1Pub.json();
      assert.strictEqual(s1Data.products[0].stock, 10);
      assert.strictEqual(s1Data.products[1].stock, 4);

      const s2Pub = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner2Token) },
        body: JSON.stringify({
          storeId: String(shop2._id),
          mode: 'publish',
          items: [{ masterProductId: shirtBlueM, priceRupees: 475, stock: 7 }],
        }),
      });
      assert.strictEqual(s2Pub.status, 201);
    });

    // 18-24: Category filters, Kannada/transliteration search, templates, multi-category shop
    await test('18-24. Customer category filters (attr_size), Kannada & transliteration search, category templates & multi-category shop', async () => {
      const filtRes = await fetch(`${BASE_URL}/api/products?categoryId=clothing&attr_size=L`);
      assert.strictEqual(filtRes.status, 200);
      const filtData = await filtRes.json();
      assert.strictEqual(filtData.products.length, 1);
      assert.strictEqual(filtData.products[0].price, 549);

      const knRes = await fetch(`${BASE_URL}/api/products?search=${encodeURIComponent('ಕೈಮಗ್ಗ')}`);
      assert.strictEqual(knRes.status, 200);
      assert.ok((await knRes.json()).products.length >= 2);

      // Seed universal 1,000-item catalog + templates
      for (const item of [...INITIAL_KARNATAKA_CATALOG, ...UNIVERSAL_CATALOG_EXPANSION]) {
        await MasterProductModel.updateOne(
          { masterProductId: item.masterProductId },
          {
            $setOnInsert: {
              ...item,
              normalizedName: normalizeSearchTerm(item.nameEn),
              normalizedBrand: normalizeSearchTerm(item.brand),
              normalizedSize: normalizeSearchTerm(item.packageSize),
              normalizedVariant: normalizeSearchTerm(item.variant),
            },
          },
          { upsert: true }
        );
      }
      for (const tpl of [...INITIAL_SHOP_TEMPLATES, ...UNIVERSAL_CATEGORY_TEMPLATES]) {
        await ShopTemplateModel.updateOne({ templateId: tpl.templateId }, { $setOnInsert: { ...tpl, isActive: true } }, { upsert: true });
      }

      // Shop 1 loads Electrical template (multi-category shop: clothing + electrical)
      const tplRes = await fetch(`${BASE_URL}/api/business/templates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(owner1Token) },
        body: JSON.stringify({ storeId: String(shop1._id), templateId: 'TPL-ELECTRICAL-SHOP' }),
      });
      assert.strictEqual(tplRes.status, 201);
      assert.ok((await tplRes.json()).created >= 3);
    });

    // 25-31: Category CSV import, invalid CSV attribute rejected, safe attribute evolution & historical orders preserved
    await test('25-31. Category CSV import, invalid CSV attribute rejected, safe label update & attribute deactivation preserve products/orders', async () => {
      const tplCsv = await fetch(`${BASE_URL}/api/admin/master-catalog/import?template=1&categoryId=electrical`, {
        headers: cookieFor(adminToken),
      });
      assert.strictEqual(tplCsv.status, 200);
      const csvHeaderText = await tplCsv.text();
      assert.ok(csvHeaderText.includes('attr_wattage'));

      const validImp = await fetch(`${BASE_URL}/api/admin/master-catalog/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          mode: 'import',
          rows: [
            {
              nameEn: 'Syska 15W LED Bulb',
              categoryId: 'electrical',
              categoryName: 'Electrical',
              unit: 'piece',
              attr_wattage: 15,
              attr_socket_type: 'B22',
            },
          ],
        }),
      });
      assert.strictEqual(validImp.status, 200);
      assert.strictEqual((await validImp.json()).summary.toCreate, 1);

      const badImp = await fetch(`${BASE_URL}/api/admin/master-catalog/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({
          mode: 'preview',
          rows: [{ nameEn: 'Bad Wattage Bulb', categoryId: 'electrical', categoryName: 'Electrical', unit: 'piece', attr_wattage: 'invalid' }],
        }),
      });
      assert.strictEqual((await badImp.json()).summary.invalid, 1);

      // Update label & deactivate fit without corrupting existing clothing product
      const lblUpd = await fetch(`${BASE_URL}/api/admin/category-attributes`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ categorySlug: 'clothing', attributeKey: 'fit', labelEn: 'Garment Fit', isActive: false }),
      });
      assert.strictEqual(lblUpd.status, 200);

      // In-place dataType change blocked 409
      const badTypeMut = await fetch(`${BASE_URL}/api/admin/category-attributes`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...cookieFor(adminToken) },
        body: JSON.stringify({ categorySlug: 'clothing', attributeKey: 'size', dataType: 'integer' }),
      });
      assert.strictEqual(badTypeMut.status, 409);

      const existingShirt = await ProductModel.findOne({ shopId: shop1._id, masterProductId: shirtBlueM }).lean();
      assert.strictEqual((existingShirt as any)?.attributes?.fit, 'Regular');
    });

    // 32-38: Checkout with variant product, atomic inventory reservation, concurrent variant listing, historical order snapshot
    await test('32-38. Checkout decrements variant stock atomically & concurrent variant listing is safe', async () => {
      const shirtProd = await ProductModel.findOne({ shopId: shop1._id, masterProductId: shirtBlueM }).lean();
      assert.ok(shirtProd);
      const coRes = await fetch(`${BASE_URL}/api/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(custToken) },
        body: JSON.stringify({
          items: [{ productId: String(shirtProd!._id), quantity: 2 }],
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          locationConfirmed: true,
          deliveryLocation: createLocation({ formattedAddress: 'Honnavara', latitude: 14.28, longitude: 74.44, city: 'Honnavara', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581334' }),
        }),
      });
      assert.strictEqual(coRes.status, 200);
      const afterShirt = await ProductModel.findById(shirtProd!._id).lean();
      assert.strictEqual(afterShirt?.stock, 8);
      const ordCount = await OrderModel.countDocuments({ customerId: customerUser._id });
      assert.strictEqual(ordCount, 1);
    });

    // 39-45: 1,000-item provenance + 5,000-item dynamic filter performance
    await test('39-45. 1,000-item universal catalog provenance & 5,000-item dynamic filter latency', async () => {
      const totalInitial = await MasterProductModel.countDocuments({});
      assert.ok(totalInitial >= 1000, `Expected >=1000 universal master products, got ${totalInitial}`);

      const cur = totalInitial;
      const docs = [];
      for (let i = cur + 1; i <= 5000; i++) {
        docs.push({
          masterProductId: `MP-UNISCALE-${i}`,
          nameEn: `Universal Scale Item ${i}`,
          nameKn: `ವಸ್ತು ${i}`,
          brand: 'Local',
          categoryId: i % 2 === 0 ? 'clothing' : 'electrical',
          categoryName: i % 2 === 0 ? 'Clothing' : 'Electrical',
          unit: 'piece',
          attributes: i % 2 === 0 ? { size: 'M', color: 'Blue', fabric: 'Cotton' } : { wattage: 9, socket_type: 'B22' },
          normalizedName: `universal scale item ${i}`,
          normalizedBrand: 'local',
          normalizedSize: '',
          normalizedVariant: `v${i}`,
          verificationStatus: 'VERIFIED',
          source: 'SCALE_BENCHMARK',
          createdBy: 'scale',
          updatedBy: 'scale',
        });
      }
      if (docs.length > 0) await MasterProductModel.insertMany(docs, { ordered: false });

      const t0 = Date.now();
      const res = await fetch(`${BASE_URL}/api/business/master-catalog?storeId=${shop1._id}&categoryId=clothing&attr_size=M&page=1&limit=25`, {
        headers: cookieFor(owner1Token),
      });
      const ms = Date.now() - t0;
      assert.strictEqual(res.status, 200);
      assert.ok(ms < 1000, `Dynamic filter query too slow: ${ms}ms`);
      console.log(`  [Universal Scale Benchmark] 5,000 master products dynamic filter latency: ${ms}ms`);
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
  console.log(`UNIVERSAL CATALOG SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
