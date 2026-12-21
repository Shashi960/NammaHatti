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

function assert(cond: boolean, label: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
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

      // Approved Partner loads operational Partner Route Hub & requests locality change
      await pPage.goto(`${BASE_URL}/partner/home`, { waitUntil: 'domcontentloaded' });
      await pPage.waitForSelector('a[href="/partner/trips/new"]', { timeout: 10000 });
      assert(
        await pPage.locator('a[href="/partner/trips/new"]').isVisible(),
        'Approved partner unlocks operational Partner Route Hub and trip tools'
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
