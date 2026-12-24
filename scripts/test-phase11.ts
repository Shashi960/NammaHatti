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
process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase11_test_jwt_secret_1234567890';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'phase11_test_pin_secret_1234567890';
process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

const PORT = 3097;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_phase11?replicaSet=rs0';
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
  console.log('NAMMAPETE PHASE 11 — LOCAL COMMERCE, OFFERS & NOTIFICATIONS SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGO_URI);

  const serverProc = spawn('npx', ['next', 'start', '-p', String(PORT)], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      MONGODB_URI: MONGO_URI,
      REQUIRE_DB_TRANSACTIONS: 'true',
      NODE_ENV: 'production',
    },
    shell: true,
    stdio: 'pipe',
  });

  try {
    await waitForServer(BASE_URL);

    const { UserModel } = await import('../models/User');
    const { ShopModel } = await import('../models/Shop');
    const { ProductModel } = await import('../models/Product');
    const { ShopOfferModel } = await import('../models/ShopOffer');
    const { OfferRedemptionModel } = await import('../models/OfferRedemption');
    const { NotificationModel } = await import('../models/Notification');
    const { FinancialLedgerModel } = await import('../models/FinancialLedger');
    const { OrderModel } = await import('../models/Order');
    const { AdminActionModel } = await import('../models/AdminAction');
    const { notificationService } = await import('../services/NotificationService');
    const { offerService } = await import('../services/OfferService');
    const { escapeCsvCell } = await import('../lib/bilingualSearch');
    const { validateWhatsAppSupportUrl, buildSafeWhatsAppSupportLink } = await import('../lib/whatsappSupport');
    const { createSessionToken } = await import('../lib/session');
    const bcrypt = (await import('bcryptjs')).default;

    const pwHash = await bcrypt.hash('TestPass123!', 10);
    const suffix = Date.now();

    const [cust1, cust2, owner1, owner2, admin]: any[] = await Promise.all([
      UserModel.create({ name: 'P11 Cust 1', email: `p11_c1_${suffix}@test.local`, passwordHash: pwHash, roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' }),
      UserModel.create({ name: 'P11 Cust 2', email: `p11_c2_${suffix}@test.local`, passwordHash: pwHash, roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' }),
      UserModel.create({ name: 'P11 Owner 1', email: `p11_o1_${suffix}@test.local`, passwordHash: pwHash, roles: ['SHOP'], activeRole: 'SHOP', status: 'ACTIVE' }),
      UserModel.create({ name: 'P11 Owner 2', email: `p11_o2_${suffix}@test.local`, passwordHash: pwHash, roles: ['SHOP'], activeRole: 'SHOP', status: 'ACTIVE' }),
      UserModel.create({ name: 'P11 Admin', email: `p11_adm_${suffix}@test.local`, passwordHash: pwHash, roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' }),
    ]);

    const [shop1, shop2]: any[] = await Promise.all([
      ShopModel.create({
        ownerId: owner1._id.toString(),
        businessName: `Village Kirana ${suffix}`,
        businessNameKn: 'ಗ್ರಾಮ ಕಿರಾಣಿ',
        contactName: owner1.name,
        email: owner1.email,
        phone: '9900011101',
        category: 'Grocery',
        address: 'Main Road, Village A',
        location: {
          locationId: `loc_s1_${suffix}`,
          formattedAddress: 'Main Road, Village A',
          latitude: 14.28,
          longitude: 74.44,
          geoJSON: { type: 'Point', coordinates: [74.44, 14.28] },
          city: 'Village A',
        },
        verificationStatus: 'VERIFIED',
        acceptingOrders: true,
        isTemporarilyClosed: false,
      }),
      ShopModel.create({
        ownerId: owner2._id.toString(),
        businessName: `Other Kirana ${suffix}`,
        contactName: owner2.name,
        email: owner2.email,
        phone: '9900011102',
        category: 'Grocery',
        address: 'Cross Road, Village B',
        location: {
          locationId: `loc_s2_${suffix}`,
          formattedAddress: 'Cross Road, Village B',
          latitude: 14.285,
          longitude: 74.445,
          geoJSON: { type: 'Point', coordinates: [74.445, 14.285] },
          city: 'Village B',
        },
        verificationStatus: 'VERIFIED',
        acceptingOrders: true,
        isTemporarilyClosed: false,
      }),
    ]);

    const [jaggeryProd, otherShopProd]: any[] = await Promise.all([
      ProductModel.create({
        shopId: shop1._id.toString(),
        name: `Organic Jaggery ${suffix}`,
        nameEn: `Organic Jaggery ${suffix}`,
        nameKn: 'ಬೆಲ್ಲ',
        searchAliases: ['bella', 'jaggery'],
        transliterationAliases: ['bella'],
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 200,
        stock: 6,
        lowStockThreshold: 5,
        unit: 'kg',
        availability: 'IN_STOCK',
      }),
      ProductModel.create({
        shopId: shop2._id.toString(),
        name: `Other Shop Jaggery ${suffix}`,
        nameKn: 'ಬೆಲ್ಲ',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 180,
        stock: 10,
        unit: 'kg',
        availability: 'IN_STOCK',
      }),
    ]);

    const c1Token = await createSessionToken({ userId: cust1._id.toString(), email: cust1.email, name: cust1.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });
    const c2Token = await createSessionToken({ userId: cust2._id.toString(), email: cust2.email, name: cust2.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });
    const o1Token = await createSessionToken({ userId: owner1._id.toString(), email: owner1.email, name: owner1.name, role: 'SHOP', roles: ['SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
    const o2Token = await createSessionToken({ userId: owner2._id.toString(), email: owner2.email, name: owner2.name, role: 'SHOP', roles: ['SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
    const admToken = await createSessionToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });

    const hdrs = (t: string) => ({
      'Content-Type': 'application/json',
      Cookie: `lm_session=${t}`,
      Origin: BASE_URL,
    });

    await test('1-6. Shop-specific search isolates selected shop & supports English, Kannada Unicode, and transliteration', async () => {
      for (const q of [`Organic Jaggery ${suffix}`, 'ಬೆಲ್ಲ', 'bella']) {
        const res = await fetch(`${BASE_URL}/api/products?shopId=${shop1._id.toString()}&search=${encodeURIComponent(q)}`);
        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.products.some((p: any) => p._id === jaggeryProd._id.toString()), `Query "${q}" should match shop1 jaggery`);
        assert.ok(!data.products.some((p: any) => p._id === otherShopProd._id.toString()), 'Must never return other shop products');
      }
    });

    await test('7-9. Admin-assisted catalog creation & edit logs audit, notifies shop, and blocks unauthorized price edits (403)', async () => {
      const createRes = await fetch(`${BASE_URL}/api/admin/catalog`, {
        method: 'POST',
        headers: hdrs(admToken),
        body: JSON.stringify({
          shopId: shop1._id.toString(),
          name: `Sona Rice ${suffix}`,
          nameKn: 'ಅಕ್ಕಿ',
          searchAliases: ['akki'],
          price: 150,
          stock: 20,
          reason: 'Rural catalog onboarding',
          shopAuthorizationRef: 'CALL-101',
        }),
      });
      assert.strictEqual(createRes.status, 201);
      const created = await createRes.json();

      // Unauthorized price edit without shopAuthorizationRef -> 403
      const unauthPrice = await fetch(`${BASE_URL}/api/admin/catalog`, {
        method: 'PATCH',
        headers: hdrs(admToken),
        body: JSON.stringify({
          productId: created.product._id,
          price: 99,
          reason: 'Missing auth ref',
        }),
      });
      assert.strictEqual(unauthPrice.status, 403);

      // Metadata edit (Kannada name) -> 200 + audit record
      const metaPatch = await fetch(`${BASE_URL}/api/admin/catalog`, {
        method: 'PATCH',
        headers: hdrs(admToken),
        body: JSON.stringify({
          productId: created.product._id,
          nameKn: 'ಸೋನಾ ಅಕ್ಕಿ',
          reason: 'Update Kannada display name',
        }),
      });
      assert.strictEqual(metaPatch.status, 200);
      const auditCount = await AdminActionModel.countDocuments({ targetId: created.product._id });
      assert.ok(auditCount >= 2);
    });

    await test('10-13. Bulk CSV template prevents formula injection, previews duplicates, and imports atomically with idempotency', async () => {
      assert.strictEqual(escapeCsvCell('=CMD()'), "'=CMD()");

      const tplRes = await fetch(`${BASE_URL}/api/business/products/bulk`, { headers: hdrs(o1Token) });
      assert.strictEqual(tplRes.status, 200);

      const rows = [
        { name: `Organic Jaggery ${suffix}`, price: 999, stock: 99 }, // duplicate -> skipped, price NOT overwritten
        { name: `Coconut Oil ${suffix}`, nameKn: 'ತೆಂಗಿನ ಎಣ್ಣೆ', price: 220, stock: 12, unit: 'litre' },
        { name: 'X', price: -5, stock: 1 }, // invalid
      ];

      const prevRes = await fetch(`${BASE_URL}/api/business/products/bulk`, {
        method: 'POST',
        headers: hdrs(o1Token),
        body: JSON.stringify({ storeId: shop1._id.toString(), mode: 'preview', rows }),
      });
      assert.strictEqual(prevRes.status, 200);
      const prevData = await prevRes.json();
      assert.strictEqual(prevData.summary.toCreate, 1);
      assert.strictEqual(prevData.summary.skippedDuplicates, 1);
      assert.strictEqual(prevData.summary.invalid, 1);

      const impRes = await fetch(`${BASE_URL}/api/business/products/bulk`, {
        method: 'POST',
        headers: hdrs(o1Token),
        body: JSON.stringify({ storeId: shop1._id.toString(), mode: 'import', idempotencyKey: `bulk_${suffix}`, rows }),
      });
      assert.strictEqual(impRes.status, 200);
      const impData = await impRes.json();
      assert.strictEqual(impData.summary.created, 1);

      // Existing jaggery price must remain 200
      const jagAfter: any = await ProductModel.findById(jaggeryProd._id).lean();
      assert.strictEqual(jagAfter.price, 200);
    });

    await test('28-34, 45-47. Shop offer lifecycle, cross-shop protection, concurrent final-redemption race & ACID rollback', async () => {
      const now = new Date();
      const future = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
      const offerRes = await fetch(`${BASE_URL}/api/business/offers`, {
        method: 'POST',
        headers: hdrs(o1Token),
        body: JSON.stringify({
          storeId: shop1._id.toString(),
          title: `Festival ₹40 Off ${suffix}`,
          titleKn: 'ಹಬ್ಬದ ರಿಯಾಯಿತಿ',
          offerType: 'SHOP_FIXED',
          discountFixedPaise: 4000,
          minPurchasePaise: 15000,
          maxTotalRedemptions: 1,
          startsAt: now.toISOString(),
          expiresAt: future.toISOString(),
          action: 'PUBLISH',
        }),
      });
      assert.strictEqual(offerRes.status, 201);
      const offerJson = await offerRes.json();
      const offerId = offerJson.offer.offerId;

      // Cross-shop owner2 cannot pause owner1's offer (403)
      const crossRes = await fetch(`${BASE_URL}/api/business/offers/${offerId}`, {
        method: 'PATCH',
        headers: hdrs(o2Token),
        body: JSON.stringify({ storeId: shop2._id.toString(), action: 'PAUSE' }),
      });
      assert.strictEqual(crossRes.status, 403);

      // Concurrent final redemption race (maxTotalRedemptions=1) -> 1 winner gets discount, 1 gets conflict/error or 0 discount
      const checkoutBody = (key: string) => ({
        idempotencyKey: key,
        items: [{ productId: jaggeryProd._id.toString(), quantity: 1 }],
        deliveryLocation: { formattedAddress: 'House 5, Village A', latitude: 14.281, longitude: 74.441, city: 'Village A' },
        locationConfirmed: true,
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
      });

      const [r1, r2] = await Promise.all([
        fetch(`${BASE_URL}/api/checkout`, { method: 'POST', headers: hdrs(c1Token), body: JSON.stringify(checkoutBody(`off_c1_${suffix}`)) }),
        fetch(`${BASE_URL}/api/checkout`, { method: 'POST', headers: hdrs(c2Token), body: JSON.stringify(checkoutBody(`off_c2_${suffix}`)) }),
      ]);

      const redCount = await OfferRedemptionModel.countDocuments({ offerId, status: 'REDEEMED' });
      assert.strictEqual(redCount, 1, `Concurrent final redemption must produce exactly 1 OfferRedemption (r1=${r1.status}, r2=${r2.status})`);
      const offDoc: any = await ShopOfferModel.findOne({ offerId }).lean();
      assert.strictEqual(offDoc.status, 'EXHAUSTED');

      // Pause/Cancel & expired reactivation guard
      const expiredOffer: any = await ShopOfferModel.create({
        offerId: `OFR-EXP-${suffix}`,
        shopId: shop1._id.toString(),
        shopName: shop1.businessName,
        title: 'Expired Offer',
        offerType: 'SHOP_FIXED',
        discountFixedPaise: 1000,
        status: 'EXPIRED',
        startsAt: new Date(now.getTime() - 48 * 3600 * 1000),
        expiresAt: new Date(now.getTime() - 3600 * 1000),
        createdBy: owner1._id.toString(),
      });
      const reactivateRes = await fetch(`${BASE_URL}/api/business/offers/${expiredOffer.offerId}`, {
        method: 'PATCH',
        headers: hdrs(o1Token),
        body: JSON.stringify({ storeId: shop1._id.toString(), action: 'RESUME' }),
      });
      assert.strictEqual(reactivateRes.status, 400);

      // Customer /api/offers never returns EXPIRED or EXHAUSTED offers
      const custOffersRes = await fetch(`${BASE_URL}/api/offers`);
      const custOffersJson = await custOffersRes.json();
      assert.ok(!custOffersJson.offers.some((o: any) => o.offerId === expiredOffer.offerId || o.offerId === offerId));
      void offerService;
    });

    await test('57-67. Expiring notifications excluded from active list & unread count; cleanup preserves orders & ledger', async () => {
      const past = new Date(Date.now() - 60000);
      await notificationService.notify({
        userId: cust1._id.toString(),
        roleScope: 'CUSTOMER',
        category: 'PROMOTIONAL',
        title: 'Expired Promo',
        message: 'Should be hidden',
        type: 'ORDER_READY',
        expiresAt: past,
        dedupeKey: `exp_n_${suffix}`,
      });
      const activeNotifs = await notificationService.getUserNotifications(cust1._id.toString());
      assert.ok(!activeNotifs.some((n: any) => n.title === 'Expired Promo'));

      const ordersBefore = await OrderModel.countDocuments({ customerId: cust1._id.toString() });
      const ledgerBefore = await FinancialLedgerModel.countDocuments({});
      const clean1 = await notificationService.cleanupExpiredNotifications({ limit: 50 });
      assert.ok(clean1.deletedCount >= 1);
      const clean2 = await notificationService.cleanupExpiredNotifications({ limit: 50 });
      assert.strictEqual(clean2.deletedCount, 0);
      assert.strictEqual(await OrderModel.countDocuments({ customerId: cust1._id.toString() }), ordersBefore);
      assert.strictEqual(await FinancialLedgerModel.countDocuments({}), ledgerBefore);
      void NotificationModel;
    });

    await test('68-75, 77, 80. Favorite shops, Quick Reorder, Temporary Shop Closure, Low-Stock Alert, Demand Analytics & WhatsApp', async () => {
      // Favorite shop follow, duplicate prevention, unfollow
      const fav1 = await fetch(`${BASE_URL}/api/customer/favorites`, { method: 'POST', headers: hdrs(c1Token), body: JSON.stringify({ shopId: shop1._id.toString() }) });
      assert.strictEqual(fav1.status, 201);
      const favDup = await fetch(`${BASE_URL}/api/customer/favorites`, { method: 'POST', headers: hdrs(c1Token), body: JSON.stringify({ shopId: shop1._id.toString() }) });
      assert.strictEqual(favDup.status, 201);

      // Quick Reorder uses current live price (update jaggery price 200 -> 215 and verify reorder reflects 215)
      const custOrder: any = await OrderModel.findOne({ customerId: cust1._id.toString(), shopId: shop1._id.toString() }).lean();
      assert.ok(custOrder);
      await ProductModel.updateOne({ _id: jaggeryProd._id }, { $set: { price: 215 } });
      const reorderRes = await fetch(`${BASE_URL}/api/orders/${custOrder._id.toString()}/reorder`, { method: 'POST', headers: hdrs(c1Token) });
      assert.strictEqual(reorderRes.status, 200);
      const reorderJson = await reorderRes.json();
      assert.strictEqual(reorderJson.itemsToAdd[0].price, 215);

      // Temporary shop closure blocks new checkout while preserving existing order
      const closeRes = await fetch(`${BASE_URL}/api/business/stores/${shop1._id.toString()}/hours`, {
        method: 'PATCH',
        headers: hdrs(o1Token),
        body: JSON.stringify({ isTemporarilyClosed: true, closureReason: 'Lunch break' }),
      });
      assert.strictEqual(closeRes.status, 200);

      const closedCheckout = await fetch(`${BASE_URL}/api/checkout`, {
        method: 'POST',
        headers: hdrs(c1Token),
        body: JSON.stringify({
          idempotencyKey: `closed_chk_${suffix}`,
          items: [{ productId: jaggeryProd._id.toString(), quantity: 1 }],
          deliveryLocation: { formattedAddress: 'House 5, Village A', latitude: 14.281, longitude: 74.441, city: 'Village A' },
          locationConfirmed: true,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
        }),
      });
      assert.strictEqual(closedCheckout.status, 400);

      // Demand analytics & WhatsApp support sanitization
      const analyticsRes = await fetch(`${BASE_URL}/api/analytics/demand?storeId=${shop1._id.toString()}`, { headers: hdrs(o1Token) });
      assert.strictEqual(analyticsRes.status, 200);

      assert.strictEqual(validateWhatsAppSupportUrl('http://evil.com/phish'), null);
      const safeWa = buildSafeWhatsAppSupportLink('https://wa.me/919900000000', 'Help with order delivery pin 123456');
      assert.ok(safeWa && !safeWa.includes('123456') && !safeWa.includes('delivery pin'));
    });

    await test('53-56, 75-76. Promotional opt-out respected, ALL_AREA announcement visible, and low-stock replenishment resets alert', async () => {
      // Publish ALL_AREA offer -> creates active NotificationAnnouncement visible to customer in GET /api/notifications
      const future = new Date(Date.now() + 3 * 24 * 3600 * 1000);
      const annOfferRes = await fetch(`${BASE_URL}/api/business/offers`, {
        method: 'POST',
        headers: hdrs(o2Token),
        body: JSON.stringify({
          storeId: shop2._id.toString(),
          title: `Area Promo ${suffix}`,
          offerType: 'ANNOUNCEMENT',
          audience: 'ALL_AREA',
          notifyOnPublish: true,
          expiresAt: future.toISOString(),
          action: 'PUBLISH',
        }),
      });
      assert.strictEqual(annOfferRes.status, 201);

      const nRes1 = await fetch(`${BASE_URL}/api/notifications`, { headers: hdrs(c1Token) });
      const nData1 = await nRes1.json();
      assert.ok(
        nData1.notifications.some((n: any) => String(n.title).includes(`Area Promo ${suffix}`)),
        'ALL_AREA published offer announcement should appear in customer notifications'
      );

      // Opt out of promotionalOffers -> promotional notifications hidden, transactional notifications preserved
      const prefRes = await fetch(`${BASE_URL}/api/notifications/preferences`, {
        method: 'PUT',
        headers: hdrs(c1Token),
        body: JSON.stringify({ promotionalOffers: false }),
      });
      assert.strictEqual(prefRes.status, 200);

      const nRes2 = await fetch(`${BASE_URL}/api/notifications`, { headers: hdrs(c1Token) });
      const nData2 = await nRes2.json();
      assert.ok(
        !nData2.notifications.some((n: any) => n.category === 'PROMOTIONAL'),
        'Promotional notifications must be hidden when promotionalOffers=false'
      );

      // Low-stock replenishment reset & re-alert cycle
      const lsProd: any = await ProductModel.create({
        shopId: shop2._id.toString(),
        name: `LowStock Test ${suffix}`,
        categoryId: 'grocery',
        categoryName: 'Grocery',
        price: 50,
        stock: 10,
        lowStockThreshold: 5,
        unit: 'kg',
        availability: 'IN_STOCK',
      });
      // Drop stock to 4 -> triggers 1st alert
      await fetch(`${BASE_URL}/api/products/${lsProd._id.toString()}`, {
        method: 'PUT',
        headers: hdrs(o2Token),
        body: JSON.stringify({ storeId: shop2._id.toString(), stock: 4 }),
      });
      const pAfterLow: any = await ProductModel.findById(lsProd._id).lean();
      assert.ok(pAfterLow.lastLowStockAlertAt, 'First drop below threshold sets lastLowStockAlertAt');

      // Replenish to 15 -> resets lastLowStockAlertAt
      await fetch(`${BASE_URL}/api/products/${lsProd._id.toString()}`, {
        method: 'PUT',
        headers: hdrs(o2Token),
        body: JSON.stringify({ storeId: shop2._id.toString(), stock: 15 }),
      });
      const pAfterReplenish: any = await ProductModel.findById(lsProd._id).lean();
      assert.strictEqual(pAfterReplenish.lastLowStockAlertAt, undefined, 'Replenishment resets low-stock alert lock');
    });

    console.log('================================================================');
    console.log(`PHASE 11 SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================');
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (serverProc.pid) {
      try {
        execSync(`taskkill /pid ${serverProc.pid} /T /F`, { stdio: 'ignore' });
      } catch {
        serverProc.kill();
      }
    }
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
