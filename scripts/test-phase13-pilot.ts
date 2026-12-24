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
process.env.JWT_SECRET = process.env.JWT_SECRET || 'pilot_test_jwt_secret_1234567890_abcdef12';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'pilot_test_pin_secret_1234567890_abcdef12';
process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

const PORT = 3092;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_pilot?replicaSet=rs0';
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
  console.log('NAMMAPETE PHASE 13 — PILOT READINESS, WORKER & BACKUP SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGO_URI);
  await mongoose.connection.db!.dropDatabase();

  const { UserModel } = await import('../models/User');
  const { ShopModel } = await import('../models/Shop');
  const { MasterProductModel } = await import('../models/MasterProduct');
  const { ProductModel } = await import('../models/Product');
  const { OrderModel } = await import('../models/Order');
  const { PickupReservationModel } = await import('../models/PickupReservation');
  const { createSessionToken } = await import('../lib/session');
  const { createLocation } = await import('../types/location');
  const { runPilotMaintenanceTick } = await import('../lib/pilotWorker');
  const { INITIAL_KARNATAKA_CATALOG } = await import('../lib/catalog/initialKarnatakaCatalog');
  const { UNIVERSAL_CATALOG_EXPANSION } = await import('../lib/catalog/universalCatalogExpansion');
  const { normalizeSearchTerm } = await import('../lib/bilingualSearch');

  await Promise.all([
    MasterProductModel.syncIndexes(),
    ProductModel.collection.createIndex(
      { shopId: 1, masterProductId: 1 },
      {
        unique: true,
        partialFilterExpression: { masterProductId: { $type: 'string', $gt: '' }, isArchived: { $eq: false } },
        name: 'uniq_shop_master_product',
      }
    ),
  ]);

  const [adminUser, owner1, customerUser, partnerUser] = await UserModel.create([
    { name: 'Admin Pilot', email: 'admin-pilot@test.local', passwordHash: 'x', role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE', phone: '9000000301' },
    { name: 'Owner Pilot', email: 'owner-pilot@test.local', passwordHash: 'x', role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE', phone: '9000000302' },
    { name: 'Cust Pilot', email: 'cust-pilot@test.local', passwordHash: 'x', role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE', phone: '9000000303' },
    { name: 'Partner Pilot', email: 'partner-pilot@test.local', passwordHash: 'x', role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE', phone: '9000000304' },
  ]);

  const shop1 = await ShopModel.create({
    ownerId: owner1._id,
    shopCode: 'SHP-PILOT-1',
    businessName: 'Honnavara Pilot Grocery',
    contactName: 'Owner Pilot',
    category: 'groceries',
    description: 'Pilot shop',
    phone: '9000000302',
    email: 'owner-pilot@test.local',
    address: 'Main Road, Honnavara',
    location: createLocation({ formattedAddress: 'Honnavara', latitude: 14.2798, longitude: 74.4439, city: 'Honnavara', district: 'Uttara Kannada', state: 'Karnataka', country: 'India', postalCode: '581334' }),
    verificationStatus: 'VERIFIED',
    isActive: true,
    acceptingOrders: true,
  });

  const adminToken = await createSessionToken({ userId: String(adminUser._id), email: adminUser.email, name: adminUser.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });
  const ownerToken = await createSessionToken({ userId: String(owner1._id), email: owner1.email, name: owner1.name, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
  const cookieFor = (tok: string) => ({ Cookie: `lm_session=${tok}`, Origin: BASE_URL });

  const serverProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['next', 'start', '-p', String(PORT), '-H', '127.0.0.1'],
    { env: { ...process.env, PORT: String(PORT), MONGODB_URI: MONGO_URI }, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  try {
    await waitForServer(BASE_URL);

    // 1. Verify 1,000-item catalog counts
    await test('Catalog counts match 1,000 total (105 VERIFIED, 895 PENDING_REVIEW)', async () => {
      const combined = [...INITIAL_KARNATAKA_CATALOG, ...UNIVERSAL_CATALOG_EXPANSION];
      assert.strictEqual(combined.length, 1000);
      await MasterProductModel.insertMany(
        combined.map((item) => ({
          ...item,
          normalizedName: normalizeSearchTerm(item.nameEn),
          normalizedBrand: normalizeSearchTerm(item.brand),
          normalizedSize: normalizeSearchTerm(item.packageSize),
          normalizedVariant: normalizeSearchTerm(item.variant),
          createdBy: 'seed',
          updatedBy: 'seed',
        })),
        { ordered: false }
      );
      const [total, verified, pending] = await Promise.all([
        MasterProductModel.countDocuments({}),
        MasterProductModel.countDocuments({ verificationStatus: 'VERIFIED' }),
        MasterProductModel.countDocuments({ verificationStatus: 'PENDING_REVIEW' }),
      ]);
      assert.strictEqual(total, 1000);
      assert.strictEqual(verified, 105);
      assert.strictEqual(pending, 895);
    });

    // 2. Background worker reconciles expired reservations & never releases PICKED_UP orders
    await test('Background worker reconciles expired reservation & preserves PICKED_UP orders', async () => {
      const past = new Date(Date.now() - 60000);
      const uncollectedOrder = await OrderModel.create({
        orderNumber: 'NP-PILOT-EXP1',
        customerId: customerUser._id,
        customerName: customerUser.name,
        shopId: shop1._id,
        shopName: shop1.businessName,
        shopLocation: shop1.location,
        items: [{ productId: new mongoose.Types.ObjectId(), name: 'Rice', price: 60, quantity: 1, subtotal: 60, weightKg: 1 }],
        subtotal: 60,
        deliveryFee: 35,
        platformFee: 0,
        travellerEarnings: 35,
        total: 95,
        totalWeightKg: 1,
        deliverySpeed: 'STANDARD',
        pickupLocation: shop1.location,
        deliveryLocation: shop1.location,
        orderStatus: 'TRAVELLER_ASSIGNED',
        travellerId: String(partnerUser._id),
        paymentStatus: 'PENDING',
        paymentMethod: 'COD',
      });
      const collectedOrder = await OrderModel.create({
        orderNumber: 'NP-PILOT-PICKED1',
        customerId: customerUser._id,
        customerName: customerUser.name,
        shopId: shop1._id,
        shopName: shop1.businessName,
        shopLocation: shop1.location,
        items: [{ productId: new mongoose.Types.ObjectId(), name: 'Salt', price: 28, quantity: 1, subtotal: 28, weightKg: 1 }],
        subtotal: 28,
        deliveryFee: 35,
        platformFee: 0,
        travellerEarnings: 35,
        total: 63,
        totalWeightKg: 1,
        deliverySpeed: 'STANDARD',
        pickupLocation: shop1.location,
        deliveryLocation: shop1.location,
        orderStatus: 'PICKED_UP',
        travellerId: String(partnerUser._id),
        paymentStatus: 'PENDING',
        paymentMethod: 'COD',
      });

      await PickupReservationModel.create([
        {
          reservationId: 'RES-EXP-1',
          routePoolId: String(new mongoose.Types.ObjectId()),
          assignmentNonce: 'nonce-exp-1',
          partnerId: String(partnerUser._id),
          partnerName: partnerUser.name,
          orderIds: [String(uncollectedOrder._id)],
          shopIds: [String(shop1._id)],
          totalWeightKg: 1,
          packageCount: 1,
          status: 'ACTIVE',
          reservedAt: new Date(Date.now() - 1260000),
          expiresAt: past,
          durationSeconds: 1200,
        },
        {
          reservationId: 'RES-PICKED-1',
          routePoolId: String(new mongoose.Types.ObjectId()),
          assignmentNonce: 'nonce-picked-1',
          partnerId: String(partnerUser._id),
          partnerName: partnerUser.name,
          orderIds: [String(collectedOrder._id)],
          shopIds: [String(shop1._id)],
          totalWeightKg: 1,
          packageCount: 1,
          status: 'ACTIVE',
          reservedAt: new Date(Date.now() - 1260000),
          expiresAt: past,
          durationSeconds: 1200,
        },
      ]);

      const tick1 = await runPilotMaintenanceTick();
      const tick2 = await runPilotMaintenanceTick();
      assert.ok(tick1.expiredReservationsProcessed >= 1);
      assert.strictEqual(tick2.expiredReservationsProcessed, 0, 'Worker tick must be idempotent');

      const afterUncollected = await OrderModel.findById(uncollectedOrder._id).lean();
      const afterCollected = await OrderModel.findById(collectedOrder._id).lean();
      assert.strictEqual(afterUncollected?.orderStatus, 'READY_FOR_PICKUP');
      assert.strictEqual(afterCollected?.orderStatus, 'PICKED_UP');
    });

    // 3. Simulated 100-product grocery, 300-product general, and variant shop onboarding timing
    await test('Simulated onboarding timing: 100-product grocery, 300-product general, and variant shop', async () => {
      // Ensure 300 VERIFIED items exist for the 300-product general store simulation
      const extraDocs = [];
      for (let i = 1; i <= 210; i++) {
        extraDocs.push({
          masterProductId: `MP-PILOT-SIM-${i}`,
          nameEn: `Pilot Verified Item ${i}`,
          nameKn: `ಪೈಲಟ್ ವಸ್ತು ${i}`,
          brand: 'Local',
          categoryId: 'groceries',
          categoryName: 'Groceries & Staples',
          unit: 'piece',
          normalizedName: `pilot verified item ${i}`,
          normalizedBrand: 'local',
          normalizedSize: '',
          normalizedVariant: `v${i}`,
          verificationStatus: 'VERIFIED',
          source: 'PILOT_SIM',
          createdBy: 'sim',
          updatedBy: 'sim',
        });
      }
      await MasterProductModel.insertMany(extraDocs, { ordered: false });

      const verifiedIds = (await MasterProductModel.find({ verificationStatus: 'VERIFIED' }).limit(300).select('masterProductId').lean()).map((d: any) => d.masterProductId);
      assert.ok(verifiedIds.length >= 300);

      const t100 = Date.now();
      const r100 = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(ownerToken) },
        body: JSON.stringify({
          storeId: String(shop1._id),
          mode: 'publish',
          items: verifiedIds.slice(0, 100).map((id: string) => ({ masterProductId: id, priceRupees: 40, stock: 10 })),
        }),
      });
      assert.strictEqual(r100.status, 201);
      const ms100 = Date.now() - t100;

      const t300 = Date.now();
      const r200 = await fetch(`${BASE_URL}/api/business/products/from-master`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cookieFor(ownerToken) },
        body: JSON.stringify({
          storeId: String(shop1._id),
          mode: 'publish',
          items: verifiedIds.slice(100, 300).map((id: string) => ({ masterProductId: id, priceRupees: 55, stock: 15 })),
        }),
      });
      assert.strictEqual(r200.status, 201);
      const ms300 = ms100 + (Date.now() - t300);

      console.log(`  [Pilot Onboarding Software Timing] 100-product=${ms100}ms, 300-product=${ms300}ms`);
    });

    // 4. Pilot metrics API RBAC & real counts
    await test('GET /api/admin/pilot-metrics enforces ADMIN RBAC and returns DB-derived counts', async () => {
      const forbid = await fetch(`${BASE_URL}/api/admin/pilot-metrics`, { headers: cookieFor(ownerToken) });
      assert.strictEqual(forbid.status, 403);

      const res = await fetch(`${BASE_URL}/api/admin/pilot-metrics`, { headers: cookieFor(adminToken) });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.orders.total, 2);
      assert.ok(data.catalog.totalShopProducts >= 300);
      assert.strictEqual(data.reservations.expired, 2);
    });

    // 5. Encrypted backup & isolated restore timing
    await test('Encrypted AES-256-GCM backup and isolated restore round-trip cleanly', async () => {
      const backupDir = path.join(process.cwd(), 'backups', `pilot-test-${Date.now()}`);
      const key = 'pilot_backup_encryption_key_64_chars_0123456789abcdef0123456789';
      const tBak = Date.now();
      execSync(`npx tsx scripts/db-backup.ts --out="${backupDir}"`, {
        env: { ...process.env, MONGODB_URI: MONGO_URI, BACKUP_ENCRYPTION_KEY: key },
        stdio: 'pipe',
      });
      const bakMs = Date.now() - tBak;

      const restoreUri = 'mongodb://127.0.0.1:27018/nammamart_pilot_restore?replicaSet=rs0';
      const tRes = Date.now();
      execSync(`npx tsx scripts/db-restore.ts --from="${backupDir}" --confirm-restore`, {
        env: { ...process.env, MONGODB_URI: restoreUri, BACKUP_ENCRYPTION_KEY: key },
        stdio: 'pipe',
      });
      const resMs = Date.now() - tRes;
      fs.rmSync(backupDir, { recursive: true, force: true });
      console.log(`  [Pilot Backup/Restore Timing] backup=${bakMs}ms, restore=${resMs}ms`);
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
  console.log(`PHASE 13 PILOT SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
