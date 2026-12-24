import fs from 'fs';
import path from 'path';
import { spawn, execSync } from 'child_process';
import mongoose from 'mongoose';
import { chromium } from 'playwright';

const PORT = 3093;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_universal_ui?replicaSet=rs0';
const SCREENSHOT_DIR =
  'C:\\Users\\ADMIN\\.gemini\\antigravity\\brain\\cf84eee1-c8e1-4483-8786-d1fd6fae9352\\screenshots';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

async function waitForServer(url: string, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health/live`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Timed out waiting for Next.js server');
}

async function main() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'uni_ui_jwt_secret_1234567890_abcdef1234';
  process.env.PIN_SECRET = process.env.PIN_SECRET || 'uni_ui_pin_secret_1234567890_abcdef1234';
  process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

  await mongoose.connect(MONGO_URI);
  await mongoose.connection.db!.dropDatabase();

  const { UserModel } = await import('../models/User');
  const { ShopModel } = await import('../models/Shop');
  const { CategoryModel } = await import('../models/Category');
  const { CategoryAttributeModel } = await import('../models/CategoryAttribute');
  const { MasterProductModel } = await import('../models/MasterProduct');
  const { ProductModel } = await import('../models/Product');
  const { createSessionToken } = await import('../lib/session');
  const { createLocation } = await import('../types/location');
  const { UNIVERSAL_CATEGORIES, UNIVERSAL_CATEGORY_ATTRIBUTES } = await import(
    '../lib/catalog/universalCategories'
  );
  const { UNIVERSAL_CATALOG_EXPANSION } = await import(
    '../lib/catalog/universalCatalogExpansion'
  );
  const { normalizeSearchTerm } = await import('../lib/bilingualSearch');

  await CategoryModel.insertMany(
    UNIVERSAL_CATEGORIES.map((c) => ({ ...c, isActive: true, attributeSchemaVersion: 1 }))
  );
  await CategoryAttributeModel.insertMany(
    UNIVERSAL_CATEGORY_ATTRIBUTES.map((a) => ({ ...a, isActive: true, schemaVersion: 1 }))
  );

  for (const item of UNIVERSAL_CATALOG_EXPANSION.slice(0, 25)) {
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

  const [adminUser, owner1] = await UserModel.create([
    { name: 'Admin Uni UI', email: 'admin-uni-ui@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000201' },
    { name: 'Owner Uni UI', email: 'owner-uni-ui@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000202' },
  ]);

  const shop1 = await ShopModel.create({
    ownerId: owner1._id,
    shopCode: 'SHP-UNI-UI',
    businessName: 'Honnavara Universal Store',
    contactName: 'Owner Uni UI',
    category: 'general',
    description: 'Universal local store',
    phone: '9000000202',
    email: 'owner-uni-ui@test.local',
    address: 'Main Road, Honnavara',
    location: createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581334' }),
    verificationStatus: 'VERIFIED',
    isActive: true,
    acceptingOrders: true,
  });

  await ProductModel.create({
    shopId: shop1._id,
    masterProductId: UNIVERSAL_CATALOG_EXPANSION[10].masterProductId,
    name: UNIVERSAL_CATALOG_EXPANSION[10].nameEn,
    nameKn: UNIVERSAL_CATALOG_EXPANSION[10].nameKn,
    description: UNIVERSAL_CATALOG_EXPANSION[10].descriptionEn,
    categoryId: 'clothing',
    categoryName: 'Clothing',
    price: 499,
    pricePaise: 49900,
    stock: 10,
    unit: 'piece',
    weightKg: 0.3,
    sku: 'SHIRT-M',
    attributes: { size: 'M', color: 'Blue', fabric: 'Cotton' },
    availability: 'IN_STOCK',
    isDraft: false,
  });

  const adminToken = await createSessionToken({ userId: String(adminUser._id), email: adminUser.email, name: adminUser.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });
  const ownerToken = await createSessionToken({ userId: String(owner1._id), email: owner1.email, name: owner1.name, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });

  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...process.env, PORT: String(PORT), MONGODB_URI: MONGO_URI }, stdio: 'inherit', shell: process.platform === 'win32' }
  );

  const exePath = CHROME_CANDIDATES.find((c) => fs.existsSync(c));
  const browser = await chromium.launch({ executablePath: exePath, headless: true });

  try {
    await waitForServer(BASE_URL);

    // 1. Admin Category & Attribute Management
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await adminCtx.addCookies([{ name: 'lm_session', value: adminToken, domain: '127.0.0.1', path: '/' }]);
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${BASE_URL}/admin/categories`, { waitUntil: 'domcontentloaded' });
    await adminPage.waitForTimeout(1200);
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'uni-admin-categories.png'), fullPage: true });
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'uni-admin-attributes.png') });

    // 2. Dynamic Master Product Forms: Grocery, Clothing, Electrical, Spare Parts
    await adminPage.goto(`${BASE_URL}/admin/master-catalog`, { waitUntil: 'domcontentloaded' });
    await adminPage.waitForTimeout(1200);
    const catSelect = adminPage.locator('form select').first();
    for (const [cat, file] of [
      ['groceries', 'uni-grocery-form.png'],
      ['clothing', 'uni-clothing-form.png'],
      ['electrical', 'uni-electrical-form.png'],
      ['automobile', 'uni-spare-parts-form.png'],
    ] as const) {
      await catSelect.selectOption(cat);
      await adminPage.waitForTimeout(700);
      await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, file) });
    }
    await adminCtx.close();

    // 3. Shop Predefined Catalog & Variant Selection
    const shopCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await shopCtx.addCookies([{ name: 'lm_session', value: ownerToken, domain: '127.0.0.1', path: '/' }]);
    const shopPage = await shopCtx.newPage();
    await shopPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await shopPage.waitForTimeout(1200);
    await shopPage.getByRole('button', { name: /Select from Predefined Catalog/i }).click();
    await shopPage.waitForTimeout(800);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'uni-shop-predefined.png') });
    await shopPage.fill('input[placeholder*="Search English"]', 'Shirt');
    await shopPage.getByRole('button', { name: /^Search$/i }).click();
    await shopPage.waitForTimeout(800);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'uni-variant-selection.png') });
    await shopCtx.close();

    // 4. Customer Category-Specific Filters + Mobile EN & KN
    const custCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    const custPage = await custCtx.newPage();
    await custPage.goto(`${BASE_URL}/search?category=clothing`, { waitUntil: 'domcontentloaded' });
    await custPage.waitForTimeout(1500);
    await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'uni-customer-filters.png'), fullPage: true });
    await custCtx.close();

    const mEnCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mEnCtx.addCookies([{ name: 'lm_session', value: ownerToken, domain: '127.0.0.1', path: '/' }]);
    const mEnPage = await mEnCtx.newPage();
    await mEnPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await mEnPage.waitForTimeout(1200);
    await mEnPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'uni-mobile-en.png'), fullPage: true });
    await mEnCtx.close();

    const mKnCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mKnCtx.addCookies([
      { name: 'lm_session', value: ownerToken, domain: '127.0.0.1', path: '/' },
      { name: 'nammamart_lang', value: 'kn', domain: '127.0.0.1', path: '/' },
    ]);
    const mKnPage = await mKnCtx.newPage();
    await mKnPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await mKnPage.waitForTimeout(1200);
    await mKnPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'uni-mobile-kn.png'), fullPage: true });
    await mKnCtx.close();

    console.log('✓ Captured all 11 Universal Catalog screenshots cleanly.');
  } finally {
    await browser.close();
    if (process.platform === 'win32' && serverProc.pid) {
      try {
        execSync(`taskkill /pid ${serverProc.pid} /T /F`, { stdio: 'ignore' });
      } catch {}
    } else {
      serverProc.kill('SIGKILL');
    }
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
