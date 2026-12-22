/**
 * WayBasket Phase 5 — Product-First Customer Marketplace & Geospatial Discovery Test Suite.
 *
 * Tests:
 *  - Multi-store product search across verified stores only (excludes DRAFT, PENDING_VERIFICATION,
 *    UNDER_REVIEW, ADDITIONAL_INFORMATION_REQUIRED, REJECTED, SUSPENDED, archived, and pendingChanges leaks)
 *  - True DB-level $geoNear filtering BEFORE pagination & accurate filtered total counts
 *  - Nearby mode vs All-products mode (distant stores included cleanly)
 *  - Missing coordinates (neutral no-distance browse) & invalid coordinate rejection (400)
 *  - Filters (category, price range, stock, brand, discount, store) & sorts (nearest, price_asc, price_desc, rating, relevance)
 *  - Pagination stability, capped limits, safe escaped regex search
 *  - Honest zero-review null ratings, honest delivery eligibility (no fabricated ETAs), and Migration 005
 *  - Checkout price/stock/suspension/concurrency integrity + role/stage preservation
 */
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { hashPassword } from '../lib/auth';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { createLocation } from '../types/location';

const PORT = 3092;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}${detail ? ` -> ${detail}` : ''}`);
    failed++;
  }
}

async function waitForServerReady() {
  for (let i = 0; i < 45; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Phase 5 test server did not start in time');
}

async function httpReq(
  pathname: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: any;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    Origin: BASE_URL,
    ...(opts.headers || {}),
  };
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${pathname}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    redirect: 'manual',
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, setCookie: res.headers.get('set-cookie') };
}

function extractCookie(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 5 PRODUCT-FIRST MARKETPLACE & GEOSPATIAL SUITE');
  console.log('================================================================');

  await mongoose.connect(MONGODB_URI);

  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    ALLOW_HTTP_LOCAL: 'true',
    ALLOW_MOCK_INTEGRATIONS: 'false',
    JWT_SECRET:
      process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
        ? process.env.JWT_SECRET
        : 'waybasket-phase5-marketplace-test-secret-minimum-64-characters-long',
    PIN_SECRET:
      process.env.PIN_SECRET && process.env.PIN_SECRET.length >= 32
        ? process.env.PIN_SECRET
        : 'waybasket-phase5-marketplace-pin-secret-minimum-64-chars-xyz987',
  };

  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(PORT)],
    { env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const tag = Date.now().toString();
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];

  try {
    await waitForServerReady();
    const pwdHash = await hashPassword('Password123!');

    const [custUser, ownerUser] = await Promise.all([
      UserModel.create({
        name: 'Phase5 Customer',
        email: `p5cust_${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9822211001',
        role: 'CUSTOMER',
        activeRole: 'CUSTOMER',
        roles: ['CUSTOMER'],
        status: 'ACTIVE',
      }),
      UserModel.create({
        name: 'Phase5 Merchant',
        email: `p5owner_${tag}@waybasket.test`,
        passwordHash: pwdHash,
        phone: '+91 9822211002',
        role: 'SHOP',
        activeRole: 'SHOP',
        roles: ['SHOP'],
        status: 'ACTIVE',
      }),
    ]);
    createdUserIds.push(custUser._id.toString(), ownerUser._id.toString());

    const custLogin = await httpReq('/api/auth/login', {
      method: 'POST',
      body: { email: custUser.email, password: 'Password123!' },
    });
    const custCookie = extractCookie(custLogin.setCookie);
    const ownerId = ownerUser._id.toString();

    // Fictional generic test coordinates (Reference point R = 14.1000, 75.5000):
    // Near1: ~1.1 km away (14.1100, 75.5000)
    // Near2: ~4.4 km away (14.1400, 75.5000)
    // FarShop: ~38 km away (14.4400, 75.5000) — outside 10 km nearby radius, visible in All Products!
    const refLat = 14.1;
    const refLng = 75.5;

    const makeShop = async (
      name: string,
      status: string,
      lat: number,
      lng: number,
      opts: { rating?: number | null; reviewCount?: number; pendingName?: string; minOrder?: number } = {}
    ) => {
      const s: any = await ShopModel.create({
        ownerId,
        businessName: name,
        contactName: 'Phase5 Merchant',
        phone: '+91 9822211002',
        email: `shop_${tag}_${Math.random()}@waybasket.test`,
        category: 'Grocery & Essentials',
        description: 'Phase 5 verification test merchant',
        address: `Road ${name}`,
        openingTime: '08:00',
        closingTime: '21:00',
        minOrderAmount: opts.minOrder || 0,
        verificationStatus: status,
        rating: opts.rating ?? null,
        reviewCount: opts.reviewCount ?? 0,
        pendingChanges: opts.pendingName
          ? {
              businessName: opts.pendingName,
              status: 'PENDING_REVIEW',
              submittedAt: new Date(),
            }
          : null,
        location: createLocation({
          formattedAddress: `${name} Area`,
          latitude: lat,
          longitude: lng,
          city: 'TestTown Alpha',
        }),
      });
      createdShopIds.push(s._id.toString());
      return s;
    };

    const [
      nearShop1,
      nearShop2,
      farShop,
      pendingShop,
      underReviewShop,
      infoReqShop,
      rejectedShop,
      suspendedShop,
      draftShop,
      minOrderShop,
    ] = await Promise.all([
      makeShop(`NearMart One ${tag}`, 'VERIFIED', 14.11, 75.5, {
        rating: 4.9,
        reviewCount: 5,
        pendingName: `HIDDEN_STAGED_NAME_${tag}`,
      }),
      makeShop(`NearMart Two ${tag}`, 'VERIFIED', 14.14, 75.5, { rating: null, reviewCount: 0 }),
      makeShop(`DistantHub Three ${tag}`, 'VERIFIED', 14.44, 75.5, { rating: 4.2, reviewCount: 2 }),
      makeShop(`PendingHidden ${tag}`, 'PENDING_VERIFICATION', 14.105, 75.5),
      makeShop(`UnderReviewHidden ${tag}`, 'UNDER_REVIEW', 14.105, 75.5),
      makeShop(`InfoReqHidden ${tag}`, 'ADDITIONAL_INFORMATION_REQUIRED', 14.105, 75.5),
      makeShop(`RejectedHidden ${tag}`, 'REJECTED', 14.105, 75.5),
      makeShop(`SuspendedHidden ${tag}`, 'SUSPENDED', 14.105, 75.5),
      makeShop(`DraftHidden ${tag}`, 'DRAFT', 14.105, 75.5),
      makeShop(`MinOrderShop ${tag}`, 'VERIFIED', 14.11, 75.5, { minOrder: 500 }),
    ]);

    const makeProd = async (shop: any, data: Record<string, any>) => {
      const p: any = await ProductModel.create({
        shopId: shop._id.toString(),
        name: data.name,
        brand: data.brand || '',
        description: data.description || `Fresh ${data.name}`,
        categoryId: data.categoryId || 'grocery',
        categoryName: data.categoryName || 'Grocery & Essentials',
        price: data.price,
        discountPrice: data.discountPrice,
        stock: data.stock ?? 10,
        unit: data.unit || '1 kg',
        sku: data.sku || `SKU-${tag}-${Math.floor(Math.random() * 10000)}`,
        images: data.images ?? ['/api/uploads/sample-p5.png'],
        weightKg: 1,
        availability:
          data.availability ||
          ((data.stock ?? 10) <= 0 ? 'OUT_OF_STOCK' : (data.stock ?? 10) <= 3 ? 'LOW_STOCK' : 'IN_STOCK'),
        isArchived: Boolean(data.isArchived),
      });
      createdProductIds.push(p._id.toString());
      return p;
    };

    const [
      pNear1Rice,
      pNear1Oil,
      pNear2Rice,
      pNear2Out,
      pNear2Arch,
      pFarRice,
      pPendingProd,
      pUnderReviewProd,
      pInfoReqProd,
      pRejectedProd,
      pSuspendedProd,
      pDraftProd,
      pMinOrderItem,
    ] = await Promise.all([
      makeProd(nearShop1, {
        name: `P5_${tag} Heritage Sona Rice`,
        brand: 'GreenHarvest',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 120,
        discountPrice: 95,
        stock: 8,
      }),
      makeProd(nearShop1, {
        name: `P5_${tag} Mustard Cooking Oil`,
        brand: 'PureDrop',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 200,
        stock: 6,
      }),
      makeProd(nearShop2, {
        name: `P5_${tag} Harvest Rice Bag`,
        brand: 'GreenHarvest',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 80,
        stock: 12,
      }),
      makeProd(nearShop2, {
        name: `P5_${tag} Sold Out Rice`,
        brand: 'GreenHarvest',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 60,
        stock: 0,
        availability: 'OUT_OF_STOCK',
      }),
      makeProd(nearShop2, {
        name: `P5_${tag} Archived Secret Rice`,
        brand: 'GreenHarvest',
        categoryId: 'grocery',
        categoryName: 'Grocery & Essentials',
        price: 50,
        stock: 5,
        isArchived: true,
      }),
      makeProd(farShop, {
        name: `P5_${tag} Distant Town Special Rice`,
        brand: 'HillFarm',
        categoryId: 'bakery',
        categoryName: 'Bakery & Snacks',
        price: 150,
        discountPrice: 130,
        stock: 4,
      }),
      makeProd(pendingShop, { name: `P5_${tag} Pending Rice`, price: 70, stock: 5 }),
      makeProd(underReviewShop, { name: `P5_${tag} UnderReview Rice`, price: 70, stock: 5 }),
      makeProd(infoReqShop, { name: `P5_${tag} InfoReq Rice`, price: 70, stock: 5 }),
      makeProd(rejectedShop, { name: `P5_${tag} Rejected Rice`, price: 70, stock: 5 }),
      makeProd(suspendedShop, { name: `P5_${tag} Suspended Rice`, price: 70, stock: 5 }),
      makeProd(draftShop, { name: `P5_${tag} Draft Rice`, price: 70, stock: 5 }),
      makeProd(minOrderShop, { name: `P5_${tag} Small Item`, price: 120, stock: 5 }),
    ]);

    console.log('\n[1] Visibility, Archived Exclusion & Direct URL Security:');
    const allSearch = await httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}&limit=50`);
    const idsInAll = new Set((allSearch.data?.products || []).map((x: any) => x._id));
    const namesInAll = (allSearch.data?.products || []).map((x: any) => x.shopName).join('|');
    const [
      directPending,
      directUnderRev,
      directInfoReq,
      directRej,
      directSusp,
      directDraft,
      directArch,
      shopFilterSusp,
    ] = await Promise.all([
      httpReq(`/api/products/${pPendingProd._id}`),
      httpReq(`/api/products/${pUnderReviewProd._id}`),
      httpReq(`/api/products/${pInfoReqProd._id}`),
      httpReq(`/api/products/${pRejectedProd._id}`),
      httpReq(`/api/products/${pSuspendedProd._id}`),
      httpReq(`/api/products/${pDraftProd._id}`),
      httpReq(`/api/products/${pNear2Arch._id}`),
      httpReq(`/api/products?shopId=${suspendedShop._id}`),
    ]);
    assert(
      allSearch.status === 200 &&
        idsInAll.has(pNear1Rice._id.toString()) &&
        idsInAll.has(pNear2Rice._id.toString()) &&
        idsInAll.has(pFarRice._id.toString()) &&
        !idsInAll.has(pPendingProd._id.toString()) &&
        !idsInAll.has(pUnderReviewProd._id.toString()) &&
        !idsInAll.has(pInfoReqProd._id.toString()) &&
        !idsInAll.has(pRejectedProd._id.toString()) &&
        !idsInAll.has(pSuspendedProd._id.toString()) &&
        !idsInAll.has(pDraftProd._id.toString()) &&
        !idsInAll.has(pNear2Arch._id.toString()) &&
        !namesInAll.includes(`HIDDEN_STAGED_NAME_${tag}`) &&
        directPending.status === 404 &&
        directUnderRev.status === 404 &&
        directInfoReq.status === 404 &&
        directRej.status === 404 &&
        directSusp.status === 404 &&
        directDraft.status === 404 &&
        directArch.status === 404 &&
        shopFilterSusp.data?.total === 0,
      'Verified multi-store search returns active items only, excludes non-verified/archived/staged names, and blocks direct URL bypass',
      `status=${allSearch.status} count=${idsInAll.size} dirs=${[directPending.status, directUnderRev.status, directInfoReq.status, directRej.status, directSusp.status, directDraft.status, directArch.status].join('/')}`
    );

    console.log('\n[2] Geospatial $geoNear Filtering BEFORE Pagination & Mode Separation:');
    // Nearby with radius=10km, limit=2, page=1 searching Rice: near1 (~1.1km) + near2 (~4.4km) + near2Out (~4.4km) = 3 items, farRice (~38km) excluded BEFORE pagination!
    const nearbyPage1 = await httpReq(
      `/api/products?mode=nearby&lat=${refLat}&lng=${refLng}&radius=10&search=${encodeURIComponent(`P5_${tag}`)}&sort=nearest&page=1&limit=2`
    );
    const nearbyPage2 = await httpReq(
      `/api/products?mode=nearby&lat=${refLat}&lng=${refLng}&radius=10&search=${encodeURIComponent(`P5_${tag}`)}&sort=nearest&page=2&limit=2`
    );
    const allModePage1 = await httpReq(
      `/api/products?mode=all&lat=${refLat}&lng=${refLng}&radius=10&search=${encodeURIComponent(`P5_${tag}`)}&sort=nearest&limit=20`
    );

    const p1Ids = (nearbyPage1.data?.products || []).map((p: any) => p._id);
    const p2Ids = (nearbyPage2.data?.products || []).map((p: any) => p._id);
    const overlap = p1Ids.some((id: string) => p2Ids.includes(id));

    assert(
      nearbyPage1.status === 200 &&
        nearbyPage1.data?.total === 5 && // near1Rice, near1Oil, near2Rice, near2Out, minOrderItem (farRice excluded!)
        p1Ids.length === 2 &&
        p2Ids.length === 2 &&
        !overlap &&
        !p1Ids.includes(pFarRice._id.toString()) &&
        !p2Ids.includes(pFarRice._id.toString()) &&
        nearbyPage1.data?.distanceIsEstimate === true &&
        nearbyPage1.data?.products?.[0]?.shopId === nearShop1._id.toString() &&
        allModePage1.data?.total === 6 &&
        (allModePage1.data?.products || []).some((p: any) => p._id === pFarRice._id.toString()),
      'Geospatial $geoNear filters before pagination, returns exact filtered totals, separates nearby vs all-products, and labels straight-line estimates',
      `np1Tot=${nearbyPage1.data?.total} p1=${p1Ids.length} p2=${p2Ids.length} est=${nearbyPage1.data?.distanceIsEstimate} allTot=${allModePage1.data?.total}`
    );

    console.log('\n[3] Coordinates Validation, Filters, Sorting, Unbounded Caps & ReDoS Defense:');
    const [badLat, partialCoords, noCoords, priceFilter, brandDiscountFilter, catStockFilter, sortPriceAsc, sortPriceDesc, sortRating, hugeLimit, evilRegex] =
      await Promise.all([
        httpReq(`/api/products?lat=999&lng=${refLng}`),
        httpReq(`/api/products?lat=${refLat}`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}&minPrice=90&maxPrice=140`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}&brand=GreenHarvest&discountOnly=true`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}&categoryId=grocery&inStockOnly=true`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}&inStockOnly=true&sort=price_asc`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}&inStockOnly=true&sort=price_desc`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent(`P5_${tag}`)}&inStockOnly=true&sort=rating`),
        httpReq(`/api/products?mode=all&limit=5000`),
        httpReq(`/api/products?mode=all&search=${encodeURIComponent('(a+)+$ .*?[]{}')}`),
      ]);

    const ascPrices = (sortPriceAsc.data?.products || []).map((p: any) =>
      p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price
    );
    const descPrices = (sortPriceDesc.data?.products || []).map((p: any) =>
      p.discountPrice && p.discountPrice < p.price ? p.discountPrice : p.price
    );
    const nullRatingShopProd = (sortRating.data?.products || []).find(
      (p: any) => p.shopId === nearShop2._id.toString()
    );
    const noCoordsHasDist = (noCoords.data?.products || []).some(
      (p: any) => p.distanceKm !== null && p.distanceKm !== undefined
    );

    assert(
      badLat.status === 400 &&
        partialCoords.status === 400 &&
        noCoords.status === 200 &&
        !noCoordsHasDist &&
        priceFilter.data?.total === 3 && // pNear1Rice (95), pMinOrderItem (120) & pFarRice (130)
        brandDiscountFilter.data?.total === 1 &&
        brandDiscountFilter.data?.products?.[0]?._id === pNear1Rice._id.toString() &&
        catStockFilter.data?.total === 4 && // near1Rice, near1Oil, near2Rice, minOrderItem (excludes near2Out & farRice in bakery)
        ascPrices[0] <= ascPrices[ascPrices.length - 1] &&
        descPrices[0] >= descPrices[descPrices.length - 1] &&
        sortRating.data?.products?.[0]?.shopId === nearShop1._id.toString() &&
        nullRatingShopProd?.shopRating === null &&
        (hugeLimit.data?.limit || 0) <= 50 &&
        evilRegex.status === 200,
      'Validates coordinates (400), preserves null distance/rating when unverified, filters price/brand/discount/category/stock, caps limit, and escapes regex safely',
      `badLat=${badLat.status} partial=${partialCoords.status} noDist=${!noCoordsHasDist} pf=${priceFilter.data?.total} bd=${brandDiscountFilter.data?.total} cs=${catStockFilter.data?.total} lim=${hugeLimit.data?.limit} reg=${evilRegex.status}`
    );

    console.log('\n[4] Product Detail Honesty, Similar Verified Items & Shop $geoNear:');
    const [detNoLoc, detOutOfStock, detNear, detFar, shopsNearby] = await Promise.all([
      httpReq(`/api/products/${pNear1Rice._id}`),
      httpReq(`/api/products/${pNear2Out._id}?lat=${refLat}&lng=${refLng}`),
      httpReq(`/api/products/${pNear1Rice._id}?lat=${refLat}&lng=${refLng}`),
      httpReq(`/api/products/${pFarRice._id}?lat=${refLat}&lng=${refLng}`),
      httpReq(`/api/shops?lat=${refLat}&lng=${refLng}&radius=10&search=${encodeURIComponent(tag)}`),
    ]);
    assert(
      detNoLoc.status === 200 &&
        detNoLoc.data?.deliveryEligibility?.code === 'LOCATION_REQUIRED' &&
        detNoLoc.data?.deliveryEligibility?.promisedEta == null &&
        detOutOfStock.data?.deliveryEligibility?.code === 'OUT_OF_STOCK' &&
        detNear.data?.deliveryEligibility?.code === 'REQUIRES_ROUTE_CONFIRMATION' &&
        detFar.data?.deliveryEligibility?.code === 'REQUIRES_ROUTE_CONFIRMATION' &&
        String(detFar.data?.deliveryEligibility?.label || '').includes('distant store') &&
        detFar.data?.deliveryEligibility?.promisedEta == null &&
        Array.isArray(detNear.data?.similarProducts) &&
        shopsNearby.status === 200 &&
        shopsNearby.data?.count === 3 &&
        !(shopsNearby.data?.shops || []).some((s: any) => s.verificationStatus !== 'VERIFIED'),
      'Product detail exposes honest delivery eligibility, zero fabricated ratings/ETAs, similar verified items, and $geoNear verified shops',
      `noLoc=${detNoLoc.data?.deliveryEligibility?.code} oos=${detOutOfStock.data?.deliveryEligibility?.code} near=${detNear.data?.deliveryEligibility?.code} far=${detFar.data?.deliveryEligibility?.code} shops=${shopsNearby.data?.count}`
    );

    console.log('\n[5] Multi-Store Checkout Integrity & Concurrent Stock Lock:');
    const [tamperPrice, buyOos, buySuspended, buyBelowMin, tamperFeeRes, raceResults] = await Promise.all([
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custCookie,
        body: {
          deliveryLocation: nearShop1.location,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: pNear1Rice._id.toString(), price: 1, quantity: 1 }],
        },
      }),
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custCookie,
        body: {
          deliveryLocation: nearShop1.location,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: pNear2Out._id.toString(), quantity: 1 }],
        },
      }),
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custCookie,
        body: {
          deliveryLocation: nearShop1.location,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: pSuspendedProd._id.toString(), quantity: 1 }],
        },
      }),
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custCookie,
        body: {
          deliveryLocation: nearShop1.location,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          items: [{ productId: pMinOrderItem._id.toString(), quantity: 1 }],
        },
      }),
      httpReq('/api/checkout', {
        method: 'POST',
        cookie: custCookie,
        body: {
          deliveryLocation: nearShop1.location,
          deliveryType: 'STANDARD',
          paymentMethod: 'COD',
          deliveryFee: 0,
          travellerEarnings: 99999,
          items: [{ productId: pNear1Oil._id.toString(), quantity: 1 }],
        },
      }),
      // pFarRice has stock=4; run 5 concurrent qty=2 requests -> max 2 succeed, 3 fail, stock=0!
      Promise.all(
        [1, 2, 3, 4, 5].map(() =>
          httpReq('/api/checkout', {
            method: 'POST',
            cookie: custCookie,
            body: {
              deliveryLocation: farShop.location,
              deliveryType: 'STANDARD',
              paymentMethod: 'COD',
              items: [{ productId: pFarRice._id.toString(), quantity: 2 }],
            },
          })
        )
      ),
    ]);
    const okRaces = raceResults.filter((r) => r.status === 200);
    for (const r of okRaces) {
      for (const o of r.data?.orders || []) createdOrderIds.push(o._id);
    }
    for (const o of tamperFeeRes.data?.orders || []) createdOrderIds.push(o._id);
    const farAfter: any = await ProductModel.findById(pFarRice._id).lean();
    assert(
      tamperPrice.status === 400 &&
        buyOos.status === 400 &&
        buySuspended.status === 400 &&
        buyBelowMin.status === 400 &&
        tamperFeeRes.status === 200 &&
        (tamperFeeRes.data?.orders?.[0]?.deliveryFee || 0) >= 35 &&
        (tamperFeeRes.data?.orders?.[0]?.travellerEarnings || 0) < 9999 &&
        okRaces.length === 2 &&
        farAfter?.stock === 0,
      'Checkout blocks price manipulation/OOS/suspended/minOrderAmount stores, overrides client fee tampering, and prevents overselling under concurrency',
      `tamper=${tamperPrice.status} oos=${buyOos.status} susp=${buySuspended.status} min=${buyBelowMin.status} fee=${tamperFeeRes.data?.orders?.[0]?.deliveryFee} okRaces=${okRaces.length} stock=${farAfter?.stock}`
    );

    console.log('\n[6] Migration 005 Dry-Run Safety, Null-Coord Reporting & Idempotency:');
    const mShopCol = `mig005_shops_${tag}`;
    const db = mongoose.connection.db!;
    const sCol = db.collection(mShopCol);
    await sCol.insertMany([
      {
        businessName: `Valid Geo Shop ${tag}`,
        verificationStatus: 'VERIFIED',
        location: {
          latitude: 14.1,
          longitude: 75.5,
          geoJSON: { type: 'Point', coordinates: [75.5, 14.1] },
        },
      },
      {
        businessName: `Missing Geo Shop ${tag}`,
        verificationStatus: 'VERIFIED',
        location: { formattedAddress: 'No coords saved' },
      },
    ]);

    const mArgs = ['tsx', 'scripts/migrations/005-geospatial-discovery-indexes.ts', `--shops-col=${mShopCol}`];
    const m5Dry = execFileSync('npx', mArgs, { env: process.env, encoding: 'utf8', shell: true });
    const m5Apply1 = execFileSync('npx', [...mArgs, '--apply'], { env: process.env, encoding: 'utf8', shell: true });
    const m5Apply2 = execFileSync('npx', [...mArgs, '--apply'], { env: process.env, encoding: 'utf8', shell: true });
    const missingDocAfter: any = await sCol.findOne({ businessName: `Missing Geo Shop ${tag}` });
    await sCol.drop().catch(() => {});

    assert(
      m5Dry.includes('MODE=DRY_RUN') &&
        m5Dry.includes('ACTUAL_WRITES=0') &&
        m5Dry.includes('MISSING_COORDS_SHOPS=1') &&
        !missingDocAfter?.location?.latitude &&
        m5Apply1.includes('MISSING_COORDS_SHOPS=1') &&
        m5Apply2.includes('MODIFIED_INDEXES=0'),
      'Migration 005 dry-run safe, reports missing shop coords without fabricating them, and is idempotent',
      `dry=${m5Dry.trim()}`
    );
  } finally {
    serverProc.kill();
    if (createdOrderIds.length > 0) await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    if (createdProductIds.length > 0) await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    if (createdShopIds.length > 0) await ShopModel.deleteMany({ _id: { $in: createdShopIds } });
    if (createdUserIds.length > 0) await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    await mongoose.disconnect();
  }

  console.log('\n================================================================');
  console.log(`PHASE 5 MARKETPLACE SUITE RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal Phase 5 marketplace test error:', err);
  process.exit(1);
});
