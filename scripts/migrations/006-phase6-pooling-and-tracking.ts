/**
 * WayBasket Migration 006 — Phase 6 Destination-Wise Pooling, Corridor Fields & Telemetry Indexes.
 *
 * Defaults to DRY_RUN (zero writes). Pass `--apply` to update indexes and backfill trip defaults.
 * Detects and reports conflicting active route pool order assignments for manual admin review
 * without modifying or deleting any historical records.
 */
import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/localmesh';

function parseArg(prefix: string, fallback: string): string {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

async function ensureIndexIfMissing(
  col: {
    indexes: () => Promise<any[]>;
    createIndex: (spec: Record<string, any>, options?: Record<string, any>) => Promise<any>;
  },
  spec: Record<string, any>,
  options: Record<string, any> & { name: string },
  apply: boolean
): Promise<boolean> {
  const existing = await col.indexes().catch(() => []);
  const specStr = JSON.stringify(spec);
  const found = existing.some(
    (idx: any) => idx.name === options.name || JSON.stringify(idx.key) === specStr
  );
  if (found) return false;
  if (apply) {
    await col.createIndex(spec, options);
  }
  return true;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const tripsColName = parseArg('--trips-col=', 'travellertrips');
  const poolsColName = parseArg('--pools-col=', 'routepools');
  const ordersColName = parseArg('--orders-col=', 'orders');
  const liveColName = parseArg('--live-col=', 'partnerlivelocations');

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db!;

  const tripsCol = db.collection(tripsColName);
  const poolsCol = db.collection(poolsColName);
  const ordersCol = db.collection(ordersColName);
  const liveCol = db.collection(liveColName);

  // 1. Scan active RoutePools for duplicate/conflicting orderId references (preserve history, report only)
  const activePools = await poolsCol
    .find({ status: { $in: ['ACCEPTED', 'IN_PROGRESS'] } })
    .project({ _id: 1, poolCode: 1, orderIds: 1, status: 1 })
    .toArray();

  const seenActiveOrders = new Map<string, string[]>();
  for (const pool of activePools) {
    const label = `${pool.poolCode || pool._id.toString()}(${pool._id.toString()})`;
    for (const oid of Array.isArray(pool.orderIds) ? pool.orderIds : []) {
      const list = seenActiveOrders.get(String(oid)) || [];
      list.push(label);
      seenActiveOrders.set(String(oid), list);
    }
  }
  const conflicts = Array.from(seenActiveOrders.entries()).filter(([, pools]) => pools.length > 1);
  if (conflicts.length > 0) {
    for (const [oid, poolRefs] of conflicts) {
      console.log(`CONFLICT_DETAIL orderId=${oid} pools=${poolRefs.join(',')}`);
    }
  }

  // 2. Identify legacy trips missing maxDetourKm or routeIsEstimate
  const tripFilter = {
    $or: [{ maxDetourKm: { $exists: false } }, { routeIsEstimate: { $exists: false } }],
  };
  const proposedTrips = await tripsCol.countDocuments(tripFilter);
  let modifiedTrips = 0;

  if (apply && proposedTrips > 0) {
    const res = await tripsCol.updateMany(tripFilter, [
      {
        $set: {
          maxDetourKm: { $ifNull: ['$maxDetourKm', 5] },
          routeIsEstimate: { $ifNull: ['$routeIsEstimate', true] },
          vehicleType: { $ifNull: ['$vehicleType', 'TWO_WHEELER'] },
        },
      },
    ]);
    modifiedTrips = res.modifiedCount;
  }

  // 3. Synchronize supporting Phase 6 indexes
  let proposedIndexes = 0;
  let modifiedIndexes = 0;

  const indexTargets: Array<{
    col: {
      indexes: () => Promise<any[]>;
      createIndex: (spec: Record<string, any>, options?: Record<string, any>) => Promise<any>;
    };
    spec: Record<string, any>;
    options: Record<string, any> & { name: string };
    skipOnConflict?: boolean;
  }> = [
    {
      col: ordersCol,
      spec: { orderStatus: 1, travellerId: 1, deliveryDeadlineAt: 1 },
      options: { name: 'idx_order_pool_eligibility' },
    },
    {
      col: liveCol,
      spec: { expiresAt: 1 },
      options: { expireAfterSeconds: 0, name: 'idx_live_loc_ttl' },
    },
    {
      col: liveCol,
      spec: { geoJSON: '2dsphere' },
      options: { name: 'idx_live_loc_geo' },
    },
    {
      col: poolsCol,
      spec: { orderIds: 1 },
      options: {
        unique: true,
        partialFilterExpression: { status: { $in: ['ACCEPTED', 'IN_PROGRESS'] } },
        name: 'uniq_active_pool_order',
      },
      skipOnConflict: true,
    },
  ];

  for (const t of indexTargets) {
    if (t.skipOnConflict && conflicts.length > 0) {
      console.log(`SKIP_UNIQUE_INDEX index=${t.options.name} reason=CONFLICTING_ACTIVE_ORDER_POOLS`);
      continue;
    }
    const missing = await ensureIndexIfMissing(t.col, t.spec, t.options, apply);
    if (missing) {
      proposedIndexes++;
      if (apply) modifiedIndexes++;
    }
  }

  console.log(
    `MODE=${apply ? 'APPLY' : 'DRY_RUN'} PROPOSED_TRIPS=${proposedTrips} MODIFIED_TRIPS=${modifiedTrips} PROPOSED_INDEXES=${proposedIndexes} MODIFIED_INDEXES=${modifiedIndexes} CONFLICTING_ACTIVE_ORDER_POOLS=${conflicts.length} ACTUAL_WRITES=${apply ? modifiedTrips + modifiedIndexes : 0}`
  );

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 006 error:', err);
  process.exit(1);
});
