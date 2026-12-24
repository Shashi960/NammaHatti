import fs from 'fs';
import path from 'path';
import { spawn, execSync } from 'child_process';
import mongoose from 'mongoose';
import { chromium } from 'playwright';

const PORT = 3096;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_phase12_ui?replicaSet=rs0';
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
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase12_ui_jwt_secret_1234567890';
  process.env.PIN_SECRET = process.env.PIN_SECRET || 'phase12_ui_pin_secret_1234567890';
  process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

  await mongoose.connect(MONGO_URI);
  await mongoose.connection.db!.dropDatabase();

  const { UserModel } = await import('../models/User');
  const { ShopModel } = await import('../models/Shop');
  const { CategoryModel } = await import('../models/Category');
  const { ProductModel } = await import('../models/Product');
  const { MasterProductModel } = await import('../models/MasterProduct');
  const { ShopTemplateModel } = await import('../models/ShopTemplate');
  const { createSessionToken } = await import('../lib/session');
  const { createLocation } = await import('../types/location');
  const { INITIAL_KARNATAKA_CATALOG, INITIAL_SHOP_TEMPLATES } = await import(
    '../lib/catalog/initialKarnatakaCatalog'
  );
  const { normalizeSearchTerm } = await import('../lib/bilingualSearch');

  await CategoryModel.create([
    { slug: 'groceries', name: 'Groceries & Staples', description: 'Daily staples', iconName: 'ShoppingBag', isActive: true },
    { slug: 'dairy', name: 'Dairy & Bakery', description: 'Dairy', iconName: 'Milk', isActive: true },
  ]);

  for (const item of INITIAL_KARNATAKA_CATALOG.slice(0, 60)) {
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
    await ShopTemplateModel.updateOne(
      { templateId: tpl.templateId },
      { $setOnInsert: { ...tpl, isActive: true } },
      { upsert: true }
    );
  }

  const [adminUser, owner1, owner2] = await UserModel.create([
    { name: 'Admin UI', email: 'admin-ui@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000011' },
    { name: 'Owner UI 1', email: 'owner1-ui@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000012' },
    { name: 'Owner UI 2', email: 'owner2-ui@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000013' },
  ]);

  const [shop1, shop2] = await ShopModel.create([
    {
      ownerId: owner1._id,
      shopCode: 'SHP-UI-1',
      businessName: 'Honnavara Kirana Store',
      contactName: 'Owner UI 1',
      category: 'groceries',
      description: 'Local kirana',
      phone: '9000000012',
      email: 'owner1-ui@test.local',
      address: 'Main Road, Honnavara',
      location: createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581334' }),
      verificationStatus: 'VERIFIED',
      isActive: true,
      acceptingOrders: true,
    },
    {
      ownerId: owner2._id,
      shopCode: 'SHP-UI-2',
      businessName: 'Gunavante Provision Mart',
      contactName: 'Owner UI 2',
      category: 'groceries',
      description: 'Village provisions',
      phone: '9000000013',
      email: 'owner2-ui@test.local',
      address: 'Temple Road, Gunavante',
      location: createLocation({ formattedAddress: 'Gunavante', latitude: 14.26, longitude: 74.47, city: 'Gunavante', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581342' }),
      verificationStatus: 'VERIFIED',
      isActive: true,
      acceptingOrders: true,
    },
  ]);

  const mpSample = INITIAL_KARNATAKA_CATALOG[0];
  const [p1] = await ProductModel.create([
    {
      shopId: shop1._id,
      masterProductId: mpSample.masterProductId,
      name: mpSample.nameEn,
      nameKn: mpSample.nameKn,
      description: mpSample.descriptionEn,
      categoryId: mpSample.categoryId,
      categoryName: mpSample.categoryName,
      price: 62,
      pricePaise: 6200,
      stock: 25,
      unit: mpSample.unit,
      weightKg: 1,
      sku: 'SKU-UI-1',
      availability: 'IN_STOCK',
      isDraft: false,
    },
    {
      shopId: shop2._id,
      masterProductId: mpSample.masterProductId,
      name: mpSample.nameEn,
      nameKn: mpSample.nameKn,
      description: mpSample.descriptionEn,
      categoryId: mpSample.categoryId,
      categoryName: mpSample.categoryName,
      price: 65,
      pricePaise: 6500,
      stock: 15,
      unit: mpSample.unit,
      weightKg: 1,
      sku: 'SKU-UI-2',
      availability: 'IN_STOCK',
      isDraft: false,
    },
    {
      shopId: shop1._id,
      name: 'Honnavara Homemade Kokum Syrup',
      description: 'Local coastal kokum concentrate',
      categoryId: 'groceries',
      categoryName: 'Groceries & Staples',
      price: 160,
      pricePaise: 16000,
      stock: 10,
      unit: 'bottle',
      weightKg: 0.5,
      sku: 'SKU-CUSTOM-1',
      availability: 'IN_STOCK',
      isDraft: false,
      catalogSubmissionStatus: 'PENDING_REVIEW',
    },
  ]);

  const adminToken = await createSessionToken({ userId: String(adminUser._id), email: adminUser.email, name: adminUser.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });
  const ownerToken = await createSessionToken({ userId: String(owner1._id), email: owner1.email, name: owner1.name, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });

  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...process.env, PORT: String(PORT), MONGODB_URI: MONGO_URI }, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  const exePath = CHROME_CANDIDATES.find((c) => fs.existsSync(c));
  const browser = await chromium.launch({ executablePath: exePath, headless: true });

  try {
    await waitForServer(BASE_URL);

    // 1. Admin Screenshots
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await adminCtx.addCookies([{ name: 'lm_session', value: adminToken, domain: '127.0.0.1', path: '/' }]);
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${BASE_URL}/admin/master-catalog`, { waitUntil: 'domcontentloaded' });
    await adminPage.waitForTimeout(1200);
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-admin-master-catalog.png'), fullPage: true });

    await adminPage.fill('input[placeholder*="English Name"]', 'Byadgi Chilli Powder');
    await adminPage.fill('input[placeholder*="Kannada Name"]', 'ಬ್ಯಾಡಗಿ ಮೆಣಸಿನ ಪುಡಿ');
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-admin-create-master.png') });
    await adminPage.locator('[data-testid="admin-submissions-queue"]').screenshot({
      path: path.join(SCREENSHOT_DIR, 'phase12-admin-submissions-review.png'),
    });
    await adminCtx.close();

    // 2. Shop Owner Screenshots (Desktop)
    const shopCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await shopCtx.addCookies([{ name: 'lm_session', value: ownerToken, domain: '127.0.0.1', path: '/' }]);
    const shopPage = await shopCtx.newPage();
    await shopPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await shopPage.waitForTimeout(1200);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-shop-products-overview.png'), fullPage: true });

    // Open Custom Product modal for screenshot
    await shopPage.getByRole('button', { name: /Add New Product/i }).click();
    await shopPage.waitForTimeout(400);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-shop-custom-submit.png') });
    await shopPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await shopPage.waitForTimeout(1000);

    // Open Predefined Catalog modal, search, select 2 items
    await shopPage.getByRole('button', { name: /Select from Predefined Catalog/i }).click();
    await shopPage.waitForTimeout(800);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-shop-predefined-catalog.png') });

    const checkboxes = shopPage.locator('input[type="checkbox"]:not([disabled])');
    if ((await checkboxes.count()) >= 2) {
      await checkboxes.nth(0).check();
      await checkboxes.nth(1).check();
    }
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-shop-multi-select-prices.png') });
    await shopPage.getByRole('button', { name: /Save as Draft/i }).click();
    await shopPage.waitForTimeout(800);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-shop-draft-recovery.png'), fullPage: true });

    // Open Bulk CSV modal
    await shopPage.getByRole('button', { name: /Bulk Upload CSV/i }).click();
    await shopPage.waitForTimeout(400);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-shop-bulk-csv.png') });
    await shopPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await shopPage.waitForTimeout(1000);

    // Open Shop Template modal
    await shopPage.getByRole('button', { name: /Load Shop Template/i }).click();
    await shopPage.waitForTimeout(800);
    await shopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-shop-template-preview.png') });
    await shopCtx.close();

    // 3. Customer Cross-Shop Price Comparison + Mobile EN & KN Screenshots
    const custCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    const custPage = await custCtx.newPage();
    await custPage.goto(`${BASE_URL}/products/${p1._id}`, { waitUntil: 'domcontentloaded' });
    await custPage.waitForTimeout(1500);
    await custPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-customer-price-comparison.png'), fullPage: true });
    await custCtx.close();

    const mobileEnCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mobileEnCtx.addCookies([{ name: 'lm_session', value: ownerToken, domain: '127.0.0.1', path: '/' }]);
    const mobileEnPage = await mobileEnCtx.newPage();
    await mobileEnPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await mobileEnPage.waitForTimeout(1200);
    await mobileEnPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-mobile-en.png'), fullPage: true });
    await mobileEnCtx.close();

    const mobileKnCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mobileKnCtx.addCookies([
      { name: 'lm_session', value: ownerToken, domain: '127.0.0.1', path: '/' },
      { name: 'nammamart_lang', value: 'kn', domain: '127.0.0.1', path: '/' },
    ]);
    const mobileKnPage = await mobileKnCtx.newPage();
    await mobileKnPage.goto(`${BASE_URL}/business/products`, { waitUntil: 'domcontentloaded' });
    await mobileKnPage.waitForTimeout(1200);
    await mobileKnPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase12-mobile-kn.png'), fullPage: true });
    await mobileKnCtx.close();

    console.log('✓ Captured Phase 12 browser screenshots cleanly.');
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
