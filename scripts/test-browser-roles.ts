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
      await page.waitForSelector('h1:has-text("Partner Route Hub")', { timeout: 10000 });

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

    console.log('\n================================================================');
    console.log(`BROWSER ISOLATION SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log(`Screenshots saved in: ${SCREENSHOT_DIR}`);
    console.log('================================================================');
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    await Promise.all([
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
