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
  const { CategoryModel } = await import('../models/Category');
  const { CategoryAttributeModel } = await import('../models/CategoryAttribute');
  const { PartnerProfileModel } = await import('../models/PartnerProfile');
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

  const [adminUser, custUser, partnerUser] = await UserModel.create([
    { name: 'Admin Ast UI', email: 'admin-ast-ui@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000501' },
    { name: 'Cust Ast UI', email: 'cust-ast-ui@test.local', passwordHash: 'x', role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE', phone: '9000000502' },
    { name: 'Partner Ast UI', email: 'partner-ast-ui@test.local', passwordHash: 'x', role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE', phone: '9000000503' },
  ]);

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
    identityChecked: true,
    identityCheckMethod: 'IN_PERSON',
    contactVerified: true,
    contactVerificationMethod: 'PHONE_CALL',
    vehicleType: 'TWO_WHEELER',
    maxWeightKg: 20,
    maxPackageCount: 10,
    isOnline: true,
    consentAcceptedAt: new Date(),
  });

  const loc = createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', state: 'Karnataka', country: 'India' });

  const reqDoc = await ShoppingRequestModel.create({
    requestCode: 'NP-REQ-UI01',
    customerId: String(custUser._id),
    customerName: custUser.name,
    requestType: 'CUSTOM_ONLY',
    status: 'QUOTED',
    quotationVersion: 1,
    quotationExpiresAt: new Date(Date.now() + 3600000),
    quotedSubtotalPaise: 15000,
    quotedDeliveryFeePaise: 3500,
    quotedGrandTotalPaise: 18500,
    items: [
      { itemId: 'ITM-1', productName: 'Activa Clutch Cable', categoryId: 'automobile', quantity: 1, unit: 'piece', status: 'AVAILABLE', confirmedTotalPaise: 15000, selectedMerchantName: 'Sri Ganesh Auto Spares' },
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
        items: [{ itemId: 'ITM-1', productName: 'Activa Clutch Cable', quantity: 1, unit: 'piece', approvedTotalPaise: 15000, referenceImageUrls: [] }],
        approvedSpendPaise: 15000,
        status: 'PENDING',
      },
    ],
  });

  await PurchaseAdvanceModel.create({
    advanceId: 'ADV-UI01',
    taskId: 'ATSK-UI01',
    requestId: String(reqDoc._id),
    partnerId: String(partnerUser._id),
    budgetDateKey: new Date().toISOString().slice(0, 10),
    authorizedAmountPaise: 16000,
    advancedAmountPaise: 16000,
    reimbursementStatus: 'ADVANCED',
    authorizedByAdminId: String(adminUser._id),
  });

  const adminToken = await createSessionToken({ userId: String(adminUser._id), email: adminUser.email, name: adminUser.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });
  const custToken = await createSessionToken({ userId: String(custUser._id), email: custUser.email, name: custUser.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });
  const partnerToken = await createSessionToken({ userId: String(partnerUser._id), email: partnerUser.email, name: partnerUser.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });

  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...process.env, PORT: String(PORT), MONGODB_URI: MONGO_URI }, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  const exePath = CHROME_CANDIDATES.find((c) => fs.existsSync(c));
  const browser = await chromium.launch({ executablePath: exePath, headless: true });

  try {
    await waitForServer(BASE_URL);

    // 1. Customer Request Anything & Quotation + Mobile EN & KN
    const cCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await cCtx.addCookies([{ name: 'lm_session', value: custToken, domain: '127.0.0.1', path: '/' }]);
    const cPage = await cCtx.newPage();
    await cPage.goto(`${BASE_URL}/customer/request-anything`, { waitUntil: 'domcontentloaded' });
    await cPage.waitForTimeout(1200);
    await cPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ast-customer-request-anything.png'), fullPage: true });
    await cCtx.close();

    // 2. Admin Assisted Shopping Sourcing, Missing Products & Purchase Funding
    const aCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await aCtx.addCookies([{ name: 'lm_session', value: adminToken, domain: '127.0.0.1', path: '/' }]);
    const aPage = await aCtx.newPage();
    await aPage.goto(`${BASE_URL}/admin/assisted-shopping`, { waitUntil: 'domcontentloaded' });
    await aPage.waitForTimeout(1200);
    await aPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ast-admin-dashboard.png'), fullPage: true });
    await aCtx.close();

    // 3. Partner Assisted Tasks
    const pCtx = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await pCtx.addCookies([{ name: 'lm_session', value: partnerToken, domain: '127.0.0.1', path: '/' }]);
    const pPage = await pCtx.newPage();
    await pPage.goto(`${BASE_URL}/partner/assisted`, { waitUntil: 'domcontentloaded' });
    await pPage.waitForTimeout(1200);
    await pPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ast-partner-tasks.png'), fullPage: true });
    await pCtx.close();

    // 4. Mobile EN & KN (390x844)
    const mEn = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mEn.addCookies([{ name: 'lm_session', value: custToken, domain: '127.0.0.1', path: '/' }]);
    const mEnPage = await mEn.newPage();
    await mEnPage.goto(`${BASE_URL}/customer/request-anything`, { waitUntil: 'domcontentloaded' });
    await mEnPage.waitForTimeout(1200);
    await mEnPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ast-mobile-en.png'), fullPage: true });
    await mEn.close();

    const mKn = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await mKn.addCookies([
      { name: 'lm_session', value: custToken, domain: '127.0.0.1', path: '/' },
      { name: 'nammamart_lang', value: 'kn', domain: '127.0.0.1', path: '/' },
    ]);
    const mKnPage = await mKn.newPage();
    await mKnPage.goto(`${BASE_URL}/customer/request-anything`, { waitUntil: 'domcontentloaded' });
    await mKnPage.waitForTimeout(1200);
    await mKnPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ast-mobile-kn.png'), fullPage: true });
    await mKn.close();

    console.log('✓ Captured Assisted Shopping browser screenshots cleanly.');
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
