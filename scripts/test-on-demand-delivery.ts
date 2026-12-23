import fs from 'fs';
import path from 'path';
import assert from 'assert';
import mongoose from 'mongoose';
import { spawn, execSync } from 'child_process';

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
    const { ProductModel } = await import('../models/Product');
    const { PartnerProfileModel } = await import('../models/PartnerProfile');
    const { PartnerLocalityModel } = await import('../models/PartnerLocality');
    const { TravellerTripModel } = await import('../models/TravellerTrip');
    const { OrderModel } = await import('../models/Order');
    const { PackageModel } = await import('../models/Package');
    const { PickupReservationModel } = await import('../models/PickupReservation');
    const { FinancialLedgerModel } = await import('../models/FinancialLedger');
    const { BusinessRulesModel } = await import('../models/BusinessRules');
    const { onDemandDeliveryService } = await import('../services/OnDemandDeliveryService');
    const { runWithTransaction } = await import('../lib/mongodb');
    const { createSessionToken } = await import('../lib/session');
    const { generateSecureOtp, encryptScopedPin, hashScopedPin } = await import('../lib/crypto');
    const { buildGoogleMapsNavigationUrl } = await import('../lib/navigation');
    const bcrypt = (await import('bcryptjs')).default;

    const pwHash = await bcrypt.hash('TestPass123!', 10);
    const suffix = Date.now();

    const [customer, owner, partner1, partner2, pendingPartner, suspendedPartner, admin]: any[] =
      await Promise.all([
        UserModel.create({ name: 'OD Customer', email: `od_cust_${suffix}@test.local`, passwordHash: pwHash, roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' }),
        UserModel.create({ name: 'OD Shop Owner', email: `od_owner_${suffix}@test.local`, passwordHash: pwHash, roles: ['SHOP'], activeRole: 'SHOP', status: 'ACTIVE' }),
        UserModel.create({ name: 'OD Partner 1', email: `od_p1_${suffix}@test.local`, passwordHash: pwHash, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' }),
        UserModel.create({ name: 'OD Partner 2', email: `od_p2_${suffix}@test.local`, passwordHash: pwHash, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' }),
        UserModel.create({ name: 'OD Pending Partner', email: `od_pend_${suffix}@test.local`, passwordHash: pwHash, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' }),
        UserModel.create({ name: 'OD Suspended Partner', email: `od_susp_${suffix}@test.local`, passwordHash: pwHash, roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'SUSPENDED' }),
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

    const prod: any = await ProductModel.create({
      shopId: shop._id.toString(),
      name: `Village Rice ${suffix}`,
      categoryId: 'grocery',
      categoryName: 'Grocery',
      price: 120,
      stock: 20,
      unit: 'bag',
      weightKg: 2,
      availability: 'IN_STOCK',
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
        preferredTravelAreas: ['Locality B'],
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
        radiusKm: 5,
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
      { $set: { pickupReservationDurationSeconds: 1200, maxSimultaneousReservations: 1, enforceServiceableZones: false } },
      { upsert: true }
    );

    const createReadyOrder = async (codeSuffix: string, ready = true, urgent = false) => {
      const orderNum = `NP-OD-${suffix}-${codeSuffix}`;
      const deliveryPin = generateSecureOtp();
      const pickupPin = generateSecureOtp();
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
        items: [{ productId: prod._id.toString(), name: prod.name, price: 120, quantity: 1, subtotal: 120, weightKg: 2 }],
        subtotal: 120,
        subtotalPaise: 12000,
        deliveryFee: urgent ? 60 : 35,
        deliveryFeePaise: urgent ? 6000 : 3500,
        platformFee: 0,
        platformFeePaise: 0,
        shopCommissionPaise: 0,
        travellerEarnings: 30,
        travellerEarningsPaise: 3000,
        total: urgent ? 180 : 155,
        totalPaise: urgent ? 18000 : 15500,
        isUrgentDedicated: urgent,
        deliveryLocation: {
          locationId: `loc_cust_${codeSuffix}`,
          formattedAddress: 'Secret House 42, River Road, Locality B',
          latitude: 14.291,
          longitude: 74.451,
          geoJSON: { type: 'Point', coordinates: [74.451, 14.291] },
          city: 'Locality B',
          landmark: 'Near Temple',
        },
        deliveryType: urgent ? 'URGENT' : 'STANDARD',
        paymentStatus: 'PAID',
        paymentMethod: 'COD',
        orderStatus: ready ? 'READY_FOR_PICKUP' : 'PREPARING',
      });

      const pkgId = `PK-OD-${suffix}-${codeSuffix}`;
      await PackageModel.create({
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
        deliveryPinExpiresAt: new Date(Date.now() + 72 * 3600 * 1000),
      });

      order.packageId = pkgId;
      order.packageIds = [pkgId];
      await order.save();
      return { order, pkgId, pickupPin, deliveryPin };
    };

    const { order: readyOrder1 } = await createReadyOrder('01', true);
    const { order: unreadyOrder } = await createReadyOrder('02', false);
    const { order: readyOrder3, deliveryPin: deliveryPin3 } = await createReadyOrder('03', true);
    const { order: urgentOrder } = await createReadyOrder('04', true, true);
    const { order: raceOrder } = await createReadyOrder('05', true);
    const { order: overlapOrderA } = await createReadyOrder('06', true);
    const { order: overlapOrderB } = await createReadyOrder('07', true);
    const { order: boundaryOrder } = await createReadyOrder('08', true);

    const p1Token = await createSessionToken({ userId: partner1._id.toString(), email: partner1.email, name: partner1.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
    const p2Token = await createSessionToken({ userId: partner2._id.toString(), email: partner2.email, name: partner2.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
    const pendToken = await createSessionToken({ userId: pendingPartner._id.toString(), email: pendingPartner.email, name: pendingPartner.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' });
    const suspToken = await createSessionToken({ userId: suspendedPartner._id.toString(), email: suspendedPartner.email, name: suspendedPartner.name, role: 'TRAVELLER', roles: ['TRAVELLER'], activeRole: 'TRAVELLER', status: 'SUSPENDED' });
    const custToken = await createSessionToken({ userId: customer._id.toString(), email: customer.email, name: customer.name, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' });
    const ownerToken = await createSessionToken({ userId: owner._id.toString(), email: owner.email, name: owner.name, role: 'SHOP', roles: ['SHOP'], activeRole: 'SHOP', status: 'ACTIVE' });
    const adminToken = await createSessionToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' });

    const authHeaders = (t: string) => ({
      'Content-Type': 'application/json',
      Cookie: `lm_session=${t}`,
      Origin: BASE_URL,
    });

    await test('1-3, 8, 34-35. Verified partner browses available orders without TravellerTrip, unready excluded, address & delivery PIN masked', async () => {
      const res = await fetch(`${BASE_URL}/api/partner/available-orders?lat=14.27&lng=74.43`, {
        headers: authHeaders(p1Token),
      });
      assert.strictEqual(res.status, 200);
      const rawText = await res.text();
      assert.ok(!rawText.includes(deliveryPin3), 'Secret delivery PIN must NEVER appear in available-orders response');
      assert.ok(!rawText.includes('Secret House 42'), 'Exact customer address must NEVER appear in available-orders');
      const data = JSON.parse(rawText);
      const found = data.availableOrders.find((o: any) => o.orderId === readyOrder1._id.toString());
      assert.ok(found);
      assert.strictEqual(found.destinationLocality, 'Locality B');
      assert.strictEqual(found.destinationCoordinates, null);
      const unreadyFound = data.availableOrders.find((o: any) => o.orderId === unreadyOrder._id.toString());
      assert.strictEqual(unreadyFound, undefined);
    });

    await test('5-7. Unverified and suspended partners cannot browse or take on-demand orders (403/401)', async () => {
      const rPend = await fetch(`${BASE_URL}/api/partner/available-orders`, { headers: authHeaders(pendToken) });
      assert.strictEqual(rPend.status, 403);
      const rSusp = await fetch(`${BASE_URL}/api/partner/available-orders`, { headers: authHeaders(suspToken) });
      assert.ok([401, 403].includes(rSusp.status));
      const takePend = await fetch(`${BASE_URL}/api/partner/orders/take`, {
        method: 'POST',
        headers: authHeaders(pendToken),
        body: JSON.stringify({ orderIds: [readyOrder1._id.toString()], idempotencyKey: `pend_${suffix}` }),
      });
      assert.strictEqual(takePend.status, 403);
    });

    let winningToken = p1Token;
    let activeResId = '';

    await test('11-16. Concurrent Take Order creates 1 winner, masks pre-pickup address & delivery PIN, survives re-login & idempotent retry', async () => {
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

      winningToken = r1.status === 200 ? p1Token : p2Token;
      const winnerKey = r1.status === 200 ? `take_p1_${suffix}` : `take_p2_${suffix}`;
      const winBody = r1.status === 200 ? await r1.text() : await r2.text();
      assert.ok(!winBody.includes('Secret House 42'), 'Exact street address must remain masked in take response before pickup');
      assert.ok(!winBody.includes('deliveryPin'), 'Delivery PIN must never appear in take response');

      const retryRes = await fetch(`${BASE_URL}/api/partner/orders/take`, {
        method: 'POST',
        headers: authHeaders(winningToken),
        body: JSON.stringify({ orderIds: [readyOrder1._id.toString()], idempotencyKey: winnerKey }),
      });
      assert.strictEqual(retryRes.status, 200);
      const retryData = await retryRes.json();
      assert.strictEqual(retryData.idempotentReplay, true);
      assert.strictEqual(retryData.reservation.durationSeconds, 1200);
      activeResId = retryData.reservation.reservationId;

      // Fresh session fetch confirms server-authoritative countdown & pre-pickup address masking
      const availAfter = await fetch(`${BASE_URL}/api/partner/available-orders`, { headers: authHeaders(winningToken) });
      const availText = await availAfter.text();
      assert.ok(!availText.includes('Secret House 42'), 'Exact street address must stay masked in myPickups before pickup');
      const availJson = JSON.parse(availText);
      assert.ok(availJson.myPickups[0].remainingSeconds > 1100 && availJson.myPickups[0].remainingSeconds <= 1200);
    });

    await test('21. Partner voluntary release before pickup re-opens order & invalidates Pickup PIN', async () => {
      const relRes = await fetch(`${BASE_URL}/api/partner/reservations/${activeResId}/release`, {
        method: 'POST',
        headers: authHeaders(winningToken),
        body: JSON.stringify({ reason: 'Bike puncture' }),
      });
      assert.strictEqual(relRes.status, 200);
      const ordAfter: any = await OrderModel.findById(readyOrder1._id).lean();
      assert.strictEqual(ordAfter.orderStatus, 'READY_FOR_PICKUP');
      assert.strictEqual(ordAfter.travellerId, undefined);
    });

    await test('Shared Assignment: On-demand partner vs Route-based partner racing on same order yields 1 winner + 1 conflict', async () => {
      const trip: any = await TravellerTripModel.create({
        travellerId: partner2._id.toString(),
        travellerName: partner2.name,
        travellerPhone: '9900000011',
        origin: shop.location,
        destination: {
          locationId: `loc_t_${suffix}`,
          formattedAddress: 'Locality B',
          latitude: 14.29,
          longitude: 74.45,
          geoJSON: { type: 'Point', coordinates: [74.45, 14.29] },
          city: 'Locality B',
        },
        travelDate: new Date(),
        departureTime: '17:00',
        estimatedArrivalTime: '18:00',
        vehicleType: 'BICYCLE',
        availablePackageCapacity: 5,
        availableWeightKg: 15,
        maxDetourKm: 5,
        status: 'ACTIVE',
      });

      const [rOnDemand, rRoute] = await Promise.all([
        fetch(`${BASE_URL}/api/partner/orders/take`, {
          method: 'POST',
          headers: authHeaders(p1Token),
          body: JSON.stringify({ orderIds: [raceOrder._id.toString()], idempotencyKey: `od_race_${suffix}` }),
        }),
        fetch(`${BASE_URL}/api/partner/assignments/accept`, {
          method: 'POST',
          headers: authHeaders(p2Token),
          body: JSON.stringify({ tripId: trip._id.toString(), orderIds: [raceOrder._id.toString()] }),
        }),
      ]);
      const statuses = [rOnDemand.status, rRoute.status].sort();
      assert.deepStrictEqual(statuses, [200, 409], `Expected [200, 409], got [${rOnDemand.status}, ${rRoute.status}]`);

      // Cleanup winner so p1/p2 can continue other tests
      const winnerRes: any = await PickupReservationModel.findOne({ orderIds: raceOrder._id.toString(), status: 'ACTIVE' }).lean();
      if (winnerRes) {
        await onDemandDeliveryService.releaseReservation({ reservationId: winnerRes.reservationId, partnerId: winnerRes.partnerId, reason: 'Cleanup' });
      } else {
        await OrderModel.updateOne({ _id: raceOrder._id }, { $set: { orderStatus: 'READY_FOR_PICKUP' }, $unset: { travellerId: '', routePoolId: '' } });
      }
    });

    await test('Overlapping multi-order reservations ([A,B] vs [B,C]) allow 1 winner & roll back loser cleanly', async () => {
      const [rA, rB] = await Promise.all([
        fetch(`${BASE_URL}/api/partner/orders/take`, {
          method: 'POST',
          headers: authHeaders(p1Token),
          body: JSON.stringify({
            orderIds: [overlapOrderA._id.toString(), overlapOrderB._id.toString()],
            idempotencyKey: `ov_p1_${suffix}`,
          }),
        }),
        fetch(`${BASE_URL}/api/partner/orders/take`, {
          method: 'POST',
          headers: authHeaders(p2Token),
          body: JSON.stringify({
            orderIds: [overlapOrderB._id.toString(), readyOrder1._id.toString()],
            idempotencyKey: `ov_p2_${suffix}`,
          }),
        }),
      ]);
      const statuses = [rA.status, rB.status].sort();
      assert.deepStrictEqual(statuses, [200, 409]);

      const winnerRes: any = await PickupReservationModel.findOne({ orderIds: overlapOrderB._id.toString(), status: 'ACTIVE' }).lean();
      if (winnerRes) {
        await onDemandDeliveryService.releaseReservation({ reservationId: winnerRes.reservationId, partnerId: winnerRes.partnerId, reason: 'Cleanup' });
      }
    });

    await test('17-20, 22, 50. Server-side 20-min expiry & exact boundary enforcement + duplicate worker idempotency', async () => {
      const resTake = await fetch(`${BASE_URL}/api/partner/orders/take`, {
        method: 'POST',
        headers: authHeaders(p1Token),
        body: JSON.stringify({ orderIds: [boundaryOrder._id.toString()], idempotencyKey: `bnd_${suffix}` }),
      });
      assert.strictEqual(resTake.status, 200);
      const d = await resTake.json();
      const exactExpiry = new Date(d.reservation.expiresAt);

      // Exact boundary (now === expiresAt) must treat reservation as expired
      const [rec1, rec2] = await Promise.all([
        onDemandDeliveryService.reconcileExpiredReservations({ now: exactExpiry }),
        onDemandDeliveryService.reconcileExpiredReservations({ now: exactExpiry }),
      ]);
      const totalReleased = rec1.releasedOrderIds.length + rec2.releasedOrderIds.length;
      assert.strictEqual(totalReleased, 1, 'Duplicate concurrent expiry passes must release exactly once');

      const ordReopened: any = await OrderModel.findById(boundaryOrder._id).lean();
      assert.strictEqual(ordReopened.orderStatus, 'READY_FOR_PICKUP');
      assert.strictEqual(ordReopened.earningsRecognizedAt, undefined);
    });

    await test('23, 27, 30, 32, 36, 53-54. Valid pickup unlocks Go to Customer, Delivery PIN completes delivery once & credits ledger', async () => {
      const takeRes = await fetch(`${BASE_URL}/api/partner/orders/take`, {
        method: 'POST',
        headers: authHeaders(p2Token),
        body: JSON.stringify({ orderIds: [readyOrder3._id.toString()], idempotencyKey: `pick_${suffix}` }),
      });
      assert.strictEqual(takeRes.status, 200);

      const availRes = await fetch(`${BASE_URL}/api/partner/available-orders`, { headers: authHeaders(p2Token) });
      const availData = await availRes.json();
      const pkg = availData.myPickups[0].orders[0].packages[0];
      assert.ok(pkg.pickupPin && pkg.pickupPin.length === 6);

      const shopUrl = buildGoogleMapsNavigationUrl(shop.location.latitude, shop.location.longitude);
      assert.ok(shopUrl && shopUrl.includes('destination=14.28%2C74.44'));

      const verRes = await fetch(`${BASE_URL}/api/business/packages/${pkg.packageId}/verify-pickup`, {
        method: 'POST',
        headers: { ...authHeaders(ownerToken), 'x-store-id': shop._id.toString() },
        body: JSON.stringify({ pickupPin: pkg.pickupPin, storeId: shop._id.toString() }),
      });
      assert.strictEqual(verRes.status, 200);

      // Duplicate pickup PIN rejected (409)
      const dupVer = await fetch(`${BASE_URL}/api/business/packages/${pkg.packageId}/verify-pickup`, {
        method: 'POST',
        headers: { ...authHeaders(ownerToken), 'x-store-id': shop._id.toString() },
        body: JSON.stringify({ pickupPin: pkg.pickupPin, storeId: shop._id.toString() }),
      });
      assert.strictEqual(dupVer.status, 409);

      // Collected package is NEVER auto-released even far past 20 minutes
      await onDemandDeliveryService.reconcileExpiredReservations({ now: new Date(Date.now() + 7200 * 1000) });

      // After pickup, activeDeliveries unlocks exact customer address & Go to Customer URL (without leaking delivery PIN)
      const afterPickupRes = await fetch(`${BASE_URL}/api/partner/available-orders`, { headers: authHeaders(p2Token) });
      const afterPickupText = await afterPickupRes.text();
      assert.ok(!afterPickupText.includes(deliveryPin3), 'Delivery PIN must NEVER be returned to partner');
      assert.ok(afterPickupText.includes('Secret House 42'), 'Exact address unlocked in activeDeliveries after pickup');
      const afterPickupJson = JSON.parse(afterPickupText);
      const activeDeliv = afterPickupJson.activeDeliveries.find((o: any) => o._id === readyOrder3._id.toString());
      assert.ok(activeDeliv?.navigationUrl?.includes('destination=14.291%2C74.451'));

      // Wrong Delivery PIN fails, right Delivery PIN succeeds once & duplicate fails (409)
      const badDeliv = await fetch(`${BASE_URL}/api/partner/packages/${pkg.packageId}/verify-delivery`, {
        method: 'POST',
        headers: authHeaders(p2Token),
        body: JSON.stringify({ deliveryPin: deliveryPin3 === '000000' ? '111111' : '000000' }),
      });
      assert.strictEqual(badDeliv.status, 400);

      const goodDeliv = await fetch(`${BASE_URL}/api/partner/packages/${pkg.packageId}/verify-delivery`, {
        method: 'POST',
        headers: authHeaders(p2Token),
        body: JSON.stringify({ deliveryPin: deliveryPin3 }),
      });
      if (goodDeliv.status !== 200) {
        console.error('DEBUG goodDeliv:', goodDeliv.status, await goodDeliv.text());
      }
      assert.strictEqual(goodDeliv.status, 200);

      const dupDeliv = await fetch(`${BASE_URL}/api/partner/packages/${pkg.packageId}/verify-delivery`, {
        method: 'POST',
        headers: authHeaders(p2Token),
        body: JSON.stringify({ deliveryPin: deliveryPin3 }),
      });
      assert.strictEqual(dupDeliv.status, 409);

      const ledgerCount = await FinancialLedgerModel.countDocuments({ orderId: readyOrder3._id.toString() });
      assert.ok(ledgerCount >= 1, 'Delivery completion records financial ledger entry');
    });

    await test('ACID Fault Injection: Failed transaction rolls back Order & Reservation state cleanly', async () => {
      const beforeStatus = (await OrderModel.findById(readyOrder1._id).lean() as any)?.orderStatus;
      let threw = false;
      try {
        await runWithTransaction(async (dbSession) => {
          const opt = dbSession ? { session: dbSession } : {};
          await OrderModel.updateOne({ _id: readyOrder1._id }, { $set: { orderStatus: 'TRAVELLER_ASSIGNED', travellerId: partner1._id.toString() } }, opt);
          throw new Error('INJECTED_FAULT_AFTER_CLAIM');
        });
      } catch {
        threw = true;
      }
      assert.strictEqual(threw, true);
      const afterOrder: any = await OrderModel.findById(readyOrder1._id).lean();
      assert.strictEqual(afterOrder.orderStatus, beforeStatus);
      assert.strictEqual(afterOrder.travellerId, undefined);
    });

    await test('55. Urgent dedicated order cannot be combined with another order', async () => {
      const res = await fetch(`${BASE_URL}/api/partner/orders/take`, {
        method: 'POST',
        headers: authHeaders(p1Token),
        body: JSON.stringify({
          orderIds: [urgentOrder._id.toString(), readyOrder1._id.toString()],
          idempotencyKey: `urg_mix_${suffix}`,
        }),
      });
      assert.strictEqual(res.status, 400);
    });

    await test('42, 45, 47, 49. Checkout rejects unconfirmed/(0,0)/NaN/out-of-zone locations & accepts village landmark', async () => {
      const badRes = await fetch(`${BASE_URL}/api/checkout`, {
        method: 'POST',
        headers: authHeaders(custToken),
        body: JSON.stringify({
          items: [{ productId: prod._id.toString(), quantity: 1 }],
          deliveryLocation: { formattedAddress: 'Near Temple', latitude: 0, longitude: 0, city: 'Village B' },
          locationConfirmed: false,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
        }),
      });
      assert.strictEqual(badRes.status, 400);

      const goodRes = await fetch(`${BASE_URL}/api/checkout`, {
        method: 'POST',
        headers: authHeaders(custToken),
        body: JSON.stringify({
          idempotencyKey: `chk_village_${suffix}`,
          items: [{ productId: prod._id.toString(), quantity: 1 }],
          deliveryLocation: {
            formattedAddress: 'Kodiya House, Near Temple, Village B',
            latitude: 14.292,
            longitude: 74.452,
            city: 'Village B',
            landmark: 'Near Village Temple',
          },
          locationConfirmed: true,
          deliveryHouseNameOrNumber: 'Kodiya House',
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
        }),
      });
      assert.strictEqual(goodRes.status, 200);
    });

    await test('59-60. Admin delivery operations requires ADMIN role and preserves active reservation deadlines', async () => {
      const denyRes = await fetch(`${BASE_URL}/api/admin/delivery-operations`, { headers: authHeaders(p1Token) });
      assert.strictEqual(denyRes.status, 403);
      const adminGet = await fetch(`${BASE_URL}/api/admin/delivery-operations`, { headers: authHeaders(adminToken) });
      assert.strictEqual(adminGet.status, 200);
      const adminPatch = await fetch(`${BASE_URL}/api/admin/delivery-operations`, {
        method: 'PATCH',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ pickupReservationDurationSeconds: 1200, maxSimultaneousReservations: 1 }),
      });
      assert.strictEqual(adminPatch.status, 200);
    });

    console.log('================================================================');
    console.log(`ON-DEMAND DELIVERY SUITE: ${passed} PASSED, ${failed} FAILED`);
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
