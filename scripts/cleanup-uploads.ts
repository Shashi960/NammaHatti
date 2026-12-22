import 'dotenv/config';
import mongoose from 'mongoose';
import { cleanupOrphanedUploads } from '../lib/uploadCleanup';

async function main() {
  const apply = process.argv.includes('--apply');
  const minAgeArg = process.argv.find((a) => a.startsWith('--min-age-minutes='));
  const minAgeMinutes = minAgeArg ? Number(minAgeArg.split('=')[1]) : 60;

  const report = await cleanupOrphanedUploads({
    apply,
    minAgeMinutes: Number.isFinite(minAgeMinutes) ? minAgeMinutes : 60,
  });

  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((err) => {
    console.error('Upload cleanup failed:', err?.message || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => undefined);
  });
