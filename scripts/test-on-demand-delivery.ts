import fs from 'fs';
import path from 'path';
import assert from 'assert';
import mongoose from 'mongoose';
import { spawn } from 'child_process';

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m && !process.env[m[1].trim()]) {
        process.env[m[1].trim()] = m[2].trim();
      }
    }
  }
}

loadEnvLocal();
process.env.JWT_SECRET = process.env.JWT_SECRET || 'on_demand_test_jwt_secret_1234567890';
process.env.PIN_SECRET = process.env.PIN_SECRET || 'on_demand_test_pin_secret_1234567890';
process.env.ALLOW_MOCK_INTEGRATIONS = 'false';

const PORT = 3098;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGO_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart_ondemand_test?replicaSet=rs0';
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
  console.log('NAMMAPETE ON-DEMAND DELIVERY & 20-MIN RESERVATION TEST SUITE');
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
    const { PartnerProfileModel } = await import('../models/PartnerProfile');
    const { PartnerLocalityModel } = await import('../models/PartnerLocality');
    const { OrderModel } = await import('../models/Order');
    const { PackageModel } = await import('../models/Package');
    const { BusinessRulesModel } = await import('../models/BusinessRules');
    const { createSessionToken } = await import('../lib/session');
    const { generateSecureOtp, encryptScopedPin, hashScopedPin } = await import('../lib/crypto');
    const bcrypt = (await import('bcryptjs')).default;

    const pwHash = await bcrypt.hash('TestPass123!', 10);
    const suffix = Date.now();

    const [customer, owner, partner1, partner2, pendingPartner, admin]: any[] = await Promise.all([
      UserModel.create({ name: 'OD Customer', email: `od_cust_${suffix}@test.local`, passwordHash: pwHash, roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' }),
      UserModel.create({ name: 'OD Shop Owner', email: `od_owner_${suffix}@test.local`, passwordHash: pwHash, roles: ['SHOP'], activeRole: 'SHOP', status: 'ACTIVE' }),
      UserModel.create({ name: 'OD Partner 1', email: `od_p1_${suffix}@test.local`, passwordHash: pwHash, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' }),
      UserModel.create({ name: 'OD Partner 2', email: `od_p2_${suffix}@test.local`, passwordHash: pwHash, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' }),
      UserModel.create({ name: 'OD Pending Partner', email: `od_pend_${suffix}@test.local`, passwordHash: pwHash, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' }),
      UserModel.create({ name: 'OD Admin', email: `od_admin_${suffix}@test.local`, passwordHash: pwHash, roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' }),
    ]);

    const shop: any = await ShopModel.create({
      ownerId: owner._id.toString(),
      name: `OD Store ${suffix}`,
      businessName: `OD Store ${suffix}`,
      contactName: owner.name,
      email: owner.email,
      category: 'Grocery',
      description: 'Test store',
      phone: '9900000001',
      address: 'Market Road, Locality A',
      location: {
        locationId: `loc_shop_${suffix}`,
        formattedAddress: 'Market Road, Locality A',
        latitude: 14.28,
        longitude: 74.44,
        geoJSON: { type: 'Point', coordinates: [74.44, 14.28] },
        city: 'Locality A',
      },
      verificationStatus: 'VERIFIED',
      isVerified: true,
      isOpen: true,
      isActive: true,
    });

    for (const p of [partner1, partner2]) {
      await PartnerProfileModel.create({
        partnerId: p._id.toString(),
        verificationStatus: 'VERIFIED',
        fullName: p.name,
        email: p.email,
        phone: '9900000011',
        profilePhotoUrl: '/brand/nammapete-icon.png',
        residentialAddress: 'Village Center',
        vehicleType: 'BICYCLE',
        maxPackageCapacity: 5,
        maxWeightKg: 15,
        age18PlusDeclared: true,
        age18PlusConfirmed: true,
        identityChecked: true,
        identityCheckMethod: 'IN_PERSON',
        contactVerified: true,
        contactVerificationMethod: 'PHONE_CALL',
        consentVersion: 'v1',
        consentAcceptedAt: new Date(),
      });
      await PartnerLocalityModel.create({
        partnerId: p._id.toString(),
        localityName: 'Locality B',
        city: 'Locality B',
        centroid: {
          locationId: `loc_p_${p._id}`,
          formattedAddress: 'Locality B',
          latitude: 14.29,
          longitude: 74.45,
          geoJSON: { type: 'Point', coordinates: [74.45, 14.29] },
          city: 'Locality B',
        },
        serviceRadiusKm: 5,
        verificationStatus: 'ADMIN_APPROVED',
      });
    }

    await PartnerProfileModel.create({
      partnerId: pendingPartner._id.toString(),
      verificationStatus: 'PENDING_VERIFICATION',
      fullName: pendingPartner.name,
      email: pendingPartner.email,
      phone: '9900000012',
      profilePhotoUrl: '/brand/nammapete-icon.png',
      residentialAddress: 'Village Center',
      vehicleType: 'BICYCLE',
    });

    await BusinessRulesModel.findOneAndUpdate(
      {},
      { $set: { pickupReservationDurationSeconds: 1200, maxSimultaneousReservations: 1 } },
      { upsert: true }
    );

    const createReadyOrder = async (codeSuffix: string, ready = true) => {
      const orderNum = `NP-OD-${suffix}-${codeSuffix}`;
      const order: any = await OrderModel.create({
        orderNumber: orderNum,
        checkoutCode: orderNum,
        shopOrderCode: `${orderNum}-01`,
        customerId: customer._id.toString(),
        customerName: customer.name,
        customerPhone: '9900000099',
        shopId: shop._id.toString(),
        shopName: shop.businessName || shop.name,
        shopLocation: shop.location,
        items: [{ productId: `prod_${codeSuffix}`, name: 'Rice 2kg', price: 150, quantity: 1, subtotal: 150, weightKg: 2 }],
        subtotal: 150,
        subtotalPaise: 15000,
        deliveryFee: 35,
        deliveryFeePaise: 3500,
        platformFee: 0,
        platformFeePaise: 0,
        shopCommissionPaise: 0,
        travellerEarnings: 30,
        travellerEarningsPaise: 3000,
        total: 185,
        totalPaise: 18500,
        deliveryLocation: {
          locationId: `loc_cust_${codeSuffix}`,
          formattedAddress: 'House 42, River Road, Locality B',
          latitude: 14.291,
          longitude: 74.451,
          geoJSON: { type: 'Point', coordinates: [74.451, 14.291] },
          city: 'Locality B',
          landmark: 'Near Temple',
        },
        deliveryType: 'STANDARD',
        paymentStatus: 'PAID',
        paymentMethod: 'COD',
        orderStatus: ready ? 'READY_FOR_PICKUP' : 'PREPARING',
      });

      const pkgId = `PK-OD-${suffix}-${codeSuffix}`;
      const pickupPin = generateSecureOtp();
      const deliveryPin = generateSecureOtp();
      const pkg: any = await PackageModel.create({
        packageId: pkgId,
        checkoutSessionId: `chk_${codeSuffix}`,
        checkoutCode: orderNum,
        orderId: order._id.toString(),
        shopOrderCode: `${orderNum}-01`,
        orderNumber: orderNum,
        sequenceNumber: 1,
        totalOrderPackages: 1,
        shopId: shop._id.toString(),
        shopName: shop.businessName || shop.name,
        customerId: customer._id.toString(),
        destinationLocality: { city: 'Locality B', district: '', state: '', postalCode: '' },
        weightKg: 2,
        custodyState: ready ? 'READY_FOR_PICKUP' : 'CREATED',
        pickupPinHash: hashScopedPin('PICKUP', `${pkgId}:init`, pickupPin),
        pickupPinEncrypted: encryptScopedPin('PICKUP', pickupPin),
        deliveryPinHash: hashScopedPin('DELIVERY', `${pkgId}:${order._id.toString()}`, deliveryPin),
        deliveryPinEncrypted: encryptScopedPin('DELIVERY', deliveryPin),
      });

      order.packageId = pkgId;
      order.packageIds = [pkgId];
      await order.save();
      return { order, pkg, pickupPin, deliveryPin };
    };

    const { order: readyOrder1 } = await createReadyOrder('01', true);
    const { order: unreadyOrder } = await createReadyOrder('02', false);

    const p1Token = await createSessionToken({ userId: partner1._id.toString(), email: partner1.email, name: partner1.name, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
    const p2Token = await createSessionToken({ userId: partner2._id.toString(), email: partner2.email, name: partner2.name, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
    const pendToken = await createSessionToken({ userId: pendingPartner._id.toString(), email: pendingPartner.email, name: pendingPartner.name, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
    const custToken = await createSessionToken({ userId: customer._id.toString(), email: customer.email, name: customer.name, roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });

    const authHeaders = (t: string) => ({
      'Content-Type': 'application/json',
      Cookie: `localmesh_token=${t}`,
      Origin: BASE_URL,
    });

    await test('1-3. Verified partner browses available orders without TravellerTrip & masks customer address', async () => {
      const res = await fetch(`${BASE_URL}/api/partner/available-orders?lat=14.27&lng=74.43`, {
        headers: authHeaders(p1Token),
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(Array.isArray(data.availableOrders));
      const found = data.availableOrders.find((o: any) => o.orderId === readyOrder1._id.toString());
      assert.ok(found, 'Ready order should appear without declaring a trip');
      assert.strictEqual(found.destinationLocality, 'Locality B');
      assert.strictEqual(found.exactDeliveryAddress, undefined, 'Exact address must be masked before pickup');
      assert.strictEqual(found.customerPhone, undefined, 'Customer phone must be masked');
      const unreadyFound = data.availableOrders.find((o: any) => o.orderId === unreadyOrder._id.toString());
      assert.strictEqual(unreadyFound, undefined, 'Unready order must not be reservable');
    });

    await test('5. Unverified partner cannot browse or take on-demand orders (403)', async () => {
      const res = await fetch(`${BASE_URL}/api/partner/available-orders`, { headers: authHeaders(pendToken) });
      assert.strictEqual(res.status, 403);
      const takeRes = await fetch(`${BASE_URL}/api/partner/orders/take`, {
        method: 'POST',
        headers: authHeaders(pendToken),
        body: JSON.stringify({ orderIds: [readyOrder1._id.toString()], idempotencyKey: `pend_${suffix}` }),
      });
      assert.strictEqual(takeRes.status, 403);
    });

    await test('11-13. Concurrent Take Order creates 1 winner with 20-min reservation & idempotent retry', async () => {
      const [r1, r2] = await Promise.all([
        fetch(`${BASE_URL}/api/partner/orders/take`, {
          method: 'POST',
          headers: authHeaders(p1Token),
          body: JSON.stringify({ orderIds: [readyOrder1._id.toString()], idempotencyKey: `take_p1_${suffix}` }),
        }),
        fetch(`${BASE_URL}/api/partner/orders/take`, {
          method: 'POST',
          headers: authHeaders(p2Token),
          body: JSON.stringify({ orderIds: [readyOrder1._id.toString()], idempotencyKey: `take_p2_${suffix}` }),
        }),
      ]);
      const statuses = [r1.status, r2.status].sort();
      assert.deepStrictEqual(statuses, [200, 409]);

      const winnerToken = r1.status === 200 ? p1Token : p2Token;
      const winnerKey = r1.status === 200 ? `take_p1_${suffix}` : `take_p2_${suffix}`;
      const retryRes = await fetch(`${BASE_URL}/api/partner/orders/take`, {
        method: 'POST',
        headers: authHeaders(winnerToken),
        body: JSON.stringify({ orderIds: [readyOrder1._id.toString()], idempotencyKey: winnerKey }),
      });
      assert.strictEqual(retryRes.status, 200);
      const retryData = await retryRes.json();
      assert.strictEqual(retryData.reservation.durationSeconds, 1200);
    });

    await test('42. Checkout without confirmed delivery coordinates is rejected (400)', async () => {
      const res = await fetch(`${BASE_URL}/api/checkout`, {
        method: 'POST',
        headers: authHeaders(custToken),
        body: JSON.stringify({
          items: [{ productId: 'prod_01', quantity: 1 }],
          deliveryAddress: {
            recipientName: 'Village Customer',
            phone: '9900000099',
            formattedAddress: 'Near Temple, Village B',
            city: 'Village B',
            locationConfirmed: false,
          },
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
        }),
      });
      assert.strictEqual(res.status, 400);
    });

    console.log('================================================================');
    console.log(`ON-DEMAND DELIVERY SUITE: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================');
    if (failed > 0) process.exitCode = 1;
  } finally {
    serverProc.kill();
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
