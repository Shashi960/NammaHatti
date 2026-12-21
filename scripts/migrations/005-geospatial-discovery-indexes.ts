/**
 * Migration 005: Geospatial & Product-First Discovery Indexes + GeoJSON Coordinate Audit (Phase 5)
 *
 * - Dry-run by default; pass `--apply` to synchronize GeoJSON points & create indexes.
 * - Ensures every shop with valid finite lat/lng has GeoJSON `[longitude, latitude]` populated.
 * - NEVER fabricates missing coordinates; instead logs & reports shops requiring manual location fix.
 * - Ensures 2dsphere index on shops (`location.geoJSON`) and compound discovery indexes on shops/products.
 * - Idempotent on repeated runs (`MODIFIED_INDEXES=0, REPAIRED_GEOJSON=0`).
 */
import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/localmesh';

function parseArgValue(prefix: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

const REQUIRED_SHOP_INDEXES: Array<{ key: Record<string, any>; name: string }> = [
  { key: { 'location.geoJSON': '2dsphere' }, name: 'location.geoJSON_2dsphere' },
  { key: { verificationStatus: 1, category: 1 }, name: 'verificationStatus_1_category_1' },
];

const REQUIRED_PRODUCT_INDEXES: Array<{ key: Record<string, any>; name: string }> = [
  {
    key: { shopId: 1, isArchived: 1, availability: 1, categoryId: 1, price: 1 },
    name: 'shopId_1_isArchived_1_availability_1_categoryId_1_price_1',
  },
  {
    key: { isArchived: 1, availability: 1, categoryId: 1, price: 1 },
    name: 'isArchived_1_availability_1_categoryId_1_price_1',
  },
  {
    key: { isArchived: 1, brand: 1, createdAt: -1 },
    name: 'isArchived_1_brand_1_createdAt_-1',
  },
];

function indexKeySignature(key: Record<string, any>): string {
  return Object.entries(key)
    .map(([k, v]) => `${k}:${v}`)
    .join('|');
}

async function ensureIndexes(
  col: any,
  specs: Array<{ key: Record<string, any>; name: string }>,
  apply: boolean
): Promise<number> {
  const existing = await col.listIndexes().toArray().catch(() => []);
  const existingSigs = new Set(existing.map((idx: any) => indexKeySignature(idx.key || {})));
  let needed = 0;

  for (const spec of specs) {
    if (!existingSigs.has(indexKeySignature(spec.key))) {
      if (apply) {
        await col.createIndex(spec.key, { name: spec.name });
      }
      needed++;
    }
  }
  return needed;
}

async function runMigration() {
  const apply = process.argv.includes('--apply');
  const uri = parseArgValue('--uri=') || MONGODB_URI;
  const shopsColName = parseArgValue('--shops-col=') || 'shops';
  const productsColName = parseArgValue('--products-col=') || 'products';

  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const shopsCol = db.collection(shopsColName);
  const productsCol = db.collection(productsColName);

  try {
    const shops = await shopsCol.find({}).toArray();
    const missingCoordReports: string[] = [];
    let repairedGeoJson = 0;

    for (const shop of shops) {
      const lat = shop.location?.latitude;
      const lng = shop.location?.longitude;
      if (!isValidLatLng(lat, lng)) {
        missingCoordReports.push(
          `[MISSING_COORDS] shopId=${shop._id} businessName="${shop.businessName || 'Unnamed'}" status=${shop.verificationStatus || 'UNKNOWN'}`
        );
        continue;
      }

      const coords = shop.location?.geoJSON?.coordinates;
      const hasExactPoint =
        shop.location?.geoJSON?.type === 'Point' &&
        Array.isArray(coords) &&
        coords.length === 2 &&
        coords[0] === lng &&
        coords[1] === lat;

      if (!hasExactPoint) {
        if (apply) {
          await shopsCol.updateOne(
            { _id: shop._id },
            {
              $set: {
                'location.geoJSON': {
                  type: 'Point',
                  coordinates: [lng, lat],
                },
              },
            }
          );
        }
        repairedGeoJson++;
      }
    }

    const shopIdxChanges = await ensureIndexes(shopsCol, REQUIRED_SHOP_INDEXES, apply);
    const prodIdxChanges = await ensureIndexes(productsCol, REQUIRED_PRODUCT_INDEXES, apply);
    const totalIndexChanges = shopIdxChanges + prodIdxChanges;

    console.log(
      `=== MIGRATION 005 (geospatial discovery indexes) MODE=${apply ? 'APPLY' : 'DRY_RUN'} ===`
    );
    for (const line of missingCoordReports) {
      console.log(line);
    }

    if (!apply) {
      console.log(
        `SHOPS_SCANNED=${shops.length} MISSING_COORDS_SHOPS=${missingCoordReports.length} PROPOSED_GEOJSON=${repairedGeoJson} PROPOSED_INDEXES=${totalIndexChanges} ACTUAL_WRITES=0`
      );
    } else {
      console.log(
        `SHOPS_SCANNED=${shops.length} MISSING_COORDS_SHOPS=${missingCoordReports.length} APPLIED_GEOJSON=${repairedGeoJson} MODIFIED_INDEXES=${totalIndexChanges}`
      );
    }
  } finally {
    await mongoose.disconnect();
  }
}

runMigration().catch((err) => {
  console.error('Migration 005 error:', err);
  process.exit(1);
});
