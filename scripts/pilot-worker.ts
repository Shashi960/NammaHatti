/**
 * Standalone NammaPete Pilot Background Worker
 * Usage: npx tsx scripts/pilot-worker.ts [--once]
 */
import mongoose from 'mongoose';
import { runPilotMaintenanceTick } from '../lib/pilotWorker';

const once = process.argv.includes('--once');
const intervalMs = Math.max(15000, Number(process.env.PILOT_WORKER_INTERVAL_MS || 60000));

async function tick() {
  try {
    const result = await runPilotMaintenanceTick();
    console.log('[PILOT_WORKER_TICK]', JSON.stringify(result));
  } catch (err: any) {
    console.error('[PILOT_WORKER_ERROR]', err?.message || err);
  }
}

async function main() {
  await tick();
  if (once) {
    await mongoose.disconnect();
    process.exit(0);
  }
  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  const shutdown = async () => {
    clearInterval(timer);
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Pilot worker fatal error:', err);
  process.exit(1);
});
