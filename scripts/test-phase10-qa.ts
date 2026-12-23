/**
 * NammaPete Phase 10 — ACID, Concurrency, Reliability & Synthetic Performance Suite
 * Supports: --mode=all | acid | concurrency | reliability | performance
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, ChildProcess } from 'node:child_process';
import mongoose from 'mongoose';
import { connectDB, runWithTransaction } from '../lib/mongodb';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { PackageModel } from '../models/Package';
import { CustodyEventModel } from '../models/CustodyEvent';
import { FinancialLedgerModel } from '../models/FinancialLedger';
import { PricingAuditLogModel } from '../models/PricingAuditLog';
import { PartnerProfileModel } from '../models/PartnerProfile';
import { PartnerLocalityModel } from '../models/PartnerLocality';
import { TravellerTripModel } from '../models/TravellerTrip';
import { BusinessRulesModel } from '../models/BusinessRules';
import { financialLedgerService } from '../services/FinancialLedgerService';
import { routeMatchingService } from '../services/RouteMatchingService';
import { createLocation } from '../types/location';
import { DEFAULT_BUSINESS_RULES } from '../types/businessRules';

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';
const JWT_SECRET =
  process.env.JWT_SECRET || 'nammapete-phase10-qa-secret-minimum-64-characters-1234567890abcdef';
const PIN_SECRET =
  process.env.PIN_SECRET || 'nammapete-phase10-pin-secret-minimum-64-characters-1234567890abcdef';
process.env.MONGODB_URI = MONGODB_URI;
process.env.REQUIRE_DB_TRANSACTIONS = 'true';
process.env.JWT_SECRET = JWT_SECRET;
process.env.PIN_SECRET = PIN_SECRET;

const PORT = 3110;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const modeArg = process.argv.find((a) => a.startsWith('--mode='))?.split('=')[1] || 'all';

let passed = 0;
let failed = 0;

function pass(msg: string) {
  console.log(`  ✓ PASS: ${msg}`);
  passed++;
}
function fail(msg: string, detail?: string) {
  console.error(`  ✗ FAIL: ${msg}${detail ? ` -> ${detail}` : ''}`);
  failed++;
}

async function httpReq(
  urlPath: string,
  opts: { method?: string; cookie?: string; body?: any; headers?: Record<string, string> } = {}
) {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method: opts.method || 'GET',
    headers: {
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx]);
}

async function main() {
  console.log('================================================================');
  console.log(`NAMMAPETE PHASE 10 QA SUITE (mode=${modeArg})`);
  console.log('================================================================');

  await connectDB();
  await OrderModel.syncIndexes();

  const nextBin = require.resolve('next/dist/bin/next');
  const jwtSecret =
    process.env.JWT_SECRET || 'nammapete-phase10-qa-secret-minimum-64-characters-1234567890abcdef';
  const pinSecret =
    process.env.PIN_SECRET || 'nammapete-phase10-pin-secret-minimum-64-characters-1234567890abcdef';

  const serverProc: ChildProcess = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)],
    {
      env: {
        ...process.env,
        PORT: String(PORT),
        MONGODB_URI,
        REQUIRE_DB_TRANSACTIONS: 'true',
        JWT_SECRET: jwtSecret,
        PIN_SECRET: pinSecret,
        ALLOW_HTTP_LOCAL: 'true',
        ALLOW_LOCAL_UPLOADS: 'true',
      },
      stdio: 'pipe',
    }
  );

  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health/live`);
      if (r.ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }

  const tag = `p10_${Date.now().toString().slice(-6)}`;
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdTripIds: string[] = [];
  const createdSessionIds: string[] = [];
  const createdPackageIds: string[] = [];

  try {
    const pwHash = await hashPassword('Phase10Pass!');
    const [adminU, cust1, cust2, ownerU, part1, part2]: any[] = await UserModel.insertMany([
      { name: 'P10 Admin', email: `p10_adm_${tag}@test.local`, passwordHash: pwHash, role: 'ADMIN', roles: ['ADMIN'], activeRole: 'ADMIN', status: 'ACTIVE' },
      { name: 'P10 Cust 1', email: `p10_c1_${tag}@test.local`, passwordHash: pwHash, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' },
      { name: 'P10 Cust 2', email: `p10_c2_${tag}@test.local`, passwordHash: pwHash, role: 'CUSTOMER', roles: ['CUSTOMER'], activeRole: 'CUSTOMER', status: 'ACTIVE' },
      { name: 'P10 Owner', email: `p10_own_${tag}@test.local`, passwordHash: pwHash, role: 'SHOP', roles: ['CUSTOMER', 'SHOP'], activeRole: 'SHOP', status: 'ACTIVE' },
      { name: 'P10 Partner 1', email: `p10_p1_${tag}@test.local`, passwordHash: pwHash, role: 'TRAVELLER', roles: ['CUSTOMER', 'TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' },
      { name: 'P10 Partner 2', email: `p10_p2_${tag}@test.local`, passwordHash: pwHash, role: 'TRAVELLER', roles: ['CUSTOMER', 'TRAVELLER'], activeRole: 'TRAVELLER', status: 'ACTIVE' },
    ]);
    createdUserIds.push(adminU._id.toString(), cust1._id.toString(), cust2._id.toString(), ownerU._id.toString(), part1._id.toString(), part2._id.toString());

    const signCookie = async (u: any) => {
      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: u.email, password: 'Phase10Pass!' }),
      });
      const rawCookie = loginRes.headers.get('set-cookie') || '';
      return rawCookie.split(';')[0];
    };
    const [adminCookie, cust1Cookie, cust2Cookie] = await Promise.all([
      signCookie(adminU),
      signCookie(cust1),
      signCookie(cust2),
    ]);

    const shopLoc = createLocation({
      formattedAddress: `10 QA Market, Town ${tag}`,
      latitude: 14.281,
      longitude: 74.442,
      city: 'QA Town',
      district: 'QA District',
      state: 'Karnataka',
      country: 'India',
      postalCode: '581334',
    });
    const destLoc = createLocation({
      formattedAddress: `22 QA Dest, Village ${tag}`,
      latitude: 14.25,
      longitude: 74.46,
      city: 'QA Village',
      district: 'QA District',
      state: 'Karnataka',
      country: 'India',
      postalCode: '581348',
    });

    const shopDoc: any = await ShopModel.create({
      ownerId: ownerU._id.toString(),
      businessName: `P10 QA Shop ${tag}`,
      ownerName: ownerU.name,
      contactName: ownerU.name,
      phone: '+91 9000011111',
      email: ownerU.email,
      category: 'Groceries',
      address: shopLoc.formattedAddress,
      location: shopLoc,
      verificationStatus: 'VERIFIED',
      isVerified: true,
      isActive: true,
    });
    createdShopIds.push(shopDoc._id.toString());

    const prodLast1: any = await ProductModel.create({
      shopId: shopDoc._id.toString(),
      name: `P10 Last Item ${tag}`,
      categoryId: 'cat-1',
      categoryName: 'Groceries',
      price: 80,
      pricePaise: 8000,
      stock: 1,
      unit: '1 kg',
      weightKg: 1,
      isAvailable: true,
      isArchived: false,
    });
    const prodMulti: any = await ProductModel.create({
      shopId: shopDoc._id.toString(),
      name: `P10 Multi Item ${tag}`,
      categoryId: 'cat-1',
      categoryName: 'Groceries',
      price: 120,
      pricePaise: 12000,
      stock: 10,
      unit: '1 kg',
      weightKg: 1,
      isAvailable: true,
      isArchived: false,
    });
    createdProductIds.push(prodLast1._id.toString(), prodMulti._id.toString());

    await BusinessRulesModel.findOneAndUpdate(
      {},
      {
        $set: {
          ...DEFAULT_BUSINESS_RULES,
          customerOrderingEnabled: true,
          emergencyOrderingPause: false,
          enforceServiceableZones: false,
        },
      },
      { upsert: true }
    );

    // ------------------------------------------------------------------
    // 1. ACID MODE
    // ------------------------------------------------------------------
    if (modeArg === 'all' || modeArg === 'acid') {
      console.log('\n[ACID] Transaction Rollback & Immutability:');
      const stockBefore = (await ProductModel.findById(prodMulti._id).lean() as any).stock;
      let txThrew = false;
      try {
        await runWithTransaction(async (dbSession) => {
          const opt = dbSession ? { session: dbSession } : {};
          await ProductModel.findOneAndUpdate(
            { _id: prodMulti._id, stock: { $gte: 2 } },
            { $inc: { stock: -2 } },
            opt
          );
          throw new Error('Simulated mid-transaction failure after inventory decrement');
        });
      } catch {
        txThrew = true;
      }
      const stockAfter = (await ProductModel.findById(prodMulti._id).lean() as any).stock;
      if (txThrew && stockAfter === stockBefore) {
        pass('Transaction failure after inventory decrement rolls back cleanly');
      } else {
        fail('Transaction rollback failed', `before=${stockBefore} after=${stockAfter}`);
      }

      // Unbalanced ledger rejection
      let ledgerRejected = false;
      try {
        await financialLedgerService.recordBalancedTransaction({
          idempotencyKey: `UNBAL-${tag}`,
          transactionType: 'CHECKOUT_AUTH',
          amountPaise: 1000,
          lines: [
            { account: 'CUSTOMER_RECEIVABLE', entityType: 'CUSTOMER', entityId: 'c1', direction: 'DEBIT', amountPaise: 1000 },
            { account: 'UNEARNED_ORDER_CLEARING', entityType: 'ORDER', entityId: 'o1', direction: 'CREDIT', amountPaise: 900 },
          ],
          actorId: adminU._id.toString(),
          actorRole: 'ADMIN',
          reason: 'Unbalanced test',
        });
      } catch {
        ledgerRejected = true;
      }
      let auditBlocked = false;
      try {
        await PricingAuditLogModel.updateMany({}, { $set: { reason: 'tampered' } });
      } catch {
        auditBlocked = true;
      }
      if (ledgerRejected && auditBlocked) {
        pass('Unbalanced ledger transactions and PricingAuditLog mutations are rejected');
      } else {
        fail('Ledger/Audit immutability check failed');
      }
    }

    // ------------------------------------------------------------------
    // 2. CONCURRENCY MODE
    // ------------------------------------------------------------------
    if (modeArg === 'all' || modeArg === 'concurrency') {
      console.log('\n[CONCURRENCY] Last-Item Race, Duplicate Idempotency, Assignment Race & Admin Version Conflict:');
      const [r1, r2] = await Promise.all([
        httpReq('/api/checkout', {
          method: 'POST',
          cookie: cust1Cookie,
          body: {
            items: [{ productId: prodLast1._id.toString(), quantity: 1 }],
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            deliveryLocation: destLoc,
          },
        }),
        httpReq('/api/checkout', {
          method: 'POST',
          cookie: cust2Cookie,
          body: {
            items: [{ productId: prodLast1._id.toString(), quantity: 1 }],
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            deliveryLocation: destLoc,
          },
        }),
      ]);
      for (const r of [r1, r2]) {
        if (r.data?.checkoutSessionId) createdSessionIds.push(r.data.checkoutSessionId);
        if (Array.isArray(r.data?.orders)) {
          for (const o of r.data.orders) createdOrderIds.push(o._id);
        }
      }
      const lastItemAfter: any = await ProductModel.findById(prodLast1._id).lean();
      const statuses = [r1.status, r2.status].sort();
      if (statuses[0] === 200 && statuses[1] >= 400 && lastItemAfter?.stock === 0) {
        pass('Concurrent last-item checkout allows 1 winner (200), blocks loser, stock === 0');
      } else {
        fail('Concurrent last-item race failed', `statuses=${statuses.join(',')} stock=${lastItemAfter?.stock}`);
      }

      // Duplicate simultaneous checkout with same idempotencyKey
      const idemKey = `p10-idem-${tag}`;
      const [d1, d2] = await Promise.all([
        httpReq('/api/checkout', {
          method: 'POST',
          cookie: cust1Cookie,
          body: {
            idempotencyKey: idemKey,
            items: [{ productId: prodMulti._id.toString(), quantity: 2 }],
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            deliveryLocation: destLoc,
          },
        }),
        httpReq('/api/checkout', {
          method: 'POST',
          cookie: cust1Cookie,
          body: {
            idempotencyKey: idemKey,
            items: [{ productId: prodMulti._id.toString(), quantity: 2 }],
            deliveryType: 'STANDARD',
            paymentMethod: 'COD',
            deliveryLocation: destLoc,
          },
        }),
      ]);
      for (const d of [d1, d2]) {
        if (d.data?.checkoutSessionId) createdSessionIds.push(d.data.checkoutSessionId);
        if (Array.isArray(d.data?.orders)) {
          for (const o of d.data.orders) createdOrderIds.push(o._id);
        }
      }
      const multiAfter: any = await ProductModel.findById(prodMulti._id).lean();
      const uniqueSessions = new Set([d1.data?.checkoutSessionId, d2.data?.checkoutSessionId].filter(Boolean));
      if (d1.status === 200 && d2.status === 200 && uniqueSessions.size === 1 && multiAfter?.stock === 8) {
        pass('Simultaneous duplicate checkout with identical idempotencyKey creates 1 session & decrements stock once');
      } else {
        fail('Simultaneous idempotency race failed', `s=${d1.status}/${d2.status} uniq=${uniqueSessions.size} stock=${multiAfter?.stock}`);
      }

      // Concurrent partner assignment acceptance
      await PartnerLocalityModel.insertMany([
        {
          partnerId: part1._id.toString(),
          localityName: 'QA Village',
          city: 'QA Village',
          postalCode: '581348',
          centroid: { latitude: destLoc.latitude, longitude: destLoc.longitude, geoJSON: { type: 'Point', coordinates: [destLoc.longitude, destLoc.latitude] } },
          radiusKm: 5,
          verificationStatus: 'ADMIN_APPROVED',
        },
        {
          partnerId: part2._id.toString(),
          localityName: 'QA Village',
          city: 'QA Village',
          postalCode: '581348',
          centroid: { latitude: destLoc.latitude, longitude: destLoc.longitude, geoJSON: { type: 'Point', coordinates: [destLoc.longitude, destLoc.latitude] } },
          radiusKm: 5,
          verificationStatus: 'ADMIN_APPROVED',
        },
      ]);
      await PartnerProfileModel.insertMany([
        { partnerId: part1._id.toString(), verificationStatus: 'VERIFIED', submissionAttempts: 1, profilePhotoUrl: '/brand/nammapete-icon.png', fullName: part1.name, email: part1.email, phone: '9001', residentialAddress: 'QA', vehicleType: 'BICYCLE', requiresLicence: false, age18PlusDeclared: true, age18PlusConfirmed: true, identityChecked: true, identityCheckMethod: 'IN_PERSON', contactVerified: true, contactVerificationMethod: 'PHONE_CALL', submittedAt: new Date(), consentAcceptedAt: new Date() },
        { partnerId: part2._id.toString(), verificationStatus: 'VERIFIED', submissionAttempts: 1, profilePhotoUrl: '/brand/nammapete-icon.png', fullName: part2.name, email: part2.email, phone: '9002', residentialAddress: 'QA', vehicleType: 'BICYCLE', requiresLicence: false, age18PlusDeclared: true, age18PlusConfirmed: true, identityChecked: true, identityCheckMethod: 'IN_PERSON', contactVerified: true, contactVerificationMethod: 'PHONE_CALL', submittedAt: new Date(), consentAcceptedAt: new Date() },
      ]);

      const todayStr = new Date().toISOString().slice(0, 10);
      const [trip1, trip2]: any[] = await TravellerTripModel.insertMany([
        { travellerId: part1._id.toString(), travellerName: part1.name, origin: shopLoc, destination: destLoc, travelDate: todayStr, departureTime: '18:00', estimatedArrivalTime: '19:00', maxPackageCapacity: 5, maxWeightKg: 10, status: 'PLANNED' },
        { travellerId: part2._id.toString(), travellerName: part2.name, origin: shopLoc, destination: destLoc, travelDate: todayStr, departureTime: '18:00', estimatedArrivalTime: '19:00', maxPackageCapacity: 5, maxWeightKg: 10, status: 'PLANNED' },
      ]);
      createdTripIds.push(trip1._id.toString(), trip2._id.toString());

      const targetOrderId = d1.data?.orders?.[0]?._id;
      await OrderModel.updateOne(
        { _id: targetOrderId },
        { $set: { orderStatus: 'READY_FOR_PICKUP', deliveryDeadlineAt: new Date(Date.now() + 24 * 3600 * 1000) } }
      );

      const [acc1, acc2] = await Promise.allSettled([
        routeMatchingService.acceptSelectedOrdersForTrip(
          trip1._id.toString(),
          [targetOrderId],
          part1._id.toString(),
          part1.name
        ),
        routeMatchingService.acceptSelectedOrdersForTrip(
          trip2._id.toString(),
          [targetOrderId],
          part2._id.toString(),
          part2.name
        ),
      ]);
      const fulfilled = [acc1, acc2].filter((r) => r.status === 'fulfilled').length;
      const rejected = [acc1, acc2].filter((r) => r.status === 'rejected').length;
      if (fulfilled === 1 && rejected === 1) {
        pass('Concurrent partner acceptance allows 1 winner and rejects duplicate claim');
      } else {
        const r1Msg = acc1.status === 'rejected' ? acc1.reason?.message : 'ok';
        const r2Msg = acc2.status === 'rejected' ? acc2.reason?.message : 'ok';
        fail('Concurrent partner acceptance failed', `fulfilled=${fulfilled} rejected=${rejected} (${r1Msg} | ${r2Msg})`);
      }

      // Concurrent admin pricing rule conflict (409)
      const rulesRes = await httpReq('/api/admin/business-rules', { cookie: adminCookie });
      const curVer = rulesRes.data?.rules?.ruleVersion || 1;
      const [u1, u2] = await Promise.all([
        httpReq('/api/admin/business-rules', {
          method: 'PUT',
          cookie: adminCookie,
          body: { expectedRuleVersion: curVer, baseDeliveryFee: 35, reason: 'Concurrency check 1' },
        }),
        httpReq('/api/admin/business-rules', {
          method: 'PUT',
          cookie: adminCookie,
          body: { expectedRuleVersion: curVer - 1, baseDeliveryFee: 40, reason: 'Stale concurrency check' },
        }),
      ]);
      if (u1.status === 200 && u2.status === 409) {
        pass('Concurrent admin pricing update with stale expectedRuleVersion returns 409 Conflict');
      } else {
        fail('Admin optimistic concurrency failed', `u1=${u1.status} u2=${u2.status}`);
      }
    }

    // ------------------------------------------------------------------
    // 3. RELIABILITY & INDEX MODE
    // ------------------------------------------------------------------
    if (modeArg === 'all' || modeArg === 'reliability') {
      console.log('\n[RELIABILITY] Indexes & Error Boundary Presence:');
      const indexes = await OrderModel.collection.indexes();
      const idxNames = indexes.map((i: any) => Object.keys(i.key).join(','));
      const hasCustomerIdx = idxNames.some((k) => k === 'customerId,createdAt');
      const hasShopIdx = idxNames.some((k) => k === 'shopId,orderStatus,createdAt');
      const hasErrorBoundary = fs.existsSync(path.join(process.cwd(), 'app/error.tsx'));
      if (hasCustomerIdx && hasShopIdx && hasErrorBoundary) {
        pass('Compound Order indexes & global error boundary verified');
      } else {
        fail('Index/boundary check failed', `cust=${hasCustomerIdx} shop=${hasShopIdx}`);
      }
    }

    // ------------------------------------------------------------------
    // 4. PERFORMANCE & CONTROLLED CONCURRENCY BENCHMARK
    // ------------------------------------------------------------------
    if (modeArg === 'all' || modeArg === 'performance') {
      console.log('\n[PERFORMANCE] Synthetic Read-API Latency Benchmark (10 -> 25 -> 50 concurrent):');
      for (const concurrency of [10, 25, 50]) {
        const latencies: number[] = [];
        let errors = 0;
        const tStart = performance.now();
        await Promise.all(
          Array.from({ length: concurrency }, async (_, i) => {
            const url = i % 2 === 0 ? '/api/products?limit=20' : '/api/shops?limit=20';
            const t0 = performance.now();
            const r = await fetch(`${BASE_URL}${url}`);
            if (!r.ok) errors++;
            await r.arrayBuffer();
            latencies.push(performance.now() - t0);
          })
        );
        const totalMs = Math.round(performance.now() - tStart);
        latencies.sort((a, b) => a - b);
        const p50 = percentile(latencies, 50);
        const p95 = percentile(latencies, 95);
        const p99 = percentile(latencies, 99);
        console.log(
          `    concurrency=${concurrency}: total=${totalMs}ms p50=${p50}ms p95=${p95}ms p99=${p99}ms errors=${errors}`
        );
        if (errors === 0 && p95 < 2000) {
          pass(`Synthetic load concurrency=${concurrency} zero errors (p95=${p95}ms)`);
        } else {
          fail(`Synthetic load concurrency=${concurrency}`, `errors=${errors} p95=${p95}ms`);
        }
      }
    }
  } finally {
    serverProc.kill('SIGTERM');
    await Promise.all([
      createdOrderIds.length > 0 ? FinancialLedgerModel.collection.deleteMany({ orderId: { $in: createdOrderIds } }) : Promise.resolve(),
      createdOrderIds.length > 0 ? CustodyEventModel.collection.deleteMany({ orderId: { $in: createdOrderIds } }) : Promise.resolve(),
      createdOrderIds.length > 0 ? PackageModel.deleteMany({ orderId: { $in: createdOrderIds } }) : Promise.resolve(),
      createdPackageIds.length > 0 ? PackageModel.deleteMany({ packageId: { $in: createdPackageIds } }) : Promise.resolve(),
      createdOrderIds.length > 0 ? OrderModel.deleteMany({ _id: { $in: createdOrderIds } }) : Promise.resolve(),
      createdSessionIds.length > 0 ? CheckoutSessionModel.deleteMany({ _id: { $in: createdSessionIds } }) : Promise.resolve(),
      createdTripIds.length > 0 ? TravellerTripModel.deleteMany({ _id: { $in: createdTripIds } }) : Promise.resolve(),
      createdUserIds.length > 0 ? PartnerLocalityModel.deleteMany({ partnerId: { $in: createdUserIds } }) : Promise.resolve(),
      createdUserIds.length > 0 ? PartnerProfileModel.deleteMany({ partnerId: { $in: createdUserIds } }) : Promise.resolve(),
      createdProductIds.length > 0 ? ProductModel.deleteMany({ _id: { $in: createdProductIds } }) : Promise.resolve(),
      createdShopIds.length > 0 ? ShopModel.deleteMany({ _id: { $in: createdShopIds } }) : Promise.resolve(),
      createdUserIds.length > 0 ? UserModel.deleteMany({ _id: { $in: createdUserIds } }) : Promise.resolve(),
    ]);
    await mongoose.disconnect();
  }

  console.log('================================================================');
  console.log(`PHASE 10 QA SUITE: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
