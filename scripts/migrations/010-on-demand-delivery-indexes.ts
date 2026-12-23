/**
 * Migration 010: On-Demand Delivery Reservation Indexes & Non-Destructive Backfill
 * - Dry-run by default; pass --apply to execute index sync & safe defaults.
 * - Preserves all historical TravellerTrip, RoutePool, Order, Package, and CustodyEvent records.
 */
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';

function loadEnv() {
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

loadEnv();

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart?replicaSet=rs0';
  await mongoose.connect(uri);

  const { PickupReservationModel } = await import('../../models/PickupReservation');
  const { BusinessRulesModel } = await import('../../models/BusinessRules');
  const { OrderModel } = await import('../../models/Order');

  const activeAssignedOrders = await OrderModel.countDocuments({
    orderStatus: 'TRAVELLER_ASSIGNED',
    reservationId: { $exists: false },
  });
  const rulesCount = await BusinessRulesModel.countDocuments({});

  console.log('================================================================');
  console.log(`MIGRATION 010 — ON-DEMAND DELIVERY (${apply ? 'APPLY' : 'DRY-RUN'})`);
  console.log('================================================================');
  console.log(`In-flight legacy TRAVELLER_ASSIGNED orders (preserved): ${activeAssignedOrders}`);
  console.log(`BusinessRules documents: ${rulesCount}`);

  if (apply) {
    await PickupReservationModel.syncIndexes();
    await BusinessRulesModel.updateMany(
      { pickupReservationDurationSeconds: { $exists: false } },
      {
        $set: {
          pickupReservationDurationSeconds: 1200,
          maxSimultaneousReservations: 1,
          pickupReminderThresholdsSeconds: [600, 300, 60],
          reservationCooldownMinutes: 15,
          reservationAbuseExpiryThreshold: 3,
          onDemandServiceAreaMode: 'CONFIGURED_SERVICE_AREA',
        },
      }
    );
    console.log('Applied PickupReservation indexes and BusinessRules on-demand defaults.');
  } else {
    console.log('Dry-run complete: 0 database writes performed.');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 010 failed:', err);
  process.exit(1);
});
