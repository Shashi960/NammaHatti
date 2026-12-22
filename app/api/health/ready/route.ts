import { NextResponse } from 'next/server';
import { connectDB, isTransactionSupported } from '@/lib/mongodb';
import { getActiveStorageDriver, getValidatedS3Config, isLocalDiskUploadPermitted } from '@/lib/uploads';
import { getActiveRateLimitAdapter } from '@/lib/rateLimit';
import { getRedisConfig, validateProductionEnvironment } from '@/lib/config';
import { logEvent } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * Readiness probe checking database connectivity, replica-set transactions,
 * storage readiness, and shared rate-limit backend without exposing URLs or secrets.
 */
export async function GET() {
  const checkedAt = new Date().toISOString();
  let dbConnected = false;
  let transactionsSupported = false;
  let storageReady = false;
  let rateLimitReady = false;
  let envValid = true;

  const requireTx = process.env.REQUIRE_DB_TRANSACTIONS === 'true';

  try {
    validateProductionEnvironment();
  } catch {
    envValid = false;
  }

  try {
    const conn = await connectDB();
    dbConnected = conn.connection.readyState === 1;
    transactionsSupported = dbConnected ? await isTransactionSupported() : false;
  } catch (err: any) {
    dbConnected = false;
    logEvent({
      level: 'error',
      category: 'DB_CONNECTIVITY',
      event: 'READINESS_DB_CHECK_FAILED',
      message: 'Readiness probe failed database check',
      details: { error: err?.message },
    });
  }

  try {
    const driver = getActiveStorageDriver();
    if (driver === 's3') {
      getValidatedS3Config();
      storageReady = true;
    } else {
      storageReady = isLocalDiskUploadPermitted();
    }
  } catch {
    storageReady = false;
  }

  try {
    const redisCfg = getRedisConfig();
    if (redisCfg.driver === 'redis') {
      rateLimitReady = await getActiveRateLimitAdapter().ping();
    } else {
      rateLimitReady = true;
    }
  } catch {
    rateLimitReady = false;
  }

  const ready =
    envValid &&
    dbConnected &&
    (!requireTx || transactionsSupported) &&
    storageReady &&
    rateLimitReady;

  return NextResponse.json(
    {
      status: ready ? 'ready' : 'not_ready',
      checks: {
        environment: envValid,
        database: dbConnected,
        transactions: transactionsSupported,
        transactionsRequired: requireTx,
        storage: storageReady,
        rateLimit: rateLimitReady,
      },
      timestamp: checkedAt,
    },
    { status: ready ? 200 : 503 }
  );
}
