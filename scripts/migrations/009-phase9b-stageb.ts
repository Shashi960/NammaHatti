/**
 * Migration 009: Phase 9 Stage B Index Sync (RecurringCommute, ProductRequest, Notification dedupeKey)
 * Defaults to DRY_RUN (0 writes). Pass `--apply` to synchronize indexes.
 * Never fabricates historical recurring schedules, product requests, or notifications.
 */
import mongoose from 'mongoose';
import { RecurringCommuteModel } from '../../models/RecurringCommute';
import { ProductRequestModel } from '../../models/ProductRequest';
import { TravellerTripModel } from '../../models/TravellerTrip';
import { NotificationModel } from '../../models/Notification';
import { UserModel } from '../../models/User';

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';

async function main() {
  const apply = process.argv.includes('--apply');
  await mongoose.connect(MONGODB_URI);

  let proposedUsersMissingLang = 0;
  let actualWrites = 0;

  proposedUsersMissingLang = await UserModel.countDocuments({
    preferredLanguage: { $exists: false },
  });

  if (apply) {
    if (proposedUsersMissingLang > 0) {
      const res = await UserModel.updateMany(
        { preferredLanguage: { $exists: false } },
        {
          $set: {
            preferredLanguage: 'en',
          },
        }
      );
      actualWrites += res.modifiedCount;
    }

    await Promise.all([
      RecurringCommuteModel.createIndexes(),
      ProductRequestModel.createIndexes(),
      TravellerTripModel.createIndexes(),
      NotificationModel.createIndexes(),
    ]);
  }

  console.log(
    `MIGRATION_009 MODE=${apply ? 'APPLY' : 'DRY_RUN'} PROPOSED_USERS=${proposedUsersMissingLang} ACTUAL_WRITES=${actualWrites}`
  );
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 009 failed:', err);
  process.exit(1);
});
