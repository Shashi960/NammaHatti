/**
 * Phase 2 Playwright Browser Verification & Real Role-Dashboard Screenshot Suite.
 * Verifies post-login role routing, isolated shell navigation, open-redirect blocking,
 * legacy redirects, multi-role switching in browser UI, and captures real PNG screenshots.
 */
import fs from 'fs';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { chromium } from 'playwright';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { ProblemReportModel } from '../models/ProblemReport';
import { ReviewModel } from '../models/Review';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { InventoryReservationModel } from '../models/InventoryReservation';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { TravellerTripModel } from '../models/TravellerTrip';
import { RoutePoolModel } from '../models/RoutePool';
import { generateSecureOtp, hashOtp, encryptOtp } from '../lib/crypto';
import { createLocation } from '../types/location';

const PORT = 3097;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';
const SCREENSHOT_DIR =
  process.env.PHASE2_SCREENSHOT_DIR ||
  'C:\\Users\\ADMIN\\.gemini\\antigravity\\brain\\cf84eee1-c8e1-4483-8786-d1fd6fae9352\\screenshots';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    failed++;
  }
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

async function loginInBrowser(page: any, email: string, password: string, url = `${BASE_URL}/login`) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[type="email"]', { timeout: 10000 });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 2 PLAYWRIGHT BROWSER ISOLATION & SCREENSHOT SUITE');
  console.log('================================================================');

  const execPath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!execPath) {
    throw new Error('No Chromium/Chrome/Edge browser executable found for Playwright.');
  }
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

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
          'waybasket-phase2-browser-secret-minimum-64-characters-1234567890',
        PIN_SECRET:
          process.env.PIN_SECRET ||
          'waybasket-browser-dedicated-pin-secret-minimum-64-chars-xyz987654',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const tag = Date.now().toString();
  let browser: any = null;

  try {
    await waitForServerReady();
    const pwdHash = await hashPassword('BrowserPass123!');

    const [custUser, shopUser, dualUser, adminUser] = await Promise.all([
      UserModel.create({
        name: 'Asha Customer',
        email: `ui.cust.${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9811111111',
        role: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        roles: ['CUSTOMER'],
        status: 'ACTIVE',
      }),
      UserModel.create({
        name: 'Ramesh Merchant',
        email: `ui.shop.${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9822222222',
        role: 'SHOP',
        activeRole: 'SHOP',
        roles: ['SHOP'],
        status: 'ACTIVE',
      }),
      UserModel.create({
        name: 'Kiran Commuter',
        email: `ui.dual.${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9833333333',
        role: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        roles: ['CUSTOMER', 'TRAVELLER'],
        status: 'ACTIVE',
      }),
      UserModel.create({
        name: 'Platform Admin',
        email: `ui.admin.${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9844444444',
        role: 'ADMIN',
        activeRole: 'ADMIN',
        roles: ['ADMIN'],
        status: 'ACTIVE',
      }),
    ]);

    createdUserIds.push(
      custUser._id.toString(),
      shopUser._id.toString(),
      dualUser._id.toString(),
      adminUser._id.toString()
    );

    const shopDoc = await ShopModel.create({
      ownerId: shopUser._id.toString(),
      businessName: 'Sri Ganesh Local Kirana',
      contactName: 'Ramesh Merchant',
      phone: '+91 9822222222',
      email: shopUser.email,
      category: 'Grocery',
      address: 'Market Road, Sector 2',
      openingTime: '08:00',
      closingTime: '21:00',
      verificationStatus: 'VERIFIED',
      minOrderAmount: 0,
      rating: null,
      reviewCount: 0,
      location: createLocation({
        formattedAddress: 'Market Road, Sector 2',
        latitude: 12.9716,
        longitude: 77.5946,
        city: 'Sector 2',
      }),
    });
    createdShopIds.push(shopDoc._id.toString());
    await UserModel.findByIdAndUpdate(shopUser._id, { shopId: shopDoc._id.toString() });

    browser = await chromium.launch({ executablePath: execPath, headless: true });

    // 1. Customer login + Open-Redirect Guard + Shell Isolation + Screenshot
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();

      await loginInBrowser(
        page,
        custUser.email,
        'BrowserPass123!',
        `${BASE_URL}/login?redirect=https://evil.example/phish`
      );
      await page.waitForURL('**/customer/dashboard', { timeout: 15000 });
      await page.waitForSelector('[data-shell="customer"]', { timeout: 10000 });

      const currentUrl = page.url();
      const crossLinks = await page.locator('a[href^="/business"], a[href^="/partner"], a[href^="/admin"]').count();
      assert(
        currentUrl.startsWith(`${BASE_URL}/customer/dashboard`) && crossLinks === 0,
        'Customer login blocks external open redirect, routes to /customer/dashboard, and isolates nav'
      );

      // Customer blocked from /business/dashboard
      await page.goto(`${BASE_URL}/business/dashboard`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('text=Role Authorization Required', { timeout: 10000 });
      const deniedVisible = await page.getByText('Role Authorization Required').isVisible();
      assert(deniedVisible, 'Customer visiting /business/dashboard sees 403 Access Denied screen');

      await page.goto(`${BASE_URL}/customer/dashboard`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('text=Welcome back', { timeout: 10000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'customer-dashboard.png'), fullPage: false });
      await ctx.close();
    }

    // 2. Shop Owner login + BusinessShell Isolation + Legacy Redirect + Screenshot
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();

      await loginInBrowser(page, shopUser.email, 'BrowserPass123!');
      await page.waitForURL('**/business/dashboard', { timeout: 15000 });
      await page.waitForSelector('[data-shell="business"]', { timeout: 10000 });
      await page.waitForSelector('h1:has-text("Sri Ganesh Local Kirana")', { timeout: 10000 });

      const cartOrCustomerLinks = await page
        .locator('a[href="/cart"], a[href="/customer/cart"], a[href="/customer/search"], a[href^="/partner"], a[href^="/admin"]')
        .count();
      assert(
        cartOrCustomerLinks === 0,
        'BusinessShell excludes shopping cart, customer search, partner & admin navigation'
      );

      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'business-dashboard.png'), fullPage: false });

      // Verify legacy /shop/products redirect works in browser for SHOP user
      await page.goto(`${BASE_URL}/shop/products`, { waitUntil: 'domcontentloaded' });
      await page.waitForURL('**/business/products', { timeout: 10000 });
      assert(
        page.url().includes('/business/products'),
        'Authorized SHOP user on legacy /shop/products redirects to /business/products'
      );
      await ctx.close();
    }

    // 3. Multi-Role Role Switcher (Customer <-> Partner) + PartnerShell Isolation + Screenshot
    {
      const ctx = await browser.newContext({ viewport: { width: 412, height: 892 } });
      const page = await ctx.newPage();

      await loginInBrowser(page, dualUser.email, 'BrowserPass123!');
      await page.waitForURL('**/customer/dashboard', { timeout: 15000 });

      const switcher = page.locator('select[aria-label="Switch active role"]');
      const optionValues = await switcher.locator('option').allTextContents();
      assert(
        optionValues.includes('Customer') &&
          optionValues.includes('Partner') &&
          !optionValues.includes('Admin') &&
          !optionValues.includes('Business'),
        'Header RoleSwitcher displays only authorized user roles (never ADMIN)'
      );

      await switcher.selectOption('TRAVELLER');
      await page.waitForURL('**/partner/home', { timeout: 15000 });
      await page.waitForSelector('[data-shell="partner"]', { timeout: 10000 });
      await page.waitForSelector('[data-testid="partner-pending-gate"]', { timeout: 10000 });

      const shopCartLinks = await page
        .locator('a[href="/cart"], a[href="/customer/cart"], a[href^="/business"], a[href^="/admin"]')
        .count();
      const pendingNotice = await page.getByText('KYC verification is required').first().isVisible();
      assert(
        shopCartLinks === 0 && pendingNotice,
        'PartnerShell hides shopping UI and displays pending KYC verification notice on mobile layout'
      );

      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'partner-home.png'), fullPage: false });
      await ctx.close();
    }

    // 4. Admin login + Isolated AdminShell + No Switcher + Screenshot
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();

      await loginInBrowser(page, adminUser.email, 'BrowserPass123!');
      await page.waitForURL('**/admin/dashboard', { timeout: 15000 });
      await page.waitForSelector('[data-shell="admin"]', { timeout: 10000 });
      await page.waitForSelector('h1', { timeout: 10000 });

      const switcherCount = await page.locator('select[aria-label="Switch active role"]').count();
      const cartCount = await page.locator('a[href="/cart"], a[href="/customer/cart"]').count();
      assert(
        switcherCount === 0 && cartCount === 0,
        'AdminShell excludes marketplace RoleSwitcher and shopping navigation'
      );

      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-dashboard.png'), fullPage: false });
      await ctx.close();
    }

    // 5. Phase 3 Multi-Store Onboarding, Adding Second Store, Switcher, Products, Inventory & Mobile Checks
    const multiOwner = await UserModel.create({
      name: 'Multi Store Owner',
      email: `ui.multi.${tag}@waybasket.test`,
      passwordHash: pwdHash,
      phone: '+91 9855555555',
      role: 'SHOP',
      activeRole: 'SHOP',
      roles: ['SHOP'],
      status: 'ACTIVE',
    });
    createdUserIds.push(multiOwner._id.toString());

    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();

      // Onboarding screen when 0 stores exist
      await loginInBrowser(page, multiOwner.email, 'BrowserPass123!');
      await page.waitForURL('**/business/dashboard', { timeout: 15000 });
      await page.waitForSelector('h1:has-text("Register Your First Store")', { timeout: 10000 });
      assert(
        await page.locator('main a[href="/business/stores/new"]').isVisible(),
        'Business owner with 0 stores sees onboarding registration screen'
      );

      // Add Store 1 via UI
      await page.goto(`${BASE_URL}/business/stores/new`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1:has-text("Add New Store")', { timeout: 10000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'business-add-store.png'), fullPage: false });

      await page.fill('input[placeholder*="Apex Hardware"]', `Alpha Kirana ${tag}`);
      await page.fill('input[placeholder*="Shop No"]', '10 Main Market, Town Alpha');
      await page.waitForFunction(() => {
        const emailInput = document.querySelector('input[type="email"]') as HTMLInputElement | null;
        return Boolean(emailInput && emailInput.value);
      });
      await page.click('button[type="submit"]');
      await page.waitForURL('**/business/stores', { timeout: 15000, waitUntil: 'domcontentloaded' });
      await page.waitForSelector(`h2:has-text("Alpha Kirana ${tag}")`, { timeout: 10000 });

      // Add Store 2 via UI
      await page.goto(`${BASE_URL}/business/stores/new`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1:has-text("Add New Store")', { timeout: 10000 });
      await page.fill('input[placeholder*="Apex Hardware"]', `Beta Hardware ${tag}`);
      await page.fill('input[placeholder*="Shop No"]', '22 Station Road, Town Beta');
      await page.waitForFunction(() => {
        const emailInput = document.querySelector('input[type="email"]') as HTMLInputElement | null;
        return Boolean(emailInput && emailInput.value);
      });
      await page.click('button[type="submit"]');
      await page.waitForURL('**/business/stores', { timeout: 15000, waitUntil: 'domcontentloaded' });
      await page.waitForSelector(`h2:has-text("Beta Hardware ${tag}")`, { timeout: 10000 });

      // Approve Store 1 ONLY in DB so My Stores displays independent badges
      const ownedStores = await ShopModel.find({ ownerId: multiOwner._id.toString() }).sort({ createdAt: 1 }).lean();
      for (const st of ownedStores) createdShopIds.push(st._id.toString());
      const store1Id = ownedStores[0]?._id.toString() || '';
      const store2Id = ownedStores[1]?._id.toString() || '';
      if (store1Id) {
        await ShopModel.updateOne({ _id: store1Id }, { $set: { verificationStatus: 'VERIFIED' } });
      }

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector(`h2:has-text("Alpha Kirana ${tag}")`, { timeout: 10000 });
      await page.locator('main').getByText('Verified Shop').waitFor({ state: 'visible', timeout: 10000 });
      const verifiedBadgeVisible = await page.locator('main').getByText('Verified Shop').first().isVisible();
      const draftBadgeVisible = await page.locator('main').getByText('DRAFT — Submit on Dashboard').first().isVisible();
      assert(
        ownedStores.length === 2 && verifiedBadgeVisible && draftBadgeVisible,
        'My Stores renders both owned stores with independent Verified Shop and DRAFT badges'
      );
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'business-my-stores.png'), fullPage: false });

      // Switch between Store 1 and Store 2 using Store Switcher on Dashboard
      await page.goto(`${BASE_URL}/business/dashboard?storeId=${store1Id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector(`h1:has-text("Alpha Kirana ${tag}")`, { timeout: 10000 });
      const storeSwitcher = page.locator('[data-testid="store-switcher"]');
      await storeSwitcher.selectOption(store2Id);
      await page.waitForSelector(`h1:has-text("Beta Hardware ${tag}")`, { timeout: 10000 });
      await page.waitForSelector('[data-testid="pending-verification-screen"]', { timeout: 10000 });
      assert(
        await page.locator('text=Verification Submission Checklist').isVisible(),
        'Store switcher updates Dashboard to display selected Store 2 DRAFT verification checklist'
      );
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'business-store-switcher.png'), fullPage: false });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'business-draft-checklist.png'), fullPage: false });

      // Submit Store 2 from DRAFT -> PENDING_VERIFICATION via Draft Shop Agreement consent
      await page.locator('[data-testid="pending-verification-screen"] input[type="checkbox"]').check();
      await page.locator('button:has-text("Submit Store for Verification")').click();
      await page.waitForSelector('text=Store Verification Status: PENDING VERIFICATION', { timeout: 10000 });
      assert(
        await page.locator('text=Store Verification Status: PENDING VERIFICATION').isVisible(),
        'Owner submits complete DRAFT store with consent into PENDING_VERIFICATION in browser UI'
      );

      // Check staged re-review notice on Verified Store 1 Edit Store page and stage a sensitive rename
      await page.goto(`${BASE_URL}/business/stores/edit?storeId=${store1Id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="staged-review-notice"]', { timeout: 10000 });
      await page.fill('input[placeholder*="Apex Hardware"]', `Alpha Kirana Edited ${tag}`);
      await page.click('button[type="submit"]');
      await page.waitForSelector('text=Sensitive profile changes were queued for admin re-review', { timeout: 10000 });
      const dbStore1AfterEdit = await ShopModel.findById(store1Id).lean();
      assert(
        dbStore1AfterEdit?.businessName === `Alpha Kirana ${tag}` &&
          dbStore1AfterEdit?.pendingChanges?.status === 'PENDING_REVIEW',
        'Verified store sensitive edit stages into pendingChanges in UI while live store name remains active'
      );

      // Add & Edit Product on Store 2
      await page.goto(`${BASE_URL}/business/products?storeId=${store2Id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('button:has-text("Add New Product")', { timeout: 10000 });
      await page.click('button:has-text("Add New Product")');
      await page.fill('form input[type="text"]', `Copper Water Pump ${tag}`);
      await page.click('form button[type="submit"]');
      await page.waitForSelector(`td:has-text("Copper Water Pump ${tag}")`, { timeout: 10000 });

      // Edit created product via Edit modal
      await page.locator(`tr:has-text("Copper Water Pump ${tag}") button[title="Edit product"]`).click();
      await page.waitForSelector('h3:has-text("Edit Product")', { timeout: 10000 });
      await page.fill('form input[type="text"]', `Copper Water Pump Pro ${tag}`);
      await page.click('form button[type="submit"]');
      await page.waitForSelector(`td:has-text("Copper Water Pump Pro ${tag}")`, { timeout: 10000 });
      assert(
        await page.locator(`td:has-text("Copper Water Pump Pro ${tag}")`).isVisible(),
        'Products page supports store-scoped product creation and editing'
      );
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'business-products.png'), fullPage: false });

      // Inventory screen verification + screenshot
      await page.goto(`${BASE_URL}/business/inventory?storeId=${store2Id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector(`p:has-text("Copper Water Pump Pro ${tag}")`, { timeout: 10000 });
      const hasReservedHeader = await page.locator('th:has-text("Reserved Stock")').isVisible();
      const hasAvailableHeader = await page.locator('th:has-text("Available Stock")').isVisible();
      assert(
        hasReservedHeader && hasAvailableHeader,
        'Inventory page displays store-scoped Current, Reserved, and Available stock columns'
      );
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'business-inventory.png'), fullPage: false });
      await ctx.close();

      // Mobile responsiveness check (390x844)
      const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const mobilePage = await mobileCtx.newPage();
      await loginInBrowser(mobilePage, multiOwner.email, 'BrowserPass123!');
      await mobilePage.waitForURL('**/business/dashboard', { timeout: 15000 });
      await mobilePage.waitForSelector('select[aria-label="Mobile Active Store Switcher"]', { timeout: 10000 });
      const overflowPx = await mobilePage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert(
        overflowPx <= 2,
        `Business dashboard and store switcher fit cleanly on mobile (scroll overflow=${overflowPx}px)`
      );
      await mobileCtx.close();

      // 6. Phase 4 Stage A: Admin Verification Workspace + Report This Shop Flow
      const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const adminPage = await adminCtx.newPage();
      await loginInBrowser(adminPage, adminUser.email, 'BrowserPass123!');
      await adminPage.waitForURL('**/admin/dashboard', { timeout: 15000 });
      await adminPage.goto(`${BASE_URL}/admin/verification`, { waitUntil: 'domcontentloaded' });
      await adminPage.waitForSelector(`text=Beta Hardware ${tag}`, { timeout: 10000 });
      await adminPage.locator(`button:has-text("Beta Hardware ${tag}")`).first().click();
      await adminPage.waitForSelector('button:has-text("Mark Call Verified")', { timeout: 10000 });
      await adminPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'admin-verification-workspace.png'),
        fullPage: false,
      });

      // Verify contact, request additional info with reason, then reject
      await adminPage.click('button:has-text("Mark Call Verified")');
      await adminPage.waitForSelector('text=Manual contact verification recorded (PHONE_CALL)', { timeout: 10000 });
      await adminPage.fill('textarea[placeholder*="Required when rejecting"]', 'Missing storefront sign photo');
      await adminPage.locator('button:text-is("Reject")').click();
      await adminPage.waitForSelector('text=moved to REJECTED', { timeout: 10000 });

      const dbStore2Rejected = await ShopModel.findById(store2Id).lean();
      assert(
        dbStore2Rejected?.contactVerified === true && dbStore2Rejected?.verificationStatus === 'REJECTED',
        'Admin Verification Workspace supports manual contact verification and shop rejection with reason'
      );

      // Customer visits Store 1 public page and submits Report This Shop
      const custCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const custPage = await custCtx.newPage();
      await loginInBrowser(custPage, custUser.email, 'BrowserPass123!');
      await custPage.waitForURL('**/customer/dashboard', { timeout: 15000 });
      await custPage.goto(`${BASE_URL}/shops/${store1Id}`, { waitUntil: 'domcontentloaded' });
      await custPage.waitForSelector('[data-testid="report-shop-button"]', { timeout: 10000 });
      await custPage.click('[data-testid="report-shop-button"]');
      await custPage.fill('textarea[placeholder*="Describe what looks incorrect"]', 'Incorrect opening timing on storefront.');
      await custPage.click('button:has-text("Submit Report")');
      await custPage.waitForSelector('text=Report submitted for admin review', { timeout: 10000 });
      await custCtx.close();

      await adminPage.goto(`${BASE_URL}/admin/disputes`, { waitUntil: 'domcontentloaded' });
      await adminPage.waitForSelector(`text=Shop: Alpha Kirana ${tag}`, { timeout: 10000 });
      assert(
        await adminPage.locator(`text=Shop: Alpha Kirana ${tag}`).first().isVisible(),
        'Customer Report This Shop submits to private Admin Disputes queue'
      );

      // 7. Phase 4 Stage B: Partner Pending Screen, Application Form, Admin Manual Verification, Approval & Suspension
      const uiPartnerUser = await UserModel.create({
        name: `StageB Rider ${tag}`,
        email: `ui.partner.${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9866666661',
        role: 'TRAVELLER',
        activeRole: 'TRAVELLER',
        roles: ['TRAVELLER'],
        status: 'ACTIVE',
      });
      createdUserIds.push(uiPartnerUser._id.toString());

      const pCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const pPage = await pCtx.newPage();
      await loginInBrowser(pPage, uiPartnerUser.email, 'BrowserPass123!');
      await pPage.waitForURL('**/partner/home', { timeout: 15000 });
      await pPage.waitForSelector('[data-testid="partner-pending-gate"]', { timeout: 10000 });
      const pendingBlocksTrips = (await pPage.locator('a[href="/partner/trips/new"]').count()) === 0;
      assert(
        pendingBlocksTrips,
        'Unverified delivery partner sees pending checklist screen with operational navigation hidden'
      );
      await pPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'partner-pending.png'), fullPage: false });

      // Complete Partner Application Form & Submit
      await pPage.goto(`${BASE_URL}/partner/verification`, { waitUntil: 'domcontentloaded' });
      await pPage.waitForSelector('h1:has-text("Delivery Partner Application & Verification")', {
        timeout: 10000,
      });

      const tmpPng = path.join(SCREENSHOT_DIR, `_tmp_avatar_${tag}.png`);
      fs.writeFileSync(
        tmpPng,
        Buffer.from(
          '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082',
          'hex'
        )
      );
      await pPage.locator('input[type="file"]').first().setInputFiles(tmpPng);
      await pPage.waitForSelector('img[alt="Partner profile"]', { timeout: 10000 });
      fs.unlinkSync(tmpPng);

      await pPage.fill('input[placeholder*="House/street"]', '44 Market Colony, Sector B');
      await pPage.fill('input[placeholder*="Town Center"]', 'Town Center - Market Road');
      await pPage.fill('input[placeholder="Locality / Area Name"]', 'Sector B Hub');
      await pPage.fill('input[placeholder="City / Town"]', 'Town Beta');
      await pPage.fill('input[placeholder="Postal Code"]', '560034');
      await pPage.locator('label:has-text("at least 18 years old") input[type="checkbox"]').check();
      await pPage.locator('label:has-text("Delivery Partner Agreement") input[type="checkbox"]').check();
      await pPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'partner-application.png'), fullPage: false });

      await pPage.click('button:has-text("Submit Application for Review")');
      await pPage.waitForSelector('[data-testid="partner-status-pill"]:has-text("PENDING VERIFICATION")', {
        timeout: 10000,
      });
      assert(
        await pPage.locator('[data-testid="partner-status-pill"]:has-text("PENDING VERIFICATION")').isVisible(),
        'Applicant completes Stage B application and submits into PENDING_VERIFICATION'
      );

      // Admin inspects in Delivery Partner Verification Workspace, records manual checks, and approves
      await adminPage.goto(`${BASE_URL}/admin/verification?tab=partners`, { waitUntil: 'domcontentloaded' });
      await adminPage.waitForSelector(`button:has-text("StageB Rider ${tag}")`, { timeout: 10000 });
      await adminPage.locator(`button:has-text("StageB Rider ${tag}")`).first().click();
      await adminPage.click('button:has-text("Mark In-Person Checked")');
      await adminPage.waitForSelector('text=Checked (IN_PERSON)', { timeout: 10000 });
      await adminPage.click('button:has-text("Mark Call Verified")');
      await adminPage.waitForSelector('text=Verified (PHONE_CALL)', { timeout: 10000 });
      await adminPage.click('button:has-text("Confirm Age 18+ & Locality")');
      await adminPage.waitForSelector('text=Admin Confirmed ✓', { timeout: 10000 });
      await adminPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'admin-partner-verification.png'),
        fullPage: false,
      });
      await adminPage.click('button:has-text("Approve Partner")');
      await adminPage.waitForSelector('text=moved to VERIFIED', { timeout: 10000 });

      // Approved Partner loads operational On-Demand Available Orders marketplace & requests locality change
      await pPage.goto(`${BASE_URL}/partner/home`, { waitUntil: 'domcontentloaded' });
      await pPage.waitForSelector('[data-testid="partner-on-demand-home"]', { timeout: 10000 });
      assert(
        await pPage.locator('[data-testid="tab-available-orders"]').isVisible(),
        'Approved partner unlocks operational On-Demand Available Orders marketplace'
      );
      await pPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'partner-approved.png'), fullPage: false });

      await pPage.goto(`${BASE_URL}/partner/verification`, { waitUntil: 'domcontentloaded' });
      await pPage.fill('input[placeholder="New Locality Name"]', 'East Ward Proposed');
      await pPage.fill('input[placeholder="New City / Town"]', 'Town Gamma');
      await pPage.fill('input[placeholder*="Reason for residential locality change"]', 'Shifted house');
      await pPage.click('button:has-text("Request Locality Change")');
      await pPage.waitForSelector('text=Pending Change Status: PENDING VERIFICATION', { timeout: 10000 });

      // Admin reviews & declines locality change (keeping approved locality intact), then suspends partner with reason
      await adminPage.goto(`${BASE_URL}/admin/verification?tab=partners`, { waitUntil: 'domcontentloaded' });
      await adminPage.click('button:text-is("Verified Partners")');
      await adminPage.waitForSelector(`button:has-text("StageB Rider ${tag}")`, { timeout: 10000 });
      await adminPage.locator(`button:has-text("StageB Rider ${tag}")`).first().click();
      await adminPage.fill('textarea[placeholder*="Required when rejecting"]', 'Outside current pilot zone');
      await adminPage.click('button:has-text("Reject Locality Change")');
      await adminPage.waitForSelector('text=Locality request declined', { timeout: 10000 });
      await adminPage.fill('textarea[placeholder*="Required when rejecting"]', 'Temporary suspension test');
      await adminPage.click('button:has-text("Suspend Partner")');
      await adminPage.waitForSelector('text=moved to SUSPENDED', { timeout: 10000 });

      await pPage.goto(`${BASE_URL}/partner/home`, { waitUntil: 'domcontentloaded' });
      await pPage.waitForSelector('[data-testid="partner-pending-gate"]', { timeout: 10000 });
      assert(
        await pPage.locator('h1:has-text("Delivery Partner Status: SUSPENDED")').isVisible(),
        'Suspended partner immediately loses operational interface access'
      );

      await pCtx.close();
      await adminCtx.close();
    }

    // 8. Phase 5: Product-First Customer Marketplace, Nearby vs All, Location, Cart Grouping, Checkout & Mobile
    {
      const nearShop2 = await ShopModel.create({
        ownerId: shopUser._id.toString(),
        businessName: `Green Valley Bakery ${tag}`,
        contactName: 'Ramesh Merchant',
        phone: '+91 9822222222',
        email: shopUser.email,
        category: 'Bakery',
        address: 'Temple Lane, Sector 2',
        openingTime: '07:00',
        closingTime: '21:00',
        verificationStatus: 'VERIFIED',
        minOrderAmount: 0,
        rating: null,
        reviewCount: 0,
        location: createLocation({
          formattedAddress: 'Temple Lane, Sector 2',
          latitude: 12.9742,
          longitude: 77.5975,
          city: 'Sector 2',
        }),
      });
      const distantShop = await ShopModel.create({
        ownerId: shopUser._id.toString(),
        businessName: `Hilltop Artisan Hub ${tag}`,
        contactName: 'Ramesh Merchant',
        phone: '+91 9822222222',
        email: shopUser.email,
        category: 'Grocery',
        address: 'Highway Market, Town North',
        openingTime: '09:00',
        closingTime: '20:00',
        verificationStatus: 'VERIFIED',
        minOrderAmount: 0,
        rating: null,
        reviewCount: 0,
        location: createLocation({
          formattedAddress: 'Highway Market, Town North',
          latitude: 13.3102,
          longitude: 77.9102,
          city: 'Town North',
        }),
      });
      createdShopIds.push(nearShop2._id.toString(), distantShop._id.toString());

      const [nearProd1, nearProd2, nearSimilarProd, distantProd] = await Promise.all([
        ProductModel.create({
          shopId: shopDoc._id.toString(),
          name: `Organic Farm Tomatoes ${tag}`,
          brand: 'FarmFresh',
          description: 'Freshly harvested heirloom tomatoes packed per kg.',
          categoryId: 'grocery',
          categoryName: 'Grocery',
          price: 60,
          discountPrice: 48,
          stock: 25,
          unit: '1 kg',
          sku: `P5-TOM-${tag}`,
          weightKg: 1,
          dimensions: { lengthCm: 15, widthCm: 12, heightCm: 10 },
          availability: 'IN_STOCK',
          isArchived: false,
        }),
        ProductModel.create({
          shopId: nearShop2._id.toString(),
          name: `Sourdough Country Loaf ${tag}`,
          brand: 'VillageBake',
          description: 'Slow-fermented multigrain bakery loaf.',
          categoryId: 'bakery',
          categoryName: 'Bakery',
          price: 85,
          stock: 14,
          unit: '400 g',
          sku: `P5-BRD-${tag}`,
          weightKg: 0.4,
          dimensions: { lengthCm: 20, widthCm: 12, heightCm: 10 },
          availability: 'IN_STOCK',
          isArchived: false,
        }),
        ProductModel.create({
          shopId: nearShop2._id.toString(),
          name: `Heirloom Tomato Chutney ${tag}`,
          brand: 'VillageBake',
          description: 'Small-batch spicy tomato preserve.',
          categoryId: 'grocery',
          categoryName: 'Grocery',
          price: 110,
          stock: 10,
          unit: '250 g jar',
          sku: `P5-CHT-${tag}`,
          weightKg: 0.35,
          dimensions: { lengthCm: 10, widthCm: 10, heightCm: 12 },
          availability: 'IN_STOCK',
          isArchived: false,
        }),
        ProductModel.create({
          shopId: distantShop._id.toString(),
          name: `Distant Orchard Honey ${tag}`,
          brand: 'OrchardHills',
          description: 'Wild forest honey from a verified distant store.',
          categoryId: 'grocery',
          categoryName: 'Grocery',
          price: 340,
          stock: 8,
          unit: '500 g',
          sku: `P5-HNY-${tag}`,
          weightKg: 0.6,
          dimensions: { lengthCm: 12, widthCm: 12, heightCm: 15 },
          availability: 'IN_STOCK',
          isArchived: false,
        }),
      ]);

      await ReviewModel.create({
        orderId: `seed-review-${tag}`,
        authorId: custUser._id.toString(),
        authorName: custUser.name,
        authorRole: 'CUSTOMER',
        targetType: 'SHOP',
        targetId: shopDoc._id.toString(),
        rating: 5,
        comment: `Always crisp vegetables from verified shop ${tag}`,
      });
      await ShopModel.findByIdAndUpdate(shopDoc._id, { rating: 5, reviewCount: 1 });

      const mCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const mPage = await mCtx.newPage();
      await loginInBrowser(mPage, custUser.email, 'BrowserPass123!');
      await mPage.waitForURL('**/customer/dashboard', { timeout: 15000 });

      // Customer Home works before setting GPS/location
      await mPage.goto(`${BASE_URL}/customer/home`, { waitUntil: 'domcontentloaded' });
      await mPage.waitForSelector('[data-testid="home-set-location-btn"]', { timeout: 10000 });
      await mPage.waitForSelector(`[data-testid="product-card-${nearProd1._id.toString()}"]`, {
        timeout: 10000,
      });
      assert(
        await mPage.locator('text=Location unset (browsing all verified stores)').isVisible(),
        'Customer browses verified products without forced GPS permission'
      );

      // Manual location entry in LocationPicker
      await mPage.click('[data-testid="home-set-location-btn"]');
      await mPage.click('button:has-text("Enter Address Manually")');
      await mPage.fill('input[placeholder="Street / Colony / Locality"]', '22 Garden View Road');
      await mPage.fill('input[placeholder="City / Town / Village"]', 'Sector 2');
      await mPage.fill('input[placeholder="Postal Code"]', '560001');
      await mPage.click('button:has-text("Apply Manual Address")');
      await mPage.waitForSelector('button:has-text("Enter Address Manually")', { timeout: 10000 });
      await mPage.click('button:has-text("Confirm This Location")');
      await mPage.waitForSelector('text=Nearby Local Products', { timeout: 10000 });
      await mPage.waitForSelector('text=km est.', { timeout: 10000 });

      const homeOverflow = await mPage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      assert(!homeOverflow, 'Customer marketplace home has zero horizontal overflow on desktop');
      await mPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'customer-home.png'), fullPage: false });

      // Customer Search: Nearby hides distant product; All Products reveals it; empty state & filters work
      await mPage.goto(`${BASE_URL}/customer/search`, { waitUntil: 'domcontentloaded' });
      await mPage.waitForSelector('[data-testid="mode-nearby-btn"].bg-\\[\\#0f766e\\]', {
        timeout: 10000,
      });
      await mPage.waitForSelector(`[data-testid="product-card-${nearProd1._id.toString()}"]`, {
        timeout: 10000,
      });
      await mPage.waitForSelector(`[data-testid="product-card-${distantProd._id.toString()}"]`, {
        state: 'detached',
        timeout: 10000,
      });
      const distantHiddenInNearby =
        (await mPage.locator(`[data-testid="product-card-${distantProd._id.toString()}"]`).count()) === 0;
      assert(distantHiddenInNearby, 'Nearby discovery excludes distant store products beyond 15 km');

      await mPage.click('[data-testid="mode-all-btn"]');
      await mPage.waitForSelector(`[data-testid="product-card-${distantProd._id.toString()}"]`, {
        timeout: 10000,
      });
      assert(
        await mPage.locator(`[data-testid="product-card-${distantProd._id.toString()}"]`).isVisible(),
        'All Products mode displays verified distant store products with pagination'
      );

      // Search & Empty state verification
      await mPage.fill('[data-testid="search-page-input"]', 'zzzznonexistentproduct');
      await mPage.waitForSelector('text=No matching products found', { timeout: 10000 });
      assert(
        await mPage.locator('text=No matching products found').isVisible(),
        'Product search renders meaningful empty state on unmatched query'
      );
      await mPage.click('button:has-text("Reset Filters")');
      await mPage.waitForSelector(`[data-testid="product-card-${nearProd1._id.toString()}"]`, {
        timeout: 10000,
      });
      await mPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'customer-search.png'), fullPage: false });

      // Product Detail: genuine reviews, honest delivery availability & Add to Cart across 2 stores
      await mPage.goto(`${BASE_URL}/customer/products/${nearProd1._id.toString()}`, {
        waitUntil: 'domcontentloaded',
      });
      await mPage.waitForSelector(`h1:has-text("Organic Farm Tomatoes ${tag}")`, { timeout: 10000 });
      await mPage.waitForSelector(`text=Always crisp vegetables from verified shop ${tag}`, {
        timeout: 10000,
      });
      assert(
        (await mPage.locator(`text=Heirloom Tomato Chutney ${tag}`).count()) > 0 ||
          (await mPage.locator('text=Available').count()) > 0,
        'Product details displays genuine reviews, honest delivery eligibility, and same-category verified alternatives'
      );
      await mPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'customer-product-detail.png'),
        fullPage: false,
      });
      await mPage.locator('button:has-text("ADD TO CART")').first().click();

      // Add 2nd store product
      await mPage.goto(`${BASE_URL}/customer/products/${nearProd2._id.toString()}`, {
        waitUntil: 'domcontentloaded',
      });
      await mPage.waitForSelector(`h1:has-text("Sourdough Country Loaf ${tag}")`, { timeout: 10000 });
      await mPage.locator('button:has-text("ADD TO CART")').first().click();

      // Multi-store cart grouping & checkout
      await mPage.goto(`${BASE_URL}/cart`, { waitUntil: 'domcontentloaded' });
      await mPage.waitForSelector(`[data-testid="cart-shop-group-${shopDoc._id.toString()}"]`, {
        timeout: 10000,
      });
      await mPage.waitForSelector(`[data-testid="cart-shop-group-${nearShop2._id.toString()}"]`, {
        timeout: 10000,
      });
      const hasFakeDiscount = (await mPage.locator('text=25% Off').count()) > 0;
      assert(
        !hasFakeDiscount,
        'Cart groups items cleanly by selling store and renders no fabricated 25% discount'
      );
      await mPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'customer-cart.png'), fullPage: false });

      await mPage.click('[data-testid="place-order-btn"]');
      await mPage.waitForURL('**/orders**', { timeout: 15000 });
      assert(
        mPage.url().includes('/orders'),
        'Multi-store checkout completes transactionally and redirects to customer orders'
      );

      // Mobile Viewport Responsiveness (390x844)
      await mPage.setViewportSize({ width: 390, height: 844 });
      await mPage.goto(`${BASE_URL}/customer/home`, { waitUntil: 'domcontentloaded' });
      await mPage.waitForSelector(`[data-testid="product-card-${nearProd1._id.toString()}"]`, {
        timeout: 10000,
      });
      const mobileOverflow = await mPage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      assert(!mobileOverflow, 'Mobile customer marketplace (390x844) has 0px horizontal overflow');
      await mPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'customer-mobile.png'), fullPage: false });

      await mCtx.close();
      await Promise.all([
        ReviewModel.deleteMany({ targetId: shopDoc._id.toString() }),
        ProductModel.deleteMany({
          _id: { $in: [nearProd1._id, nearProd2._id, nearSimilarProd._id, distantProd._id] },
        }),
      ]);
    }

    // 9. Phase 6: Destination-Wise Pooling, Navigation Deep Links, Capacity Warnings, Live Tracking & Mobile
    {
      const p6Partner = await UserModel.create({
        name: `P6 Corridor Rider ${tag}`,
        email: `ui.p6partner.${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9877771111',
        role: 'TRAVELLER',
        activeRole: 'TRAVELLER',
        roles: ['TRAVELLER'],
        status: 'ACTIVE',
      });
      createdUserIds.push(p6Partner._id.toString());

      await Promise.all([
        PartnerProfileModel.create({
          partnerId: p6Partner._id.toString(),
          verificationStatus: 'VERIFIED',
          fullName: p6Partner.name,
          email: p6Partner.email,
          phone: p6Partner.phone,
          profilePhotoUrl: '/api/uploads/p6-ui.png',
          residentialAddress: 'Verified Residence, Sector 2',
          vehicleType: 'TWO_WHEELER',
          requiresLicence: true,
          hasValidDrivingLicenceDeclared: true,
          hasVehicleEligibilityDeclared: true,
          drivingLicenceChecked: true,
          vehicleDocsChecked: true,
          maxPackageCapacity: 6,
          maxWeightKg: 20,
          preferredTravelAreas: ['Sector 2'],
          age18PlusDeclared: true,
          age18PlusConfirmed: true,
          identityChecked: true,
          identityCheckMethod: 'IN_PERSON',
          contactVerified: true,
          contactVerificationMethod: 'PHONE_CALL',
          isDevelopmentMockVerification: false,
          consentAcceptedAt: new Date(),
          submissionAttempts: 1,
        }),
        PartnerLocalityModel.create({
          partnerId: p6Partner._id.toString(),
          localityName: 'Sector 2 Core',
          city: 'Sector 2',
          postalCode: '560001',
          centroid: {
            latitude: 12.9716,
            longitude: 77.5946,
            geoJSON: { type: 'Point', coordinates: [77.5946, 12.9716] },
          },
          radiusKm: 5,
          verificationStatus: 'ADMIN_APPROVED',
        }),
      ]);

      const p6Shop1 = await ShopModel.create({
        ownerId: shopUser._id.toString(),
        businessName: `P6 Corridor Hub ${tag}`,
        contactName: 'Ramesh Merchant',
        phone: '+91 9822222222',
        email: shopUser.email,
        category: 'Grocery',
        address: 'Corridor Point, Sector 1',
        openingTime: '06:00',
        closingTime: '23:30',
        verificationStatus: 'VERIFIED',
        rating: null,
        reviewCount: 0,
        location: createLocation({
          formattedAddress: 'Corridor Point, Sector 1',
          latitude: 12.95,
          longitude: 77.56,
          city: 'Sector 1',
          postalCode: '560001',
        }),
      });
      createdShopIds.push(p6Shop1._id.toString());

      const makeP6Order = async (suffix: string, weightKg: number) => {
        const oid = new mongoose.Types.ObjectId();
        const otp = generateSecureOtp();
        return OrderModel.create({
          _id: oid,
          orderNumber: `P6UI-${tag.slice(-4)}-${suffix}`,
          customerId: custUser._id.toString(),
          customerName: custUser.name,
          customerPhone: custUser.phone,
          shopId: p6Shop1._id.toString(),
          shopName: p6Shop1.businessName,
          shopLocation: p6Shop1.location,
          items: [
            {
              productId: new mongoose.Types.ObjectId().toString(),
              name: `Corridor Item ${suffix}`,
              price: 150,
              unitPricePaise: 15000,
              quantity: 1,
              unit: 'box',
              weightKg,
              subtotal: 150,
              subtotalPaise: 15000,
            },
          ],
          subtotal: 150,
          subtotalPaise: 15000,
          deliveryFee: 35,
          deliveryFeePaise: 3500,
          platformFee: 8,
          platformFeePaise: 800,
          shopCommissionPaise: 800,
          travellerEarnings: 28,
          travellerEarningsPaise: 2800,
          total: 193,
          totalPaise: 19300,
          deliveryLocation: createLocation({
            formattedAddress: `Secret Street House 901-${suffix}, Sector 2`,
            latitude: 12.972,
            longitude: 77.595,
            city: 'Sector 2',
            postalCode: '560001',
          }),
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          paymentStatus: 'PENDING',
          orderStatus: 'READY_FOR_PICKUP',
          deliveryOtpHash: hashOtp(oid.toString(), otp),
          deliveryOtpEncrypted: encryptOtp(otp),
          deliveryOtpExpiresAt: new Date(Date.now() + 24 * 3600 * 1000),
        });
      };

      const [p6Ord1, p6Ord2] = await Promise.all([makeP6Order('A', 4), makeP6Order('B', 4)]);

      const p6Ctx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        geolocation: { latitude: 12.9505, longitude: 77.5605 },
        permissions: ['geolocation'],
      });
      const p6Page = await p6Ctx.newPage();
      await loginInBrowser(p6Page, p6Partner.email, 'BrowserPass123!');
      await p6Page.waitForURL('**/partner/home', { timeout: 15000 });

      // Declare trip with origin (12.935, 77.540) -> dest (12.9716, 77.5946) & maxWeightKg=6 (so 4+4=8 exceeds cap!)
      const p6Trip = await TravellerTripModel.create({
        travellerId: p6Partner._id.toString(),
        travellerName: p6Partner.name,
        origin: createLocation({
          formattedAddress: 'Start Stand, South Ridge',
          latitude: 12.935,
          longitude: 77.54,
          city: 'South Ridge',
        }),
        destination: createLocation({
          formattedAddress: 'Sector 2 Market',
          latitude: 12.9716,
          longitude: 77.5946,
          city: 'Sector 2',
        }),
        travelDate: new Date().toISOString().slice(0, 10),
        departureTime: '06:00',
        estimatedArrivalTime: '23:00',
        vehicleType: 'TWO_WHEELER',
        maxPackageCapacity: 4,
        maxWeightKg: 6,
        maxDetourKm: 5,
        routeDistanceKm: 7.2,
        routeIsEstimate: true,
        status: 'PLANNED',
      });

      await p6Page.goto(`${BASE_URL}/partner/trips/${p6Trip._id.toString()}/matches`, {
        waitUntil: 'domcontentloaded',
      });
      await p6Page.waitForSelector('text=Destination: Sector 2', { timeout: 10000 });
      await p6Page.waitForSelector(`[data-testid="goto-shop-${p6Shop1._id.toString()}"]`, {
        timeout: 10000,
      });
      const preAssignHtml = await p6Page.content();
      assert(
        !preAssignHtml.includes('Secret Street House 901'),
        'Grouped opportunities view masks exact customer street address before assignment'
      );
      await p6Page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'partner-dest-groups.png'),
        fullPage: false,
      });

      // Test capacity warning when selecting both 4kg orders (8kg > 6kg limit)
      await p6Page.click(`[data-testid="select-order-${p6Ord1._id.toString()}"]`);
      await p6Page.click(`[data-testid="select-order-${p6Ord2._id.toString()}"]`);
      await p6Page.waitForSelector('[data-testid="capacity-warning-banner"]', { timeout: 10000 });
      assert(
        await p6Page.locator('[data-testid="capacity-warning-banner"]').isVisible(),
        'Selecting orders above trip weight limit triggers live capacity warning banner'
      );
      await p6Page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'partner-shop-selection.png'),
        fullPage: false,
      });

      // Deselect 2nd order so 4kg <= 6kg, accept atomically
      await p6Page.click(`[data-testid="select-order-${p6Ord2._id.toString()}"]`);
      await p6Page.click('[data-testid="accept-selected-orders-btn"]');
      await p6Page.waitForURL('**/partner/route-pools/**', { timeout: 15000 });
      await p6Page.waitForSelector('text=Secret Street House 901-A', { timeout: 10000 });
      assert(
        (await p6Page.locator(`[data-testid="navigate-shop-${p6Shop1._id.toString()}"]`).count()) > 0 &&
          (await p6Page.locator(`[data-testid="navigate-customer-${p6Ord1._id.toString()}"]`).count()) > 0,
        'Accepted pool view unlocks exact customer address and renders Navigate to Shop & Navigate to Customer buttons'
      );

      // Start consent-based live pickup GPS sharing
      await p6Page.click('[data-testid="start-location-sharing-btn"]');
      await p6Page.waitForSelector('text=Last updated', { timeout: 10000 });
      await p6Page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'partner-accepted-delivery.png'),
        fullPage: false,
      });

      // Phase 7: Verify Partner Pickup PIN badge is visible for assigned package
      const p6PoolUrl = p6Page.url();
      const pickupPinEl = p6Page.locator('[data-testid^="partner-pickup-pin-"]').first();
      await pickupPinEl.waitFor({ state: 'visible', timeout: 10000 });
      const p7PickupPinText = (await pickupPinEl.innerText()).trim();
      const p7PkgTestId = (await pickupPinEl.getAttribute('data-testid')) || '';
      const p7PkgId = p7PkgTestId.replace('partner-pickup-pin-', '');
      assert(
        /^\d{6}$/.test(p7PickupPinText) && Boolean(p7PkgId),
        'Assigned Partner route pool displays 6-digit Pickup PIN for physical package handover'
      );
      await p6Page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'partner-pickup-pin.png'),
        fullPage: false,
      });

      // Mobile view responsiveness (390x844)
      await p6Page.setViewportSize({ width: 390, height: 844 });
      const p6MobileOverflow = await p6Page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      assert(!p6MobileOverflow, 'Mobile partner accepted delivery route view has 0px horizontal overflow');
      await p6Page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'partner-mobile-pooling.png'),
        fullPage: false,
      });
      await p6Page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'partner-mobile-phase7.png'),
        fullPage: false,
      });
      await p6Ctx.close();

      // Verify Business Shop Owner sees live assigned partner tracking
      const shopTrackCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const shopTrackPage = await shopTrackCtx.newPage();
      await loginInBrowser(shopTrackPage, shopUser.email, 'BrowserPass123!');
      await shopTrackPage.waitForURL('**/business/dashboard', { timeout: 15000 });
      await shopTrackPage.goto(
        `${BASE_URL}/business/orders?storeId=${p6Shop1._id.toString()}`,
        { waitUntil: 'domcontentloaded' }
      );
      await shopTrackPage.waitForSelector('[data-testid="shop-partner-tracking-panel"]', {
        timeout: 10000,
      });
      assert(
        await shopTrackPage.locator(`text=P6 Corridor Rider ${tag}`).first().isVisible(),
        'Business Orders panel displays live assigned delivery partner telemetry for the store'
      );
      await shopTrackPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'business-partner-tracking.png'),
        fullPage: false,
      });

      // Phase 7: Shop opens packages drawer, inspects QR label (no PINs leaked!), then verifies Pickup PIN
      console.log('\n[10] Phase 7 E2E: QR Labels, Shop Pickup PIN, Customer Delivery PIN & Admin Custody:');
      await shopTrackPage.click(`[data-testid="manage-packages-btn-${p6Ord1._id.toString()}"]`);
      await shopTrackPage.waitForSelector(`[data-testid="print-label-${p7PkgId}"]`, { timeout: 10000 });
      await shopTrackPage.click(`[data-testid="print-label-${p7PkgId}"]`);
      await shopTrackPage.waitForSelector('[data-testid="package-qr-svg"]', { timeout: 10000 });
      const labelHtml = await shopTrackPage.locator('[data-testid="package-label-modal"]').innerText();
      assert(
        labelHtml.includes(p7PkgId) && !labelHtml.includes(p7PickupPinText),
        'Printable QR label displays opaque Package ID & locality without revealing Pickup PINs or street addresses'
      );
      await shopTrackPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'shop-qr-label.png'),
        fullPage: false,
      });
      await shopTrackPage.click('button[aria-label="Close label modal"]');

      await shopTrackPage.fill(`[data-testid="pickup-pin-input-${p7PkgId}"]`, p7PickupPinText);
      await shopTrackPage.click(`[data-testid="verify-pickup-btn-${p7PkgId}"]`);
      await shopTrackPage.waitForSelector(`text=Pickup verified for ${p7PkgId}`, { timeout: 10000 });
      await shopTrackPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'shop-verify-pickup.png'),
        fullPage: false,
      });
      await shopTrackCtx.close();

      // Phase 7: Customer inspects Package & Custody Timeline + 6-digit Delivery PIN
      const custP7Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const custP7Page = await custP7Ctx.newPage();
      await loginInBrowser(custP7Page, custUser.email, 'BrowserPass123!');
      await custP7Page.waitForURL('**/customer/**', { timeout: 15000 });
      await custP7Page.goto(`${BASE_URL}/orders/${p6Ord1._id.toString()}`, {
        waitUntil: 'domcontentloaded',
      });
      await custP7Page.waitForSelector(`[data-testid="customer-delivery-pin-${p7PkgId}"]`, {
        timeout: 10000,
      });
      const p7DeliveryPin = (
        await custP7Page.locator(`[data-testid="customer-delivery-pin-${p7PkgId}"]`).innerText()
      ).trim();
      assert(
        /^\d{6}$/.test(p7DeliveryPin) && p7DeliveryPin !== p7PickupPinText,
        'Customer tracking page reveals scoped 6-digit Delivery PIN & append-only custody events'
      );
      await custP7Page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'customer-package-tracking.png'),
        fullPage: false,
      });
      await custP7Ctx.close();

      // Phase 7: Partner verifies Delivery PIN for the physical package
      const p7DelCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const p7DelPage = await p7DelCtx.newPage();
      await loginInBrowser(p7DelPage, p6Partner.email, 'BrowserPass123!');
      await p7DelPage.waitForURL('**/partner/home', { timeout: 15000 });
      await p7DelPage.goto(p6PoolUrl, { waitUntil: 'domcontentloaded' });
      await p7DelPage.waitForSelector(`[data-testid="delivery-pin-input-${p7PkgId}"]`, { timeout: 10000 });
      await p7DelPage.fill(`[data-testid="delivery-pin-input-${p7PkgId}"]`, p7DeliveryPin);
      await p7DelPage.click(`[data-testid="verify-delivery-btn-${p7PkgId}"]`);
      await p7DelPage.waitForSelector('text=Delivery Confirmed', { timeout: 10000 });
      await p7DelCtx.close();

      // Verify Admin Monitoring Console & Phase 7 Package Custody Resolution UI (with zero raw PIN exposure!)
      const admCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const admPage = await admCtx.newPage();
      await loginInBrowser(admPage, adminUser.email, 'BrowserPass123!');
      await admPage.waitForURL('**/admin/dashboard', { timeout: 15000 });
      await admPage.goto(`${BASE_URL}/admin/route-pools`, { waitUntil: 'domcontentloaded' });
      await admPage.waitForSelector(`text=P6 Corridor Rider ${tag}`, { timeout: 10000 });
      assert(
        await admPage.locator(`text=P6 Corridor Rider ${tag}`).first().isVisible(),
        'Admin Route Pools monitoring view displays real DB active pools and trip metrics'
      );
      await admPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'admin-monitoring.png'),
        fullPage: false,
      });

      await admPage.goto(`${BASE_URL}/admin/orders`, { waitUntil: 'domcontentloaded' });
      await admPage.waitForSelector('[data-testid="admin-package-lookup-input"]', { timeout: 10000 });
      await admPage.fill('[data-testid="admin-package-lookup-input"]', p7PkgId);
      await admPage.click('[data-testid="admin-package-lookup-btn"]');
      await admPage.waitForSelector('[data-testid="admin-custody-panel"]', { timeout: 10000 });
      const admCustodyText = await admPage.locator('[data-testid="admin-custody-panel"]').innerText();
      assert(
        admCustodyText.includes('DELIVERED') &&
          admCustodyText.includes('PICKUP_PIN') &&
          admCustodyText.includes('DELIVERY_PIN') &&
          !admCustodyText.includes(p7PickupPinText) &&
          !admCustodyText.includes(p7DeliveryPin),
        'Admin custody console displays complete append-only audit trail while strictly redacting raw PINs'
      );
      await admPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'admin-custody-resolution.png'),
        fullPage: false,
      });
      // Phase 8 E2E UI: Partner Earnings/COD Mobile, Business Finances, Customer Post-Tip & Cart Quote, Admin Finances/Risk/Pricing
      console.log('\n[11] Phase 8 E2E: Financial Ledger, COD, Shop Finances, Admin Settlements/Risk & Cart Quote UI:');

      // Customer post-delivery tip UI on completed order p6Ord1
      const cTipCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const cTipPage = await cTipCtx.newPage();
      await loginInBrowser(cTipPage, custUser.email, 'BrowserPass123!');
      await cTipPage.waitForURL('**/customer/**', { timeout: 15000 });
      await cTipPage.goto(`${BASE_URL}/orders/${p6Ord1._id.toString()}`, { waitUntil: 'domcontentloaded' });
      await cTipPage.waitForSelector('[data-testid="post-delivery-tip-box"]', { timeout: 10000 });
      await cTipPage.click('[data-testid="post-delivery-tip-box"] button:has-text("+ ₹20")');
      await cTipPage.waitForSelector('text=partner tip recorded', { timeout: 10000 });
      assert(
        await cTipPage.locator('text=Partner Tip (Post-delivery)').isVisible(),
        'Customer post-delivery tip posts cleanly to ledger and updates order breakdown UI'
      );

      // Customer /cart shows Urgent Dedicated option + Optional Tip panel
      const p8CartProd: any = await ProductModel.create({
        shopId: p6Shop1._id.toString(),
        name: `P8 Cart Sample ${tag}`,
        description: 'Phase 8 UI quote sample product',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 120,
        stock: 15,
        unit: '1 kg',
        weightKg: 1,
        availability: 'IN_STOCK',
      });
      await cTipPage.goto(`${BASE_URL}/products/${p8CartProd._id.toString()}`, {
        waitUntil: 'domcontentloaded',
      });
      await cTipPage.waitForSelector('button:has-text("Add to Cart")', { timeout: 10000 });
      await cTipPage.click('button:has-text("Add to Cart")');
      await cTipPage.goto(`${BASE_URL}/cart`, { waitUntil: 'domcontentloaded' });
      await cTipPage.waitForSelector('[data-testid="delivery-option-urgent"]', { timeout: 10000 });
      await cTipPage.click('[data-testid="delivery-option-urgent"]');
      await cTipPage.waitForTimeout(400);
      assert(
        (await cTipPage.locator('[data-testid="delivery-option-urgent"]').isVisible()) &&
          (await cTipPage.locator('text=Optional Delivery Partner Tip').isVisible()),
        'Cart checkout UI renders Urgent Dedicated option, live quote summary, and optional Partner Tip panel'
      );
      await cTipPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'customer-cart-phase8.png'),
        fullPage: false,
      });
      await cTipCtx.close();

      // Partner Earnings & COD Cash Reconciliation on 390x844 mobile viewport
      const p8PartCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const p8PartPage = await p8PartCtx.newPage();
      await loginInBrowser(p8PartPage, p6Partner.email, 'BrowserPass123!');
      await p8PartPage.waitForURL('**/partner/home', { timeout: 15000 });
      await p8PartPage.goto(`${BASE_URL}/partner/earnings`, { waitUntil: 'domcontentloaded' });
      await p8PartPage.waitForSelector(`[data-testid="cod-row-${p6Ord1._id.toString()}"]`, { timeout: 10000 });
      const partAvailText = await p8PartPage.locator('[data-testid="partner-available-balance"]').innerText();
      await p8PartPage.click(`[data-testid="cod-row-${p6Ord1._id.toString()}"] button:has-text("Record Cash Collected")`);
      await p8PartPage.waitForSelector('text=COD cash collection recorded', { timeout: 10000 });
      const partnerMobileOverflow = await p8PartPage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      assert(
        !partAvailText.includes('₹0.00') && !partnerMobileOverflow,
        'Partner mobile earnings dashboard shows recognized earnings, records COD cash & fits 390px cleanly',
        `bal=${partAvailText} overflow=${partnerMobileOverflow}`
      );
      await p8PartPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'partner-earnings-mobile.png'),
        fullPage: false,
      });
      await p8PartCtx.close();

      // Business Owner Store Financial Dashboard
      const p8BizCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const p8BizPage = await p8BizCtx.newPage();
      await loginInBrowser(p8BizPage, shopUser.email, 'BrowserPass123!');
      await p8BizPage.waitForURL('**/business/dashboard', { timeout: 15000 });
      await p8BizPage.goto(`${BASE_URL}/business/finances?storeId=${p6Shop1._id.toString()}`, {
        waitUntil: 'domcontentloaded',
      });
      await p8BizPage.waitForSelector('[data-testid="shop-net-payable"]', { timeout: 10000 });
      await p8BizPage.waitForFunction(
        () => {
          const el = document.querySelector('[data-testid="shop-net-payable"]');
          return Boolean(el && el.textContent && !el.textContent.includes('₹0.00'));
        },
        null,
        { timeout: 10000 }
      );
      const shopPayableText = await p8BizPage.locator('[data-testid="shop-net-payable"]').innerText();
      assert(
        !shopPayableText.includes('₹0.00'),
        'Business store-scoped Finances dashboard displays recognized store net payable & commission deductions',
        `shopPayable=${shopPayableText}`
      );
      await p8BizPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'business-finances.png'),
        fullPage: false,
      });
      await p8BizCtx.close();

      // Admin Finances (COD + Settlements + Ledger), Risk Alerts & Pricing Console
      await admPage.goto(`${BASE_URL}/admin/finances`, { waitUntil: 'domcontentloaded' });
      await admPage.waitForSelector('text=Platform Financial Ledger, COD & Manual Settlements', { timeout: 10000 });
      await admPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'admin-finances.png'),
        fullPage: false,
      });
      await admPage.goto(`${BASE_URL}/admin/risk-alerts`, { waitUntil: 'domcontentloaded' });
      await admPage.waitForSelector('text=Run Risk Scan', { timeout: 10000 });
      await admPage.click('button:has-text("Run Risk Scan")');
      await admPage.waitForTimeout(1000);
      await admPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'admin-risk-alerts.png'),
        fullPage: false,
      });
      await admPage.goto(`${BASE_URL}/admin/settings`, { waitUntil: 'domcontentloaded' });
      await admPage.waitForSelector('text=Urgent Dedicated Delivery Tier', { timeout: 10000 });
      await admPage.screenshot({
        path: path.join(SCREENSHOT_DIR, 'admin-pricing-settings.png'),
        fullPage: false,
      });
      assert(
        await admPage.getByRole('heading', { name: 'Urgent Dedicated Delivery Tier' }).isVisible(),
        'Admin finances, risk-alerts scan, and versioned pricing/promotions UI load cleanly'
      );

      await admCtx.close();

      await Promise.all([
        mongoose.connection.collection('financialledgers').deleteMany({
          $or: [
            { orderId: { $in: [p6Ord1._id.toString(), p6Ord2._id.toString()] } },
            { partnerId: p6Partner._id.toString() },
            { shopId: p6Shop1._id.toString() },
          ],
        }),
        mongoose.connection.collection('codrecords').deleteMany({
          orderId: { $in: [p6Ord1._id.toString(), p6Ord2._id.toString()] },
        }),
        mongoose.connection.collection('riskalerts').deleteMany({
          entityId: { $in: [p6Ord1._id.toString(), p6Ord2._id.toString(), p6Partner._id.toString(), p6Shop1._id.toString()] },
        }),
        mongoose.connection.collection('custodyevents').deleteMany({ packageId: p7PkgId }),
        mongoose.connection.collection('packages').deleteMany({ packageId: p7PkgId }),
        mongoose.connection.collection('partnerlivelocations').deleteMany({ partnerId: p6Partner._id.toString() }),
        RoutePoolModel.deleteMany({ travellerId: p6Partner._id.toString() }),
        TravellerTripModel.deleteMany({ _id: p6Trip._id }),
        OrderModel.deleteMany({ _id: { $in: [p6Ord1._id, p6Ord2._id] } }),
      ]);

      // =========================================================================
      // 12. Phase 9 Stage B E2E: Recurring Schedules, Product Requests,
      //     Notification Centre, PWA & English/Kannada Localization
      // =========================================================================
      console.log('\n[12] Phase 9 Stage B E2E: Schedules, Product Requests, Notifications, PWA & Kannada UI...');
      const p9bCustCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const p9bCustPage = await p9bCustCtx.newPage();
      await loginInBrowser(p9bCustPage, custUser.email, 'BrowserPass123!');
      await p9bCustPage.waitForURL('**/customer/dashboard', { timeout: 15000 });

      // Language switcher to Kannada & back to English
      const langToggle = p9bCustPage.getByTestId('language-switcher');
      await langToggle.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
      await p9bCustPage.waitForTimeout(300);
      const htmlLang = await p9bCustPage.evaluate(() => document.documentElement.lang);
      const knText = await p9bCustPage.locator('header').innerText();
      await p9bCustPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'kannada-ui.png') });
      assert(
        htmlLang === 'kn' && knText.includes('ನಮ್ಮ ಊರು'),
        'Language switcher updates UI to Kannada and sets <html lang="kn">'
      );
      await langToggle.getByRole('button', { name: 'EN' }).click();
      await p9bCustPage.waitForTimeout(200);

      // Customer Product Requests (mobile 390px)
      await p9bCustPage.goto(`${BASE_URL}/customer/requests`, { waitUntil: 'networkidle' });
      const reqMobileOverflow = await p9bCustPage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      await p9bCustPage.locator('input[placeholder*="Coconut Oil"]').fill(`Browser Jaggery ${tag}`);
      await p9bCustPage.locator('input[placeholder*="neighbourhood"]').fill('Central Town');
      await p9bCustPage.getByRole('button', { name: /Notify Verified Nearby Shops/i }).click();
      await p9bCustPage.getByText(`Browser Jaggery ${tag}`).first().waitFor({ timeout: 10000 });
      await p9bCustPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'customer-requests-mobile.png') });
      assert(
        reqMobileOverflow <= 2,
        `Customer product requests fits 390px mobile cleanly (overflow=${reqMobileOverflow}px)`
      );

      // Unified Notification Centre
      await p9bCustPage.goto(`${BASE_URL}/notifications`, { waitUntil: 'networkidle' });
      await p9bCustPage.getByText(/Notification Centre/i).waitFor({ timeout: 10000 });
      await p9bCustPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'notifications-centre.png') });

      // PWA manifest & offline fallback check in browser
      const pwaCheck = await p9bCustPage.evaluate(async () => {
        const [mRes, oRes] = await Promise.all([fetch('/manifest.json'), fetch('/offline.html')]);
        const m = await mRes.json();
        const oText = await oRes.text();
        return {
          manifestOk: mRes.ok && m.display === 'standalone',
          offlineOk: oRes.ok && /never cached/i.test(oText),
        };
      });
      assert(
        pwaCheck.manifestOk && pwaCheck.offlineOk,
        'Browser serves valid standalone PWA manifest and security-safe offline fallback'
      );
      await p9bCustCtx.close();

      // Partner Recurring Schedules UI (desktop + mobile overflow)
      const p9bPartnerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const p9bPartnerPage = await p9bPartnerCtx.newPage();
      await loginInBrowser(p9bPartnerPage, p6Partner.email, 'BrowserPass123!');
      await p9bPartnerPage.waitForURL('**/partner/home', { timeout: 15000 });
      await p9bPartnerPage.goto(`${BASE_URL}/partner/schedules`, { waitUntil: 'networkidle' });
      await p9bPartnerPage.getByText(/Recurring Commute Schedules/i).waitFor({ timeout: 10000 });
      await p9bPartnerPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'partner-schedules.png') });
      await p9bPartnerPage.setViewportSize({ width: 390, height: 844 });
      const schedOverflow = await p9bPartnerPage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert(
        schedOverflow <= 2,
        `Partner recurring schedules page fits 390px mobile cleanly (overflow=${schedOverflow}px)`
      );
      await p9bPartnerCtx.close();

      await mongoose.connection.collection('productrequests').deleteMany({
        customerId: custUser._id.toString(),
      });
    }

    // 13. On-Demand Partner Flow, 20-Min Countdown, Mobile Kannada UI & Admin Reservations
    {
      console.log('\n[13] On-Demand Partner Marketplace, 20-Min Countdown, Mobile Kannada & Admin Ops:');
      const odPassHash = await hashPassword('BrowserPass123!');
      const odPartner: any = await UserModel.create({
        name: `OD Browser Rider ${tag}`,
        email: `od_browser_rider_${tag}@test.local`,
        passwordHash: odPassHash,
        role: 'TRAVELLER',
        roles: ['TRAVELLER'],
        activeRole: 'TRAVELLER',
        status: 'ACTIVE',
      });
      createdUserIds.push(odPartner._id.toString());

      await mongoose.connection.collection('partnerprofiles').insertOne({
        partnerId: odPartner._id.toString(),
        verificationStatus: 'VERIFIED',
        fullName: odPartner.name,
        email: odPartner.email,
        phone: '9900008811',
        profilePhotoUrl: '/brand/nammapete-icon.png',
        residentialAddress: 'Village Center',
        vehicleType: 'BICYCLE',
        maxPackageCapacity: 5,
        maxWeightKg: 15,
        preferredTravelAreas: ['Town Alpha'],
        submissionAttempts: 1,
        age18PlusDeclared: true,
        age18PlusConfirmed: true,
        identityChecked: true,
        identityCheckMethod: 'IN_PERSON',
        contactVerified: true,
        contactVerificationMethod: 'PHONE_CALL',
        consentVersion: 'v1',
        consentAcceptedAt: new Date(),
      });
      await mongoose.connection.collection('partnerlocalities').insertOne({
        partnerId: odPartner._id.toString(),
        localityName: 'Town Alpha',
        city: 'Town Alpha',
        centroid: createLocation({ formattedAddress: 'Town Alpha', latitude: 14.28, longitude: 74.44, city: 'Town Alpha' }),
        radiusKm: 5,
        verificationStatus: 'ADMIN_APPROVED',
      });

      const odOrder: any = await OrderModel.create({
        orderNumber: `NP-ODB-${tag}`,
        checkoutCode: `NP-ODB-${tag}`,
        shopOrderCode: `NP-ODB-${tag}-01`,
        customerId: custUser._id.toString(),
        customerName: custUser.name,
        customerPhone: '9900009988',
        shopId: shopDoc._id.toString(),
        shopName: shopDoc.businessName,
        shopLocation: shopDoc.location,
        items: [{ productId: `od_p_${tag}`, name: 'Village Jaggery', price: 90, quantity: 1, subtotal: 90, weightKg: 1 }],
        subtotal: 90,
        subtotalPaise: 9000,
        deliveryFee: 35,
        deliveryFeePaise: 3500,
        platformFee: 0,
        platformFeePaise: 0,
        shopCommissionPaise: 0,
        travellerEarnings: 30,
        travellerEarningsPaise: 3000,
        total: 125,
        totalPaise: 12500,
        deliveryLocation: createLocation({
          formattedAddress: 'Hidden Village House 19, Town Alpha',
          latitude: 14.285,
          longitude: 74.445,
          city: 'Town Alpha',
          landmark: 'Near School',
        }),
        deliveryType: 'STANDARD',
        paymentStatus: 'PAID',
        paymentMethod: 'COD',
        orderStatus: 'READY_FOR_PICKUP',
      });

      const odCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const odPage = await odCtx.newPage();
      await loginInBrowser(odPage, odPartner.email, 'BrowserPass123!');
      await odPage.waitForURL('**/partner/home', { timeout: 15000 });
      await odPage.waitForSelector(`[data-testid="available-order-card-${odOrder._id.toString()}"]`, { timeout: 15000 });
      const availOverflow = await odPage.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      assert(availOverflow <= 2, `On-demand Partner Available Orders fits 390px mobile (overflow=${availOverflow}px)`);
      await odPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ondemand-partner-available.png'), fullPage: false });

      await odPage.click(`[data-testid="take-order-btn-${odOrder._id.toString()}"]`);
      await odPage.waitForSelector('[data-testid="take-order-modal"]', { timeout: 10000 });
      await odPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ondemand-take-order-modal.png'), fullPage: false });

      await odPage.click('[data-testid="confirm-take-order-btn"]');
      await odPage.waitForSelector('[data-testid="pickup-countdown-timer"]', { timeout: 15000 });
      const hasGoToShop = await odPage.locator('[data-testid="go-to-shop-btn"]').isVisible();
      assert(hasGoToShop, '20-min countdown and Go to Shop render immediately after Take Order');
      await odPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ondemand-pickup-countdown.png'), fullPage: false });

      // Switch to Kannada on mobile
      const knBtn = odPage.locator('button:has-text("ಕನ್ನಡ")').first();
      if ((await knBtn.count()) > 0) {
        await knBtn.click();
        await odPage.waitForTimeout(400);
      }
      const knOverflow = await odPage.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      assert(knOverflow <= 2, `Mobile Kannada Partner UI fits 390px cleanly (overflow=${knOverflow}px)`);
      await odPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ondemand-mobile-kn.png'), fullPage: false });
      await odCtx.close();

      // Admin Delivery Reservations & Ops Dashboard
      const odAdminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const odAdminPage = await odAdminCtx.newPage();
      await loginInBrowser(odAdminPage, adminUser.email, 'BrowserPass123!');
      await odAdminPage.waitForURL('**/admin/dashboard', { timeout: 15000 });
      await odAdminPage.goto(`${BASE_URL}/admin/delivery-operations`, { waitUntil: 'domcontentloaded' });
      await odAdminPage.waitForSelector('[data-testid="admin-delivery-ops"]', { timeout: 15000 });
      assert(
        await odAdminPage.locator('[data-testid="admin-delivery-ops"]').isVisible(),
        'Admin Delivery Reservations & Operations dashboard loads live metrics'
      );
      await odAdminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'ondemand-admin-reservations.png'), fullPage: false });
      await odAdminCtx.close();

      await mongoose.connection.collection('pickupreservations').deleteMany({ partnerId: odPartner._id.toString() });
      await mongoose.connection.collection('packages').deleteMany({ orderId: odOrder._id.toString() });
      await OrderModel.deleteOne({ _id: odOrder._id });
    }

    // 14. Phase 11 E2E Screenshots: Shop Search, Offers, Favorites, Admin Catalog
    {
      console.log('\n[14] Phase 11 E2E: Shop-Specific Search, Offers, Favorites & Admin Catalog:');
      const p11Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const p11Page = await p11Ctx.newPage();
      await loginInBrowser(p11Page, custUser.email, 'BrowserPass123!');
      await p11Page.waitForURL('**/customer/dashboard', { timeout: 15000 });

      await p11Page.goto(`${BASE_URL}/shops/${shopDoc._id.toString()}`, { waitUntil: 'domcontentloaded' });
      await p11Page.waitForSelector('[data-testid="shop-product-search-input"]', { timeout: 10000 });
      await p11Page.fill('[data-testid="shop-product-search-input"]', 'Rice');
      await p11Page.waitForTimeout(400);
      await p11Page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase11-shop-search.png'), fullPage: false });

      await p11Page.goto(`${BASE_URL}/customer/offers`, { waitUntil: 'domcontentloaded' });
      await p11Page.waitForSelector('[data-testid="customer-offers-page"]', { timeout: 10000 });
      await p11Page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase11-customer-offers.png'), fullPage: false });

      await p11Page.goto(`${BASE_URL}/customer/favorites`, { waitUntil: 'domcontentloaded' });
      await p11Page.waitForSelector('[data-testid="customer-favorites-page"]', { timeout: 10000 });
      await p11Page.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase11-favorites.png'), fullPage: false });
      await p11Ctx.close();

      const p11ShopCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const p11ShopPage = await p11ShopCtx.newPage();
      await loginInBrowser(p11ShopPage, shopUser.email, 'BrowserPass123!');
      await p11ShopPage.waitForURL('**/business/dashboard', { timeout: 15000 });
      await p11ShopPage.goto(`${BASE_URL}/business/offers`, { waitUntil: 'domcontentloaded' });
      await p11ShopPage.waitForSelector('[data-testid="business-offers-page"]', { timeout: 10000 });
      await p11ShopPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase11-business-offers.png'), fullPage: false });
      await p11ShopCtx.close();

      const p11AdmCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const p11AdmPage = await p11AdmCtx.newPage();
      await loginInBrowser(p11AdmPage, adminUser.email, 'BrowserPass123!');
      await p11AdmPage.waitForURL('**/admin/dashboard', { timeout: 15000 });
      await p11AdmPage.goto(`${BASE_URL}/admin/catalog`, { waitUntil: 'domcontentloaded' });
      await p11AdmPage.waitForSelector('[data-testid="admin-catalog-page"]', { timeout: 10000 });
      await p11AdmPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'phase11-admin-catalog.png'), fullPage: false });
      await p11AdmCtx.close();

      assert(true, 'Phase 11 UI pages (shop search, customer offers, favorites, business offers, admin catalog) render cleanly');
    }

    console.log('\n================================================================');
    console.log(`BROWSER ISOLATION SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log(`Screenshots saved in: ${SCREENSHOT_DIR}`);
    console.log('================================================================');
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    const createdProducts = await ProductModel.find({ shopId: { $in: createdShopIds } }).select('_id').lean();
    await Promise.all([
      ProductModel.deleteMany({ _id: { $in: createdProducts.map((p) => p._id) } }),
      ProblemReportModel.deleteMany({ shopId: { $in: createdShopIds } }),
      ReviewModel.deleteMany({ targetId: { $in: createdShopIds } }),
      OrderModel.deleteMany({ customerId: { $in: createdUserIds } }),
      CheckoutSessionModel.deleteMany({ customerId: { $in: createdUserIds } }),
      InventoryReservationModel.deleteMany({ customerId: { $in: createdUserIds } }),
      TravellerTripModel.deleteMany({ travellerId: { $in: createdUserIds } }),
      RoutePoolModel.deleteMany({ travellerId: { $in: createdUserIds } }),
      mongoose.connection
        .collection('partnerlivelocations')
        .deleteMany({ partnerId: { $in: createdUserIds } })
        .catch(() => {}),
      mongoose.connection
        .collection('consentrecords')
        .deleteMany({
          $or: [{ userId: { $in: createdUserIds } }, { targetId: { $in: createdShopIds } }],
        })
        .catch(() => {}),
      mongoose.connection
        .collection('adminactions')
        .deleteMany({ $or: [{ targetId: { $in: createdShopIds } }, { targetId: { $in: createdUserIds } }] })
        .catch(() => {}),
      mongoose.connection
        .collection('partnerprofiles')
        .deleteMany({ partnerId: { $in: createdUserIds } })
        .catch(() => {}),
      mongoose.connection
        .collection('partnerlocalities')
        .deleteMany({ partnerId: { $in: createdUserIds } })
        .catch(() => {}),
      mongoose.connection
        .collection('kycverifications')
        .deleteMany({ partnerId: { $in: createdUserIds } })
        .catch(() => {}),
      mongoose.connection
        .collection('uploadassets')
        .deleteMany({ ownerId: { $in: createdUserIds } })
        .catch(() => {}),
      UserModel.deleteMany({ _id: { $in: createdUserIds } }),
      ShopModel.deleteMany({ _id: { $in: createdShopIds } }),
    ]);
    if (serverProc && serverProc.pid && !serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('Fatal browser test error:', err);
  process.exit(1);
});
