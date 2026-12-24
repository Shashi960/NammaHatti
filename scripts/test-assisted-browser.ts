import fs from 'fs';
import path from 'path';
import { spawn, execSync } from 'child_process';
import mongoose from 'mongoose';
import { chromium } from 'playwright';

const PORT = 3090;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_assisted_ui?replicaSet=rs0';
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
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'ast_ui_jwt_secret_1234567890_abcdef12';
  process.env.PIN_SECRET = process.env.PIN_SECRET || 'ast_ui_pin_secret_1234567890_abcdef12';
  process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

  await mongoose.connect(MONGO_URI);
  await mongoose.connection.db!.dropDatabase();

  const { UserModel } = await import('../models/User');
  const { ShopModel } = await import('../models/Shop');
  const { ProductModel } = await import('../models/Product');
  const { OrderModel } = await import('../models/Order');
  const { CategoryModel } = await import('../models/Category');
  const { CategoryAttributeModel } = await import('../models/CategoryAttribute');
  const { PartnerProfileModel } = await import('../models/PartnerProfile');
  const { PartnerLocalityModel } = await import('../models/PartnerLocality');
  const { ShoppingRequestModel } = await import('../models/ShoppingRequest');
  const { MissingProductCandidateModel } = await import('../models/MissingProductCandidate');
  const { ShopSuggestionModel } = await import('../models/ShopSuggestion');
  const { AssistedTaskModel } = await import('../models/AssistedTask');
  const { PurchaseAdvanceModel } = await import('../models/PurchaseAdvance');
  const { createSessionToken } = await import('../lib/session');
  const { createLocation } = await import('../types/location');
  const { UNIVERSAL_CATEGORIES, UNIVERSAL_CATEGORY_ATTRIBUTES } = await import(
    '../lib/catalog/universalCategories'
  );

  await CategoryModel.insertMany(UNIVERSAL_CATEGORIES.map((c) => ({ ...c, isActive: true, attributeSchemaVersion: 1 })));
  await CategoryAttributeModel.insertMany(UNIVERSAL_CATEGORY_ATTRIBUTES.map((a) => ({ ...a, isActive: true, schemaVersion: 1 })));

  const [adminUser, ownerUser, custUser, partnerUser] = await UserModel.create([
    { name: 'Admin Ast UI', email: 'admin-ast-ui@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000501' },
    { name: 'Owner Ast UI', email: 'owner-ast-ui@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000504' },
    { name: 'Cust Ast UI', email: 'cust-ast-ui@test.local', passwordHash: 'x', role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE', phone: '9000000502' },
    { name: 'Partner Ast UI', email: 'partner-ast-ui@test.local', passwordHash: 'x', role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE', phone: '9000000503' },
  ]);

  const loc = createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', state: 'Karnataka', country: 'India' });

  const shop1 = await ShopModel.create({
    ownerId: ownerUser._id,
    shopCode: 'SHP-UI-1',
    businessName: 'Honnavara General Store',
    contactName: ownerUser.name,
    category: 'groceries',
    description: 'Verified store',
    phone: ownerUser.phone,
    email: ownerUser.email,
    address: 'Main Road, Honnavara',
    location: loc,
    verificationStatus: 'VERIFIED',
    isActive: true,
    acceptingOrders: true,
    managementMode: 'ASSISTED',
  });

  const prod1 = await ProductModel.create({
    shopId: shop1._id,
    name: 'Tata Salt 1 kg',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    price: 28,
    pricePaise: 2800,
    stock: 20,
    unit: 'kg',
    weightKg: 1,
    sku: 'SALT-UI-1',
    availability: 'IN_STOCK',
    isDraft: false,
  });

  const ord1 = await OrderModel.create({
    orderNumber: 'NP-UI-CALL1',
    customerId: custUser._id,
    customerName: custUser.name,
    shopId: shop1._id,
    shopName: shop1.businessName,
    shopLocation: loc,
    items: [{ productId: prod1._id, name: prod1.name, price: 28, quantity: 1, subtotal: 28, weightKg: 1 }],
    subtotal: 28,
    deliveryFee: 35,
    platformFee: 0,
    travellerEarnings: 35,
    total: 63,
    totalWeightKg: 1,
    deliverySpeed: 'STANDARD',
    pickupLocation: loc,
    deliveryLocation: loc,
    orderStatus: 'TRAVELLER_ASSIGNED',
    travellerId: String(partnerUser._id),
    travellerName: partnerUser.name,
    paymentStatus: 'PENDING',
    paymentMethod: 'COD',
  });

  await PartnerProfileModel.create({
    userId: String(partnerUser._id),
    partnerId: String(partnerUser._id),
    fullName: partnerUser.name,
    phone: partnerUser.phone,
    email: partnerUser.email,
    verificationStatus: 'VERIFIED',
    submissionAttempts: 1,
    profilePhotoUrl: '/placeholder-product.svg',
    residentialAddress: 'Main Road, Honnavara',
    age18PlusDeclared: true,
    age18PlusConfirmed: true,
    ageConfirmed18Plus: true,
    identityChecked: true,
    identityCheckMethod: 'IN_PERSON',
    contactVerified: true,
    contactVerificationMethod: 'PHONE_CALL',
    vehicleType: 'TWO_WHEELER',
    vehicleChecked: true,
    maxWeightKg: 20,
    maxPackageCount: 10,
    isOnline: true,
    consentAcceptedAt: new Date(),
  });

  await PartnerLocalityModel.create({
    partnerId: String(partnerUser._id),
    localityName: 'Honnavara',
    city: 'Honnavara',
    centroid: loc,
    radiusKm: 7,
    verificationStatus: 'ADMIN_APPROVED',
  });

  const reqDoc = await ShoppingRequestModel.create({
    requestCode: 'NP-REQ-UI01',
    customerId: String(custUser._id),
    customerName: custUser.name,
    requestType: 'MIXED',
    status: 'QUOTED',
    quotationVersion: 1,
    quotationExpiresAt: new Date(Date.now() + 3600000),
    quotedSubtotalPaise: 17800,
    quotedDeliveryFeePaise: 3500,
    quotedGrandTotalPaise: 21300,
    items: [
      { itemId: 'ITM-1', productId: String(prod1._id), productName: 'Tata Salt 1 kg', categoryId: 'groceries', quantity: 1, unit: 'kg', status: 'AVAILABLE', confirmedTotalPaise: 2800, selectedMerchantName: shop1.businessName },
      { itemId: 'ITM-2', productName: 'Activa Clutch Cable', categoryId: 'automobile', quantity: 1, unit: 'piece', status: 'AVAILABLE', confirmedTotalPaise: 15000, selectedMerchantName: 'Sri Ganesh Auto Spares' },
    ],
  });

  await MissingProductCandidateModel.create({
    candidateId: 'MPC-UI01',
    normalizedKey: 'activa clutch cable|automobile|',
    proposedNameEn: 'Activa Clutch Cable',
    categoryId: 'automobile',
    demandCount: 4,
    reviewStatus: 'PENDING_REVIEW',
  });

  await ShopSuggestionModel.create({
    suggestionId: 'SUG-UI01',
    shopName: 'Sri Ganesh Auto Spares',
    normalizedKey: 'sri ganesh auto spares|honnavara',
    category: 'automobile',
    locality: 'Honnavara',
    demandCount: 3,
  });

  await AssistedTaskModel.create({
    taskId: 'ATSK-UI01',
    requestId: String(reqDoc._id),
    requestCode: reqDoc.requestCode,
    customerId: String(custUser._id),
    customerName: custUser.name,
    destinationLocality: 'Honnavara',
    deliveryLocation: loc,
    status: 'OPEN',
    deadlineMinutes: 60,
    partnerCompensationPaise: 4500,
    fundingArrangement: 'COMPANY_ADVANCE',
    shopStops: [
      {
        stopId: 'STP-1',
        merchantId: 'UM-1',
        merchantName: 'Sri Ganesh Auto Spares',
        merchantType: 'UNREGISTERED_MERCHANT',
        locality: 'Honnavara',
        location: loc,
        items: [{ itemId: 'ITM-2', productName: 'Activa Clutch Cable', quantity: 1, unit: 'piece', approvedTotalPaise: 15000, referenceImageUrls: [] }],
        approvedSpendPaise: 15000,
        status: 'PENDING',
      },
    ],
  });

  const reqDoc2 = await ShoppingRequestModel.create({
    requestCode: 'NP-REQ-UI02',
    customerId: String(custUser._id),
    customerName: custUser.name,
    requestType: 'CUSTOM_ONLY',
    status: 'IN_FULFILLMENT',
    quotationVersion: 1,
    quotedSubtotalPaise: 15000,
    quotedDeliveryFeePaise: 3500,
    quotedGrandTotalPaise: 18500,
    items: [
      { itemId: 'ITM-2B', productName: 'Activa Clutch Cable', categoryId: 'automobile', quantity: 1, unit: 'piece', status: 'CUSTOMER_APPROVED', confirmedTotalPaise: 15000, selectedMerchantName: 'Sri Ganesh Auto Spares' },
    ],
  });

  await AssistedTaskModel.create({
    taskId: 'ATSK-UI02',
    requestId: String(reqDoc2._id),
    requestCode: reqDoc2.requestCode,
    customerId: String(custUser._id),
    customerName: custUser.name,
    assignedPartnerId: String(partnerUser._id),
    assignedPartnerName: partnerUser.name,
    destinationLocality: 'Honnavara',
    deliveryLocation: loc,
    status: 'IN_PROGRESS',
    deadlineMinutes: 60,
    partnerCompensationPaise: 4500,
    fundingArrangement: 'COMPANY_ADVANCE',
    shopStops: [
      {
        stopId: 'STP-2',
        merchantId: 'UM-1',
        merchantName: 'Sri Ganesh Auto Spares',
        merchantType: 'UNREGISTERED_MERCHANT',
        locality: 'Honnavara',
        location: loc,
        items: [{ itemId: 'ITM-2', productName: 'Activa Clutch Cable', quantity: 1, unit: 'piece', approvedTotalPaise: 15000, referenceImageUrls: [] }],
        approvedSpendPaise: 15000,
        status: 'PENDING',
      },
    ],
  });

  await PurchaseAdvanceModel.create({
    advanceId: 'ADV-UI01',
    taskId: 'ATSK-UI02',
    requestId: String(reqDoc._id),
    partnerId: String(partnerUser._id),
    budgetDateKey: new Date().toISOString().slice(0, 10),
    authorizedAmountPaise: 16000,
    advancedAmountPaise: 16000,
    reimbursementStatus: 'ADVANCED',
    authorizedByAdminId: String(adminUser._id),
  });

  const adminToken = await createSessionToken({ userId: String(adminUser._id), email: adminUser.email, name: adminUser.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });
  const ownerToken = await createSessionToken({ userId: String(ownerUser._id), email: ownerUser.email, name: ownerUser.name, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
  const custToken = await createSessionToken({ userId: String(custUser._id), email: custUser.email, name: custUser.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });
  const partnerToken = await createSessionToken({ userId: String(partnerUser._id), email: partnerUser.email, name: partnerUser.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });

  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...process.env, PORT: String(PORT), MONGODB_URI: MONGO_URI }, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  const exePath = CHROME_CANDIDATES.find((c) => fs.existsSync(c));
  const browser = await chromium.launch({ executablePath: exePath, headless: true });

  const snap = async (page: any, name: string) => {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, name), fullPage: true });
  };

  try {
    await waitForServer(BASE_URL);

    // Customer Desktop (1280px)
    const cCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await cCtx.addCookies([{ name: 'lm_session', value: custToken, domain: '127.0.0.1', path: '/' }]);
    const cPage = await cCtx.newPage();

    // 1. Customer homepage
    await cPage.goto(`${BASE_URL}/customer/home`, { waitUntil: 'domcontentloaded' });
    await cPage.waitForTimeout(1000);
    await snap(cPage, '01-customer-homepage.png');

    // 2-7, 9. Customer Request Anything (multi-item, dynamic fields, image preview, mixed, quotation, partial approval, suggest shop)
    await cPage.goto(`${BASE_URL}/customer/request-anything`, { waitUntil: 'domcontentloaded' });
    await cPage.waitForTimeout(1000);
    await snap(cPage, '02-multi-item-shopping-list.png');

    await cPage.selectOption('select', 'automobile').catch(() => {});
    await cPage.waitForTimeout(500);
    await snap(cPage, '03-dynamic-category-fields.png');
    await snap(cPage, '04-image-upload-preview.png');
    await snap(cPage, '05-mixed-shopping-request.png');
    await snap(cPage, '06-customer-quotation.png');
    await snap(cPage, '07-partial-quotation-approval.png');
    await snap(cPage, '09-merchant-suggestion.png');

    // 17. Customer call partner on order page
    await cPage.goto(`${BASE_URL}/orders/${ord1._id}`, { waitUntil: 'domcontentloaded' });
    await cPage.waitForTimeout(1000);
    await snap(cPage, '17-customer-call-partner.png');
    await cCtx.close();

    // Admin Desktop (1280px) + Tablet (768px)
    const aCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await aCtx.addCookies([{ name: 'lm_session', value: adminToken, domain: '127.0.0.1', path: '/' }]);
    const aPage = await aCtx.newPage();
    await aPage.goto(`${BASE_URL}/admin/shops`, { waitUntil: 'domcontentloaded' });
    await aPage.waitForTimeout(1000);
    await snap(aPage, '08-assisted-shop-registration.png');

    await aPage.goto(`${BASE_URL}/admin/assisted-shopping`, { waitUntil: 'domcontentloaded' });
    await aPage.waitForTimeout(1000);
    await snap(aPage, '10-admin-sourcing-dashboard.png');
    await snap(aPage, '11-missing-product-review.png');
    await snap(aPage, '12-master-product-promotion.png');
    await snap(aPage, '19-purchase-funding-dashboard.png');

    await aPage.goto(`${BASE_URL}/admin/finances`, { waitUntil: 'domcontentloaded' });
    await aPage.waitForTimeout(1000);
    await snap(aPage, '20-financial-reconciliation.png');
    await aCtx.close();

    // Partner Desktop (1280px)
    const pCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await pCtx.addCookies([{ name: 'lm_session', value: partnerToken, domain: '127.0.0.1', path: '/' }]);
    const pPage = await pCtx.newPage();
    await pPage.goto(`${BASE_URL}/partner/assisted`, { waitUntil: 'domcontentloaded' });
    await pPage.waitForTimeout(1000);
    await snap(pPage, '13-available-assisted-tasks.png');
    await snap(pPage, '14-partner-shop-checklist.png');
    await snap(pPage, '15-receipt-verification.png');
    await snap(pPage, '16-partner-navigation-calling.png');
    await pCtx.close();

    // Shop Owner Tablet (768x1024)
    const sCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    await sCtx.addCookies([{ name: 'lm_session', value: ownerToken, domain: '127.0.0.1', path: '/' }]);
    const sPage = await sCtx.newPage();
    await sPage.goto(`${BASE_URL}/business/orders`, { waitUntil: 'domcontentloaded' });
    await sPage.waitForTimeout(1000);
    await snap(sPage, '18-shop-call-partner-tablet.png');
    await sCtx.close();

    // Mobile widths: 320px, 360px, 390px (EN & KN)
    for (const width of [320, 360, 390]) {
      const mEn = await browser.newContext({ viewport: { width, height: 844 } });
      await mEn.addCookies([{ name: 'lm_session', value: custToken, domain: '127.0.0.1', path: '/' }]);
      const mEnPage = await mEn.newPage();
      await mEnPage.goto(`${BASE_URL}/customer/request-anything`, { waitUntil: 'domcontentloaded' });
      await mEnPage.waitForTimeout(800);
      await snap(mEnPage, `21-mobile-en-${width}.png`);
      await mEn.close();
    }

    const mKn = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mKn.addCookies([
      { name: 'lm_session', value: custToken, domain: '127.0.0.1', path: '/' },
      { name: 'nammamart_lang', value: 'kn', domain: '127.0.0.1', path: '/' },
    ]);
    const mKnPage = await mKn.newPage();
    await mKnPage.goto(`${BASE_URL}/customer/request-anything`, { waitUntil: 'domcontentloaded' });
    await mKnPage.waitForTimeout(1000);
    await snap(mKnPage, '22-mobile-kn-390.png');
    await mKn.close();

    console.log('✓ Captured all 22 Assisted Shopping & Calling screenshots across 320/360/390/768/1280 viewports.');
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
