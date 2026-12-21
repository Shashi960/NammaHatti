/**
 * Phase 2 Failing-First HTTP, Multi-Role Authorization, Legacy Redirect & Migration Test Suite.
 */
import { spawn, ChildProcess, execFileSync } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';

const PORT = 3098;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';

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

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  const match = setCookieHeader.match(/lm_session=[^;]+/);
  return match ? match[0] : '';
}

async function httpReq(
  path: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: any;
    redirect?: 'follow' | 'manual';
  } = {}
) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: opts.method || 'GET',
    redirect: opts.redirect || 'follow',
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : await res.text().catch(() => '');
  return {
    status: res.status,
    data,
    location: res.headers.get('location') || '',
    setCookie: res.headers.get('set-cookie'),
  };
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
  throw new Error('Test server did not become ready in time');
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 2 MULTI-ROLE, REDIRECT & MIGRATION TEST SUITE');
  console.log('================================================================');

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
          'waybasket-phase2-test-secret-minimum-64-characters-long-1234567890',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  const createdUserIds: string[] = [];
  const tag = Date.now().toString();
  const migrationDbName = `waybasket_mig_test_${tag}`;
  let migrationConn: mongoose.Connection | null = null;

  try {
    await waitForServerReady();
    console.log(`\nServer ready at ${BASE_URL}\n`);

    // ------------------------------------------------------------------
    // 1. MULTI-ROLE MIGRATION TEST (ON COPIED DATABASE)
    // ------------------------------------------------------------------
    console.log('[1] Safe Idempotent Multi-Role Migration (Database Copy):');
    const migUri = new URL(MONGODB_URI);
    migUri.pathname = `/${migrationDbName}`;
    migrationConn = await mongoose.createConnection(migUri.toString()).asPromise();
    const rawUsersColl = migrationConn.collection('users');
    const legacyPwd = await hashPassword('LegacyPass123!');

    await rawUsersColl.insertMany([
      {
        name: 'Legacy Cust',
        email: `legcust.${tag}@waybasket.test`,
        passwordHash: legacyPwd,
        phone: '+91 9000000011',
        role: 'CUSTOMER',
        status: 'ACTIVE',
        tokenVersion: 0,
      },
      {
        name: 'Legacy Shop',
        email: `legshop.${tag}@waybasket.test`,
        passwordHash: legacyPwd,
        phone: '+91 9000000012',
        role: 'SHOP',
        status: 'ACTIVE',
        shopId: 'shop_legacy_123',
        tokenVersion: 0,
      },
      {
        name: 'Legacy Admin',
        email: `legadmin.${tag}@waybasket.test`,
        passwordHash: legacyPwd,
        phone: '+91 9000000013',
        role: 'ADMIN',
        status: 'ACTIVE',
        tokenVersion: 0,
      },
    ]);

    let dryRunOut = '';
    try {
      dryRunOut = execFileSync(
        process.execPath,
        [require.resolve('tsx/cli'), 'scripts/migrations/001-multi-role-backfill.ts'],
        { env: { ...process.env, MONGODB_URI: migUri.toString() }, encoding: 'utf8' }
      );
    } catch {
      dryRunOut = '';
    }
    const custBeforeApply = await rawUsersColl.findOne({ email: `legcust.${tag}@waybasket.test` });
    assert(
      dryRunOut.includes('DRY_RUN') && !custBeforeApply?.roles,
      'Migration defaults to dry-run without modifying DB documents'
    );

    let apply1Out = '';
    let apply2Out = '';
    try {
      apply1Out = execFileSync(
        process.execPath,
        [require.resolve('tsx/cli'), 'scripts/migrations/001-multi-role-backfill.ts', '--apply'],
        { env: { ...process.env, MONGODB_URI: migUri.toString() }, encoding: 'utf8' }
      );
      apply2Out = execFileSync(
        process.execPath,
        [require.resolve('tsx/cli'), 'scripts/migrations/001-multi-role-backfill.ts', '--apply'],
        { env: { ...process.env, MONGODB_URI: migUri.toString() }, encoding: 'utf8' }
      );
    } catch {
      // fails until migration script exists
    }
    const shopAfterMig = await rawUsersColl.findOne({ email: `legshop.${tag}@waybasket.test` });
    const adminAfterMig = await rawUsersColl.findOne({ email: `legadmin.${tag}@waybasket.test` });
    assert(
      Boolean(shopAfterMig?.roles?.includes('SHOP')) &&
        shopAfterMig?.roles?.length === 1 &&
        shopAfterMig?.activeRole === 'SHOP' &&
        shopAfterMig?.shopId === 'shop_legacy_123' &&
        adminAfterMig?.activeRole === 'ADMIN' &&
        apply1Out.includes('MODIFIED=3') &&
        apply2Out.includes('MODIFIED=0'),
      'Migration backfills roles[] and activeRole once cleanly, preserves shopId, and is idempotent on repeat run'
    );

    // ------------------------------------------------------------------
    // 2. PUBLIC REGISTRATION PRIVILEGE ESCALATION & ROLE BOUNDARIES
    // ------------------------------------------------------------------
    console.log('\n[2] Public Registration, Authorization & Admin Isolation:');
    const badReg1 = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Bad Admin',
        email: `badadmin.${tag}@waybasket.test`,
        phone: '+91 9111111111',
        password: 'Password123!',
        role: 'ADMIN',
        consentAccepted: true,
      },
    });
    const badReg2 = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Tamper Roles',
        email: `tamper.${tag}@waybasket.test`,
        phone: '+91 9111111112',
        password: 'Password123!',
        role: 'CUSTOMER',
        roles: ['CUSTOMER', 'ADMIN'],
        activeRole: 'ADMIN',
        consentAccepted: true,
      },
    });
    assert(badReg1.status === 403, 'Public ADMIN registration rejected (403)');
    assert(
      badReg2.status === 400 ||
        badReg2.status === 403 ||
        (badReg2.status === 200 &&
          !(badReg2.data?.user?.roles || []).includes('ADMIN') &&
          badReg2.data?.user?.activeRole !== 'ADMIN'),
      'Modified registration payload cannot grant ADMIN in roles[] or activeRole'
    );

    const custReg = await httpReq('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Cust Only',
        email: `custonly.${tag}@waybasket.test`,
        phone: '+91 9111111113',
        password: 'Password123!',
        role: 'CUSTOMER',
        consentAccepted: true,
      },
    });
    const custId = custReg.data?.user?.userId;
    if (custId) createdUserIds.push(custId);
    const custCookie = extractCookie(custReg.setCookie);

    const bizDashByCust = await httpReq('/api/business/dashboard', { cookie: custCookie });
    const partDashByCust = await httpReq('/api/partner/dashboard', { cookie: custCookie });
    const travTripsByCust = await httpReq('/api/traveller/trips', { cookie: custCookie });
    const adminShopsByCust = await httpReq('/api/admin/shops', { cookie: custCookie });
    const shopPostByCust = await httpReq('/api/shops', { method: 'POST', cookie: custCookie, body: {} });
    assert(
      bizDashByCust.status === 403 &&
        partDashByCust.status === 403 &&
        travTripsByCust.status === 403 &&
        adminShopsByCust.status === 403 &&
        shopPostByCust.status === 403,
      'Customer-only account is strictly blocked (403) from business, partner, traveller & admin APIs'
    );

    // ------------------------------------------------------------------
    // 3. MULTI-ROLE SWITCHING, SESSION REISSUANCE & SUSPENSION CHECKS
    // ------------------------------------------------------------------
    console.log('\n[3] Multi-Role Switch-Role & Security Guards:');
    const multiPwd = await hashPassword('MultiRole123!');
    const multiUser = await UserModel.create({
      name: 'Dual Role User',
      email: `dual.${tag}@waybasket.test`,
      passwordHash: multiPwd,
      phone: '+91 9222222221',
      role: 'CUSTOMER',
      roles: ['CUSTOMER', 'TRAVELLER'],
      activeRole: 'CUSTOMER',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    createdUserIds.push(multiUser._id.toString());

    const multiLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: `dual.${tag}@waybasket.test`, password: 'MultiRole123!' },
    });
    let dualCookie = extractCookie(multiLogin.setCookie);
    assert(
      multiLogin.status === 200 &&
        multiLogin.data?.user?.activeRole === 'CUSTOMER' &&
        Array.isArray(multiLogin.data?.user?.roles) &&
        multiLogin.data.user.roles.includes('TRAVELLER'),
      'Login returns server-verified roles[] and activeRole for multi-role account'
    );

    // Attempt to switch to ADMIN -> 403
    const switchAdmin = await httpReq('/api/auth/switch-role', {
      method: 'POST',
      cookie: dualCookie,
      body: { role: 'ADMIN' },
    });
    assert(switchAdmin.status === 403, 'Role switcher blocks assuming ADMIN (403)');

    // Attempt to switch to unowned SHOP -> 403
    const switchShop = await httpReq('/api/auth/switch-role', {
      method: 'POST',
      cookie: dualCookie,
      body: { role: 'SHOP' },
    });
    assert(switchShop.status === 403, 'Users cannot switch to roles they do not possess (403)');

    // Switch to authorized TRAVELLER with spoofed extra fields in body
    const switchTrav = await httpReq('/api/auth/switch-role', {
      method: 'POST',
      cookie: dualCookie,
      body: { role: 'TRAVELLER', roles: ['CUSTOMER', 'TRAVELLER', 'ADMIN'], isKycVerified: true },
    });
    const reissuedCookie = extractCookie(switchTrav.setCookie);
    assert(
      switchTrav.status === 200 &&
        Boolean(reissuedCookie) &&
        switchTrav.data?.user?.activeRole === 'TRAVELLER' &&
        !(switchTrav.data?.user?.roles || []).includes('ADMIN') &&
        switchTrav.data?.user?.isKycVerified === false,
      'Authorized switch-role reissues cookie, ignores spoofed payload fields, and preserves KYC unverified status'
    );
    if (reissuedCookie) dualCookie = reissuedCookie;

    // Now TRAVELLER endpoint succeeds, KYC gate still blocks route pool acceptance
    const partnerDashOk = await httpReq('/api/partner/dashboard', { cookie: dualCookie });
    const unverifiedPoolAttempt = await httpReq('/api/traveller/route-pools', {
      method: 'POST',
      cookie: dualCookie,
      body: { tripId: '000000000000000000000001', orderIds: ['000000000000000000000002'] },
    });
    assert(
      partnerDashOk.status === 200 && unverifiedPoolAttempt.status === 403,
      'Active TRAVELLER accesses /api/partner/dashboard but KYC gate still blocks route pooling (403)'
    );

    // Suspend dual user -> existing session & switch-role rejected immediately
    await UserModel.findByIdAndUpdate(multiUser._id, {
      $set: { status: 'SUSPENDED' },
      $inc: { tokenVersion: 1 },
    });
    const suspendedSwitch = await httpReq('/api/auth/switch-role', {
      method: 'POST',
      cookie: dualCookie,
      body: { role: 'CUSTOMER' },
    });
    assert(
      suspendedSwitch.status === 401,
      'Suspended account cannot regain access via role switching (401)'
    );

    // ------------------------------------------------------------------
    // 4. LEGACY URL REDIRECTS & OPEN-REDIRECT PREVENTION
    // ------------------------------------------------------------------
    console.log('\n[4] Legacy URL Redirects, Role Auth Gates & Open Redirect Guard:');
    // Unauthenticated access to legacy route redirects to /login?redirect=<relativePath>
    const unauthLegacy = await httpReq('/shop/dashboard?tab=orders', { redirect: 'manual' });
    assert(
      unauthLegacy.status >= 300 &&
        unauthLegacy.status < 400 &&
        unauthLegacy.location.startsWith('/login?redirect=') &&
        decodeURIComponent(unauthLegacy.location).includes('/shop/dashboard?tab=orders'),
      'Unauthenticated legacy URL preserves relative path in /login?redirect='
    );

    // Authorized SHOP owner user -> /shop/dashboard?tab=orders redirects to /business/dashboard?tab=orders
    const shopPwd = await hashPassword('ShopOwner123!');
    const shopOwner = await UserModel.create({
      name: 'Shop Owner Phase 2',
      email: `shopp2.${tag}@waybasket.test`,
      passwordHash: shopPwd,
      phone: '+91 9333333331',
      role: 'SHOP',
      roles: ['SHOP'],
      activeRole: 'SHOP',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    createdUserIds.push(shopOwner._id.toString());

    const shopLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: `shopp2.${tag}@waybasket.test`, password: 'ShopOwner123!' },
    });
    const shopCookie = extractCookie(shopLogin.setCookie);

    const authLegacyShop = await httpReq('/shop/dashboard?tab=orders', {
      cookie: shopCookie,
      redirect: 'manual',
    });
    assert(
      authLegacyShop.status >= 300 &&
        authLegacyShop.status < 400 &&
        authLegacyShop.location.startsWith('/business/dashboard') &&
        authLegacyShop.location.includes('tab=orders'),
      'Authorized SHOP on /shop/dashboard?tab=orders redirects cleanly to /business/dashboard?tab=orders'
    );

    // Non-SHOP (CUSTOMER) on /shop/dashboard is rejected cleanly (never sees business content or redirects to /business/dashboard)
    const custOnLegacyShop = await httpReq('/shop/dashboard', {
      cookie: custCookie,
      redirect: 'manual',
    });
    const custDenied =
      (custOnLegacyShop.status === 403 ||
        (custOnLegacyShop.status === 200 &&
          typeof custOnLegacyShop.data === 'string' &&
          custOnLegacyShop.data.includes('Access Denied'))) &&
      !custOnLegacyShop.location.startsWith('/business/');
    assert(custDenied, 'Customer accessing legacy /shop/dashboard receives Access Denied');

    // Authorized TRAVELLER dynamic route redirect preservation
    const travPwd = await hashPassword('TravPhase2!');
    const travUser = await UserModel.create({
      name: 'Trav Phase 2',
      email: `travp2.${tag}@waybasket.test`,
      passwordHash: travPwd,
      phone: '+91 9444444441',
      role: 'TRAVELLER',
      roles: ['TRAVELLER'],
      activeRole: 'TRAVELLER',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    createdUserIds.push(travUser._id.toString());

    const travLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: `travp2.${tag}@waybasket.test`, password: 'TravPhase2!' },
    });
    const travCookie = extractCookie(travLogin.setCookie);

    const travDynTrip = await httpReq('/traveller/trips/trip99/matches?foo=1', {
      cookie: travCookie,
      redirect: 'manual',
    });
    const travDynPool = await httpReq('/traveller/route-pools/pool88', {
      cookie: travCookie,
      redirect: 'manual',
    });
    assert(
      travDynTrip.status >= 300 &&
        travDynTrip.status < 400 &&
        travDynTrip.location === '/partner/trips/trip99/matches?foo=1' &&
        travDynPool.status >= 300 &&
        travDynPool.status < 400 &&
        travDynPool.location === '/partner/route-pools/pool88',
      'Dynamic legacy traveller routes preserve params & query string into /partner/*'
    );

    // Admin isolation: customer cannot access /admin/dashboard, admin cannot call /api/auth/switch-role
    const adminPwd = await hashPassword('AdminPhase2!Strong');
    const adminUser = await UserModel.create({
      name: 'Admin Phase 2',
      email: `adminp2.${tag}@waybasket.test`,
      passwordHash: adminPwd,
      phone: '+91 9555555551',
      role: 'ADMIN',
      roles: ['ADMIN'],
      activeRole: 'ADMIN',
      status: 'ACTIVE',
      tokenVersion: 0,
    });
    createdUserIds.push(adminUser._id.toString());

    const adminLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: `adminp2.${tag}@waybasket.test`, password: 'AdminPhase2!Strong' },
    });
    const adminCookie = extractCookie(adminLogin.setCookie);

    const adminSwitchBlocked = await httpReq('/api/auth/switch-role', {
      method: 'POST',
      cookie: adminCookie,
      body: { role: 'CUSTOMER' },
    });
    assert(
      adminSwitchBlocked.status === 403,
      'Admin sessions are isolated from ordinary marketplace role switching (403)'
    );

    console.log('\n================================================================');
    console.log(`PHASE 2 TEST SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================');
    if (failed > 0) process.exitCode = 1;
  } finally {
    await Promise.all([
      UserModel.deleteMany({ _id: { $in: createdUserIds } }),
      migrationConn ? migrationConn.dropDatabase().catch(() => {}) : Promise.resolve(),
    ]);
    if (migrationConn) await migrationConn.close().catch(() => {});
    if (serverProc && serverProc.pid && !serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('Fatal Phase 2 test error:', err);
  process.exit(1);
});
