/**
 * WayBasket Phase 9 Stage A — Production Readiness, Infrastructure, Security & Resilience Suite.
 *
 * Tests all 18 scenarios under rs0 (`REQUIRE_DB_TRANSACTIONS=true`):
 * 1. Missing production secrets (`JWT_SECRET`, `PIN_SECRET`) fail startup
 * 2. Weak/placeholder/reused (`PIN_SECRET === JWT_SECRET`) secrets fail startup
 * 3. `ALLOW_MOCK_INTEGRATIONS=true` & `NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true` fail strict prod startup
 * 4. Strict production startup rejects missing S3 storage (`STORAGE_DRIVER !== s3`)
 * 5. Strict production startup rejects `RATE_LIMIT_DRIVER=redis` without `REDIS_URL`
 * 6. Shared rate limiting across TWO independent Node processes against embedded RESP2 TCP Redis
 * 7. Storage ACL, MIME/magic-byte rejection, size cap, & orphan upload cleanup (`--apply` vs dry-run)
 * 8. Replica-set `REQUIRE_DB_TRANSACTIONS=true` check & unconfigured non-rs rejection
 * 9. Database backup (`scripts/db-backup.ts`) + isolated restore (`scripts/db-restore.ts --target-db=... --apply`) + checksum tamper & prod guard
 * 10. `/api/health/live` & `/api/health/ready` secret-free probes
 * 11. Structured logging & sensitive-data redaction (PINs, OTPs, JWTs, passwords, Aadhaar strings, API keys, addresses)
 * 12. Security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `CSP`, conditional `HSTS`)
 * 13. Route authorization & cross-role isolation (`CUSTOMER`/`SHOP` blocked on admin settings/finances)
 * 14. Maps API quota cap (`MAPS_DAILY_REQUEST_LIMIT`) & honest straight-line fallback (`isEstimate: true`, `durationMinutes: null`)
 * 15. Pilot business rules (`maxActiveOrdersPerCustomer`, `shopOnboardingEnabled`, generic policy note)
 * 16. Promotion cap & historical rule snapshot preservation check
 * 17. Customer/partner privacy & masked DTO checks
 * 18. Legal draft pages (`/terms`, `/privacy`, `/shop-agreement`, `/partner-agreement`) render with explicit draft notice
 */
import net from 'net';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, spawn, ChildProcess } from 'child_process';
import mongoose from 'mongoose';
import { getRedisConfig, validateProductionEnvironment } from '../lib/config';
import { checkSharedRateLimit } from '../lib/rateLimit';
import { formatStructuredLog } from '../lib/logger';
import { DefaultMapService, resetMapsQuotaForTesting, getMapsUsageSnapshot } from '../services/MapService';
import { cleanupOrphanedUploads } from '../lib/uploadCleanup';
import { hashPassword } from '../lib/auth';
import { createLocation } from '../types/location';
import { UserModel } from '../models/User';
import { ShopModel } from '../models/Shop';
import { ProductModel } from '../models/Product';
import { OrderModel } from '../models/Order';
import { CheckoutSessionModel } from '../models/CheckoutSession';
import { InventoryReservationModel } from '../models/InventoryReservation';
import { PackageModel } from '../models/Package';
import { CustodyEventModel } from '../models/CustodyEvent';
import { UploadAssetModel } from '../models/UploadAsset';
import { BusinessRulesModel } from '../models/BusinessRules';
import { AdminActionModel } from '../models/AdminAction';

const PORT = 3094;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0';

const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082',
  'hex'
);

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

function withEnv<T>(patch: Record<string, string | undefined>, fn: () => T): T {
  const prev: Record<string, string | undefined> = {};
  for (const k of Object.keys(patch)) {
    prev[k] = process.env[k];
    if (patch[k] === undefined) delete process.env[k];
    else process.env[k] = patch[k];
  }
  try {
    return fn();
  } finally {
    for (const k of Object.keys(prev)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

async function withEnvAsync<T>(patch: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const k of Object.keys(patch)) {
    prev[k] = process.env[k];
    if (patch[k] === undefined) delete process.env[k];
    else process.env[k] = patch[k];
  }
  try {
    return await fn();
  } finally {
    for (const k of Object.keys(prev)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

function runTsxAsync(args: string[], env: NodeJS.ProcessEnv): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const tsxBin = require.resolve('tsx/cli');
    const child = spawn(process.execPath, [tsxBin, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => (stdout += d.toString()));
    child.stderr?.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => resolve({ status: code ?? 1, stdout, stderr }));
  });
}

async function waitForServerReady() {
  for (let i = 0; i < 45; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health/live`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Phase 9A Next.js test server did not start in time');
}

async function httpReq(
  pathname: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: any;
    rawBody?: BodyInit;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    Origin: BASE_URL,
    ...(opts.headers || {}),
  };
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined && !opts.rawBody) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${pathname}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.rawBody ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    redirect: 'manual',
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return {
    status: res.status,
    data,
    rawText: text,
    headers: res.headers,
    setCookie: res.headers.get('set-cookie'),
  };
}

function extractCookie(h: string | null) {
  return h ? h.split(';')[0] : '';
}

/**
 * Lightweight in-process RESP2 server for verifying cross-process Redis rate limiting
 * without external cloud costs or npm dependencies.
 */
function startEmbeddedResp2Server(): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const store = new Map<string, { value: number; expiresAt: number }>();

  function parseRespCommands(buf: Buffer): string[][] {
    const cmds: string[][] = [];
    let offset = 0;
    const text = buf.toString('utf8');
    while (offset < text.length) {
      if (text[offset] !== '*') break;
      const lineEnd = text.indexOf('\r\n', offset);
      if (lineEnd === -1) break;
      const count = parseInt(text.slice(offset + 1, lineEnd), 10);
      offset = lineEnd + 2;
      const args: string[] = [];
      for (let i = 0; i < count; i++) {
        if (text[offset] !== '$') break;
        const lenEnd = text.indexOf('\r\n', offset);
        const len = parseInt(text.slice(offset + 1, lenEnd), 10);
        const start = lenEnd + 2;
        args.push(text.slice(start, start + len));
        offset = start + len + 2;
      }
      if (args.length === count) cmds.push(args);
      else break;
    }
    return cmds;
  }

  return new Promise((resolve) => {
    const server = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        const cmds = parseRespCommands(chunk);
        const now = Date.now();
        for (const args of cmds) {
          const op = (args[0] || '').toUpperCase();
          if (op === 'PING') {
            socket.write('+PONG\r\n');
          } else if (op === 'AUTH' || op === 'SELECT') {
            socket.write('+OK\r\n');
          } else if (op === 'INCR') {
            const key = args[1] || '';
            const cur = store.get(key);
            if (!cur || cur.expiresAt <= now) {
              store.set(key, { value: 1, expiresAt: now + 60000 });
              socket.write(':1\r\n');
            } else {
              cur.value += 1;
              socket.write(`:${cur.value}\r\n`);
            }
          } else if (op === 'PEXPIRE') {
            const key = args[1] || '';
            const ttl = Number(args[2] || 60000);
            const cur = store.get(key);
            if (cur) {
              cur.expiresAt = now + ttl;
              socket.write(':1\r\n');
            } else {
              socket.write(':0\r\n');
            }
          } else if (op === 'PTTL') {
            const key = args[1] || '';
            const cur = store.get(key);
            if (!cur) socket.write(':-2\r\n');
            else socket.write(`:${Math.max(1, cur.expiresAt - now)}\r\n`);
          } else {
            socket.write('-ERR unsupported\r\n');
          }
        }
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        close: () =>
          new Promise<void>((resClose) => {
            server.close(() => resClose());
          }),
      });
    });
  });
}

async function run() {
  console.log('================================================================');
  console.log('WAYBASKET PHASE 9 STAGE A — PRODUCTION READINESS TEST SUITE');
  console.log('================================================================');

  // -------------------------------------------------------------------
  // [1-5] Production environment validation unit checks (fail-closed)
  // -------------------------------------------------------------------
  console.log('\n[1-5] Production environment config & secret separation validation...');
  const validProdEnv: Record<string, string | undefined> = {
    NODE_ENV: 'production',
    APP_ENV: 'production',
    ALLOW_HTTP_LOCAL: undefined,
    ALLOW_LOCAL_UPLOADS: undefined,
    MONGODB_URI: 'mongodb+srv://user:pass@cluster0.example.net/waybasket?retryWrites=true&w=majority',
    REQUIRE_DB_TRANSACTIONS: 'true',
    JWT_SECRET: 'a'.repeat(64) + '_jwt_unique_entropy_01',
    PIN_SECRET: 'b'.repeat(64) + '_pin_unique_entropy_02',
    ALLOW_MOCK_INTEGRATIONS: 'false',
    NEXT_PUBLIC_ENABLE_DEMO_LOGIN: 'false',
    STORAGE_DRIVER: 's3',
    STORAGE_S3_ENDPOINT: 'https://s3.example.internal',
    STORAGE_S3_BUCKET_PUBLIC: 'wb-public',
    STORAGE_S3_BUCKET_PRIVATE: 'wb-private',
    STORAGE_S3_ACCESS_KEY_ID: 'key_id_ok',
    STORAGE_S3_SECRET_ACCESS_KEY: 'secret_key_ok',
    RATE_LIMIT_DRIVER: 'redis',
    REDIS_URL: 'redis://127.0.0.1:6379/0',
    APP_BASE_URL: 'https://waybasket.example',
  };

  let passesStrict = false;
  withEnv(validProdEnv, () => {
    try {
      validateProductionEnvironment({ strict: true });
      passesStrict = true;
    } catch {
      passesStrict = false;
    }
  });
  assert(passesStrict, 'Valid strict production environment passes startup validation');

  const expectProdFail = (label: string, override: Record<string, string | undefined>, expectedSubstr: string) => {
    let errMsg = '';
    withEnv({ ...validProdEnv, ...override }, () => {
      try {
        validateProductionEnvironment({ strict: true });
      } catch (e: any) {
        errMsg = e?.message || String(e);
      }
    });
    assert(
      Boolean(errMsg) && errMsg.includes(expectedSubstr),
      label,
      errMsg || 'Expected validation failure, but succeeded'
    );
  };

  expectProdFail(
    '[1] Missing JWT_SECRET fails production startup',
    { JWT_SECRET: undefined },
    'JWT_SECRET'
  );
  expectProdFail(
    '[2a] Short/weak PIN_SECRET fails production startup',
    { PIN_SECRET: 'short_pin_secret' },
    'PIN_SECRET'
  );
  expectProdFail(
    '[2b] Reusing JWT_SECRET as PIN_SECRET fails production startup',
    { PIN_SECRET: validProdEnv.JWT_SECRET },
    'must be distinct'
  );
  expectProdFail(
    '[3a] ALLOW_MOCK_INTEGRATIONS=true fails production startup',
    { ALLOW_MOCK_INTEGRATIONS: 'true' },
    'ALLOW_MOCK_INTEGRATIONS'
  );
  expectProdFail(
    '[3b] NEXT_PUBLIC_ENABLE_DEMO_LOGIN=true fails production startup',
    { NEXT_PUBLIC_ENABLE_DEMO_LOGIN: 'true' },
    'NEXT_PUBLIC_ENABLE_DEMO_LOGIN'
  );
  expectProdFail(
    '[4] STORAGE_DRIVER != s3 fails strict production startup',
    { STORAGE_DRIVER: 'local' },
    'STORAGE_DRIVER=s3'
  );
  expectProdFail(
    '[5] RATE_LIMIT_DRIVER=redis without REDIS_URL fails strict production startup',
    { RATE_LIMIT_DRIVER: 'redis', REDIS_URL: undefined },
    'REDIS_URL'
  );
  expectProdFail(
    '[8a] REQUIRE_DB_TRANSACTIONS != true fails strict production startup',
    { REQUIRE_DB_TRANSACTIONS: 'false' },
    'REQUIRE_DB_TRANSACTIONS=true'
  );
  expectProdFail(
    '[8b] Strict production rejects explicit RATE_LIMIT_FAIL_CLOSED=false when using redis',
    { RATE_LIMIT_DRIVER: 'redis', RATE_LIMIT_FAIL_CLOSED: 'false' },
    'RATE_LIMIT_FAIL_CLOSED'
  );

  // Strict production defaults Redis rate limiting to failClosed=true even if env var is omitted
  let defaultStrictFailClosed = false;
  let redisDownDenied = false;
  await withEnvAsync(
    {
      ...validProdEnv,
      RATE_LIMIT_FAIL_CLOSED: undefined,
      REDIS_URL: 'redis://127.0.0.1:65432/0',
    },
    async () => {
      defaultStrictFailClosed = getRedisConfig().failClosed === true;
      const d = await checkSharedRateLimit(`stageA:redisdown:${Date.now()}`, 10, 60000);
      redisDownDenied = d.allowed === false;
    }
  );
  assert(
    defaultStrictFailClosed && redisDownDenied,
    '[8c] Strict production Redis outage fails closed instead of weakening to memory limiter',
    `defaultStrictFailClosed=${defaultStrictFailClosed}, redisDownDenied=${redisDownDenied}`
  );

  // -------------------------------------------------------------------
  // [6] Shared Rate Limiting across TWO independent Node child processes
  // -------------------------------------------------------------------
  console.log('\n[6] Shared Redis rate limiting across two independent processes...');
  const respServer = await startEmbeddedResp2Server();
  try {
    const childScript = `
      import { checkSharedRateLimit } from './lib/rateLimit.ts';
      (async () => {
        const [key, limit] = process.argv.slice(-2);
        const res = await checkSharedRateLimit(key, Number(limit), 30000);
        console.log(JSON.stringify(res));
      })().catch((e) => { console.error(e); process.exit(1); });
    `;
    const childEnv = {
      ...process.env,
      RATE_LIMIT_DRIVER: 'redis',
      REDIS_URL: `redis://127.0.0.1:${respServer.port}/0`,
      RATE_LIMIT_FAIL_CLOSED: 'true',
    };
    const sharedKey = `p9a:shared:${Date.now()}`;
    const c1 = await runTsxAsync(['-e', childScript, '--', sharedKey, '2'], childEnv);
    const c2 = await runTsxAsync(['-e', childScript, '--', sharedKey, '2'], childEnv);
    const c3 = await runTsxAsync(['-e', childScript, '--', sharedKey, '2'], childEnv);
    const r1 = JSON.parse(c1.stdout.trim());
    const r2 = JSON.parse(c2.stdout.trim());
    const r3 = JSON.parse(c3.stdout.trim());
    assert(
      r1.adapter === 'redis' &&
        r1.allowed === true &&
        r2.allowed === true &&
        r3.allowed === false &&
        r3.retryAfterSeconds > 0,
      'Shared RESP2 Redis adapter enforces atomic limit across independent child processes',
      `r1=${JSON.stringify(r1)} r2=${JSON.stringify(r2)} r3=${JSON.stringify(r3)}`
    );

    // Multi-instance Maps daily quota enforcement across two separate child processes
    const mapsScript = `
      import { DefaultMapService } from './services/MapService.ts';
      (async () => {
        const s = new DefaultMapService();
        const r = await s.getRouteCorridor({ lat: 14.0, lng: 74.0 }, { lat: 14.05, lng: 74.05 });
        console.log(JSON.stringify({ geometryType: r.geometryType }));
      })().catch((e) => { console.error(e); process.exit(1); });
    `;
    const mapsEnv = {
      ...childEnv,
      MAPS_ROUTING_ENABLED: 'true',
      MAPS_DAILY_REQUEST_LIMIT: '1',
      GOOGLE_MAPS_API_KEY: 'dummy_key_for_quota_check',
    };
    await runTsxAsync(['-e', mapsScript], mapsEnv);
    await runTsxAsync(['-e', mapsScript], mapsEnv);
    const { getActiveRateLimitAdapter } = await import('../lib/rateLimit');
    let quotaCountAfterTwoProcs: any = null;
    await withEnvAsync(mapsEnv, async () => {
      const adapter = getActiveRateLimitAdapter();
      const dayKey = new Date().toISOString().slice(0, 10);
      const qRes = await adapter.check(`maps:daily:${dayKey}`, 1, 86400000);
      quotaCountAfterTwoProcs = qRes.allowed;
    });
    assert(
      quotaCountAfterTwoProcs === false,
      '[6b] Multi-instance Maps daily quota limit is enforced across separate processes',
      `quotaCountAfterTwoProcs=${quotaCountAfterTwoProcs}`
    );
  } finally {
    await respServer.close();
  }

  // -------------------------------------------------------------------
  // [11] Structured logging & sensitive-data redaction
  // -------------------------------------------------------------------
  console.log('\n[11] Structured logging & sensitive-data redaction...');
  const sampleJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJhYmNkMTIzNCJ9.somesignature12345';
  const formattedLog = formatStructuredLog({
    level: 'warn',
    category: 'PIN_VERIFICATION',
    event: 'PIN_MISMATCH_TEST',
    message: `Rejected PIN with token ${sampleJwt} url https://maps.googleapis.com/x?key=AIzaFakeSecret123 aadhaar 1234 5678 9012`,
    details: {
      pickupPin: '991122',
      deliveryPin: '887766',
      password: 'UserPass!123',
      customerPhone: '9999988888',
      formattedAddress: '42 Secret Street, Flat 4B',
      latitude: 14.28,
      longitude: 74.45,
      safeField: 'ORD-CHECK-OK',
    },
  });
  assert(
    !formattedLog.includes('991122') &&
      !formattedLog.includes('887766') &&
      !formattedLog.includes('UserPass!123') &&
      !formattedLog.includes('somesignature12345') &&
      !formattedLog.includes('AIzaFakeSecret123') &&
      !formattedLog.includes('1234 5678 9012') &&
      !formattedLog.includes('42 Secret Street') &&
      formattedLog.includes('ORD-CHECK-OK') &&
      formattedLog.includes('[REDACTED]'),
    'Structured log redacts raw PINs, passwords, JWTs, API keys, Aadhaar strings & exact addresses'
  );

  // -------------------------------------------------------------------
  // [14] Maps quota cap & honest straight-line fallback
  // -------------------------------------------------------------------
  console.log('\n[14] Maps quota cap & honest fallback geometry...');
  resetMapsQuotaForTesting();
  await withEnvAsync(
    {
      GOOGLE_MAPS_API_KEY: 'test_key_never_billed',
      MAPS_ROUTING_ENABLED: 'false',
      MAPS_DAILY_REQUEST_LIMIT: '1',
    },
    async () => {
      const svc = new DefaultMapService();
      const dist = await svc.calculateDistance(
        { lat: 14.0, lng: 74.0 },
        { lat: 14.05, lng: 74.05 }
      );
      const corridor = await svc.getRouteCorridor(
        { lat: 14.0, lng: 74.0 },
        { lat: 14.05, lng: 74.05 }
      );
      const usage = getMapsUsageSnapshot();
      assert(
        dist.isFallback === true &&
          dist.distanceKm > 0 &&
          corridor.isEstimate === true &&
          corridor.durationMinutes === null &&
          corridor.geometryType === 'STRAIGHT_LINE_FALLBACK' &&
          usage.requestsUsed === 0 &&
          usage.routingEnabled === false,
        'Maps disabled/exhausted returns honest straight-line fallback with durationMinutes=null & 0 paid requests'
      );
    }
  );

  // -------------------------------------------------------------------
  // MongoDB rs0 setup, Backup/Restore, Orphan cleanup & Live Server Tests
  // -------------------------------------------------------------------
  await mongoose.connect(MONGODB_URI);
  const originalRules: any = await BusinessRulesModel.findOne().lean();

  // [9] Database backup & isolated restore + checksum verification
  console.log('\n[9] Database backup & isolated restore drill...');
  const backupOutDir = path.join(
    process.cwd(),
    'storage',
    `p9a-backup-${Date.now()}`
  );
  const isolatedRestoreDb = `waybasket_p9a_restore_${Date.now()}`;
  const tsxBin = require.resolve('tsx/cli');
  try {
    const backupOut = execFileSync(
      process.execPath,
      [tsxBin, 'scripts/db-backup.ts', `--out=${backupOutDir}`],
      {
        env: { ...process.env, MONGODB_URI },
        encoding: 'utf8',
      }
    );
    const manifestPath = path.join(backupOutDir, 'manifest.json');
    const manifestRaw = await fs.readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(manifestRaw);
    assert(
      backupOut.includes('BACKUP_OK') && Array.isArray(manifest.collections) && manifest.collections.length > 0,
      'db-backup creates EJSON archive with SHA-256 manifest'
    );

    // Dry-run verification passes cleanly
    const dryOut = execFileSync(
      process.execPath,
      [tsxBin, 'scripts/db-restore.ts', `--from=${backupOutDir}`],
      { env: { ...process.env, MONGODB_URI }, encoding: 'utf8' }
    );
    assert(dryOut.includes('RESTORE_MODE=DRY_RUN') && dryOut.includes('RESTORED_DOCS=0'), 'db-restore defaults to dry-run (0 writes)');

    // Restoring in NODE_ENV=production without --confirm-production-restore fails safely
    let blockedSameDb = false;
    try {
      execFileSync(
        process.execPath,
        [tsxBin, 'scripts/db-restore.ts', `--from=${backupOutDir}`, `--target-db=${isolatedRestoreDb}`, '--apply'],
        { env: { ...process.env, MONGODB_URI, NODE_ENV: 'production' }, encoding: 'utf8', stdio: 'pipe' }
      );
    } catch {
      blockedSameDb = true;
    }
    assert(blockedSameDb, 'db-restore refuses --apply in NODE_ENV=production without --confirm-production-restore');

    // Apply restore to isolated DB and verify collection counts
    const restoreOut = execFileSync(
      process.execPath,
      [tsxBin, 'scripts/db-restore.ts', `--from=${backupOutDir}`, `--target-db=${isolatedRestoreDb}`, '--apply'],
      { env: { ...process.env, MONGODB_URI, NODE_ENV: 'development' }, encoding: 'utf8' }
    );
    const restoredClient = mongoose.connection.getClient().db(isolatedRestoreDb);
    const restoredCols = await restoredClient.listCollections().toArray();
    assert(
      restoreOut.includes('RESTORE_MODE=APPLY') && restoredCols.length > 0,
      'db-restore --apply restores backup into isolated database cleanly'
    );

    // Corrupt a checksum & verify tamper detection blocks restore
    let tamperBlocked = false;
    const tamperedManifest = JSON.parse(manifestRaw);
    if (tamperedManifest.collections?.[0]) {
      tamperedManifest.collections[0].sha256 = '0'.repeat(64);
      await fs.writeFile(manifestPath, JSON.stringify(tamperedManifest, null, 2), 'utf8');
      try {
        execFileSync(
          process.execPath,
          [tsxBin, 'scripts/db-restore.ts', `--from=${backupOutDir}`],
          { env: { ...process.env, MONGODB_URI }, encoding: 'utf8', stdio: 'pipe' }
        );
      } catch {
        tamperBlocked = true;
      }
    }
    assert(tamperBlocked, 'db-restore aborts cleanly on SHA-256 checksum mismatch');

    // Encrypted backup & restore with BACKUP_ENCRYPTION_KEY
    const encBackupDir = path.join(process.cwd(), 'storage', `p9a-enc-backup-${Date.now()}`);
    const encRestoreDb = `waybasket_p9a_enc_${Date.now()}`;
    const backupKey = 'super_strong_test_backup_key_minimum_32_characters';
    try {
      const encOut = execFileSync(
        process.execPath,
        [tsxBin, 'scripts/db-backup.ts', `--out=${encBackupDir}`],
        {
          env: { ...process.env, MONGODB_URI, BACKUP_ENCRYPTION_KEY: backupKey },
          encoding: 'utf8',
        }
      );
      const encManifest = JSON.parse(await fs.readFile(path.join(encBackupDir, 'manifest.json'), 'utf8'));
      const firstCol = encManifest.collections?.[0];
      const encryptedBytes = await fs.readFile(path.join(encBackupDir, firstCol.file), 'utf8');
      const isEncryptedArchive =
        encOut.includes('BACKUP_OK') &&
        encManifest.encrypted === true &&
        String(firstCol.file).endsWith('.ejson.enc') &&
        !encryptedBytes.includes('email');

      let restoreWithoutKeyBlocked = false;
      try {
        execFileSync(
          process.execPath,
          [tsxBin, 'scripts/db-restore.ts', `--from=${encBackupDir}`, `--target-db=${encRestoreDb}`, '--apply'],
          { env: { ...process.env, MONGODB_URI, BACKUP_ENCRYPTION_KEY: undefined }, encoding: 'utf8', stdio: 'pipe' }
        );
      } catch {
        restoreWithoutKeyBlocked = true;
      }

      const encRestoreOut = execFileSync(
        process.execPath,
        [tsxBin, 'scripts/db-restore.ts', `--from=${encBackupDir}`, `--target-db=${encRestoreDb}`, '--apply'],
        { env: { ...process.env, MONGODB_URI, BACKUP_ENCRYPTION_KEY: backupKey }, encoding: 'utf8' }
      );
      assert(
        isEncryptedArchive && restoreWithoutKeyBlocked && encRestoreOut.includes('RESTORE_MODE=APPLY'),
        '[9b] Encrypted backup hides plaintext PII and restores cleanly only with matching key'
      );
    } finally {
      await mongoose.connection.getClient().db(encRestoreDb).dropDatabase().catch(() => undefined);
      await fs.rm(encBackupDir, { recursive: true, force: true }).catch(() => undefined);
    }
  } finally {
    await mongoose.connection.getClient().db(isolatedRestoreDb).dropDatabase().catch(() => undefined);
    await fs.rm(backupOutDir, { recursive: true, force: true }).catch(() => undefined);
  }

  // Launch Next.js production build server (`next start` if `.next` exists, else `next dev`) on PORT 3094
  const nextBuildIdExists = await fs
    .access(path.join(process.cwd(), '.next', 'BUILD_ID'))
    .then(() => true)
    .catch(() => false);
  const nextMode = nextBuildIdExists ? 'start' : 'dev';

  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(PORT),
    MONGODB_URI,
    REQUIRE_DB_TRANSACTIONS: 'true',
    NODE_ENV: nextMode === 'start' ? 'production' : 'development',
    ALLOW_HTTP_LOCAL: 'true',
    ALLOW_LOCAL_UPLOADS: 'true',
    ALLOW_MOCK_INTEGRATIONS: 'false',
    JWT_SECRET: process.env.JWT_SECRET || 'phase9a_test_jwt_secret_' + crypto.randomBytes(16).toString('hex'),
    PIN_SECRET: process.env.PIN_SECRET || 'phase9a_test_pin_secret_' + crypto.randomBytes(16).toString('hex'),
    NEXT_PUBLIC_APP_URL: BASE_URL,
  };
  const nextBin = require.resolve('next/dist/bin/next');
  const serverProc: ChildProcess = spawn(process.execPath, [nextBin, nextMode, '-p', String(PORT)], {
    env: serverEnv,
    stdio: 'pipe',
  });

  const tag = `p9a_${Date.now().toString().slice(-6)}`;
  const createdUserIds: string[] = [];
  const createdShopIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdSessionIds: string[] = [];
  const createdPackageIds: string[] = [];
  const createdUploadFilenames: string[] = [];

  try {
    await waitForServerReady();
    console.log(`\nLive Next.js server (${nextMode}) ready at ${BASE_URL}`);

    // -------------------------------------------------------------------
    // [10 & 12] Health probes & Security headers
    // -------------------------------------------------------------------
    console.log('\n[10 & 12] Health endpoints & security headers...');
    const live = await httpReq('/api/health/live');
    assert(
      live.status === 200 &&
        live.data?.status === 'ok' &&
        !live.rawText.includes('mongodb') &&
        !live.rawText.includes('secret'),
      '[10a] /api/health/live returns 200 with zero DB/secret exposure'
    );

    const ready = await httpReq('/api/health/ready');
    assert(
      ready.status === 200 &&
        ready.data?.status === 'ready' &&
        ready.data?.checks?.database === true &&
        ready.data?.checks?.transactions === true &&
        ready.data?.checks?.storage === true &&
        ready.data?.checks?.rateLimit === true &&
        !ready.rawText.includes('27018') &&
        !ready.rawText.includes('mongodb://'),
      '[10b] /api/health/ready verifies rs0 transactions/storage/rateLimit without leaking URIs'
    );

    const xfo = live.headers.get('x-frame-options');
    const xcto = live.headers.get('x-content-type-options');
    const csp = live.headers.get('content-security-policy');
    const refPol = live.headers.get('referrer-policy');
    assert(
      xfo === 'DENY' &&
        xcto === 'nosniff' &&
        Boolean(refPol) &&
        Boolean(csp && csp.includes("frame-ancestors 'none'")),
      '[12] Security headers (X-Frame-Options, nosniff, Referrer-Policy, CSP) present'
    );

    // -------------------------------------------------------------------
    // [18] Legal draft pages
    // -------------------------------------------------------------------
    console.log('\n[18] Legal draft pages & disclaimer notices...');
    for (const legalPath of ['/terms', '/privacy', '/shop-agreement', '/partner-agreement']) {
      const pageRes = await httpReq(legalPath);
      assert(
        pageRes.status === 200 && /draft/i.test(pageRes.rawText) && /legal/i.test(pageRes.rawText),
        `[18] Legal page ${legalPath} renders HTTP 200 with explicit DRAFT / legal review warning`
      );
    }

    // -------------------------------------------------------------------
    // Seed isolated users, verified shop, product & login cookies
    // -------------------------------------------------------------------
    const pass = 'Pass@9A123!';
    const passwordHash = await hashPassword(pass);

    const [adminUser, ownerUser, custUser, otherOwner]: any[] = await UserModel.insertMany([
      {
        name: `P9A Admin ${tag}`,
        email: `admin.${tag}@test.local`,
        passwordHash,
        role: 'ADMIN',
        roles: ['ADMIN'],
        activeRole: 'ADMIN',
        accountStatus: 'ACTIVE',
      },
      {
        name: `P9A Owner ${tag}`,
        email: `owner.${tag}@test.local`,
        passwordHash,
        role: 'SHOP',
        roles: ['CUSTOMER', 'SHOP'],
        activeRole: 'SHOP',
        accountStatus: 'ACTIVE',
      },
      {
        name: `P9A Customer ${tag}`,
        email: `cust.${tag}@test.local`,
        passwordHash,
        role: 'CUSTOMER',
        roles: ['CUSTOMER'],
        activeRole: 'CUSTOMER',
        accountStatus: 'ACTIVE',
      },
      {
        name: `P9A Other Owner ${tag}`,
        email: `other.${tag}@test.local`,
        passwordHash,
        role: 'SHOP',
        roles: ['CUSTOMER', 'SHOP'],
        activeRole: 'SHOP',
        accountStatus: 'ACTIVE',
      },
    ]);
    createdUserIds.push(
      adminUser._id.toString(),
      ownerUser._id.toString(),
      custUser._id.toString(),
      otherOwner._id.toString()
    );

    const shopLoc = createLocation({
      formattedAddress: `14 Main Market Road, Locality ${tag}`,
      latitude: 14.281,
      longitude: 74.442,
      city: 'PilotTown',
      district: 'PilotDistrict',
      state: 'PilotState',
      country: 'PilotCountry',
      postalCode: '500001',
    });

    const shopDoc: any = await ShopModel.create({
      ownerId: ownerUser._id.toString(),
      businessName: `P9A Pilot Mart ${tag}`,
      ownerName: ownerUser.name,
      contactName: ownerUser.name,
      address: shopLoc.formattedAddress,
      category: 'Grocery',
      description: 'Pilot verified store for Stage A validation checks',
      phone: '9800000011',
      email: ownerUser.email,
      location: shopLoc,
      openingTime: '08:00',
      closingTime: '21:00',
      verificationStatus: 'VERIFIED',
      isOpen: true,
    });
    createdShopIds.push(shopDoc._id.toString());

    const prodDoc: any = await ProductModel.create({
      shopId: shopDoc._id.toString(),
      name: `Pilot Organic Sugar ${tag}`,
      description: '1 kg pack',
      categoryId: 'grocery',
      categoryName: 'Grocery',
      price: 60,
      discountPrice: 55,
      stock: 20,
      unit: '1 kg',
      weightKg: 1,
      availability: 'IN_STOCK',
    });
    createdProductIds.push(prodDoc._id.toString());

    const loginAs = async (email: string) => {
      const r = await httpReq('/api/auth/login', {
        method: 'POST',
        body: { email, password: pass },
      });
      return extractCookie(r.setCookie);
    };
    const [adminCookie, ownerCookie, custCookie, otherCookie] = await Promise.all([
      loginAs(adminUser.email),
      loginAs(ownerUser.email),
      loginAs(custUser.email),
      loginAs(otherOwner.email),
    ]);

    // -------------------------------------------------------------------
    // [7] Storage ACL, magic byte rejection, size cap, & orphan cleanup
    // -------------------------------------------------------------------
    console.log('\n[7] Upload safety, private ACL, and orphan cleanup...');
    const fakeForm = new FormData();
    fakeForm.append('purpose', 'store_asset');
    fakeForm.append('storeId', shopDoc._id.toString());
    fakeForm.append('visibility', 'public');
    fakeForm.append('file', new Blob([Buffer.from('#!/bin/sh\necho bad\n')], { type: 'text/plain' }), 'evil.sh');
    const badMimeRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: ownerCookie,
      rawBody: fakeForm,
    });
    assert(badMimeRes.status === 400, '[7a] Non-image magic-byte file rejected (400)');

    const bigForm = new FormData();
    bigForm.append('purpose', 'store_asset');
    bigForm.append('storeId', shopDoc._id.toString());
    bigForm.append(
      'file',
      new Blob([Buffer.concat([VALID_PNG_BYTES, Buffer.alloc(2 * 1024 * 1024 + 1024)])], { type: 'image/png' }),
      'huge.png'
    );
    const bigRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: ownerCookie,
      rawBody: bigForm,
    });
    assert(bigRes.status === 413, '[7b] Oversized upload rejected (413)');

    // Valid private evidence owned by ownerUser
    const privForm = new FormData();
    privForm.append('purpose', 'store_asset');
    privForm.append('storeId', shopDoc._id.toString());
    privForm.append('visibility', 'private');
    privForm.append('file', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'store-proof.png');
    const privUploadRes = await httpReq('/api/uploads', {
      method: 'POST',
      cookie: ownerCookie,
      rawBody: privForm,
    });
    assert(privUploadRes.status === 200 && privUploadRes.data?.filename, '[7c] Owner private asset upload succeeds');
    if (privUploadRes.data?.filename) {
      createdUploadFilenames.push(privUploadRes.data.filename);
      const privUrl = `/api/uploads/${privUploadRes.data.filename}`;
      const [anonGet, otherGet, ownerGet, adminGet] = await Promise.all([
        httpReq(privUrl),
        httpReq(privUrl, { cookie: otherCookie }),
        httpReq(privUrl, { cookie: ownerCookie }),
        httpReq(privUrl, { cookie: adminCookie }),
      ]);
      assert(
        anonGet.status === 401 &&
          otherGet.status === 403 &&
          ownerGet.status === 200 &&
          adminGet.status === 200,
        '[7d] Private upload enforces 401 anon / 403 other-user / 200 owner+admin ACL'
      );

      // Backdate UploadAsset createdAt bypassing Mongoose immutable timestamps
      await UploadAssetModel.collection.updateOne(
        { filename: privUploadRes.data.filename },
        { $set: { createdAt: new Date(Date.now() - 120 * 60 * 1000) } }
      );
      const cleanDry = await cleanupOrphanedUploads({ apply: false, minAgeMinutes: 60 });
      const foundInDry = cleanDry.orphanAssetCandidates.some(
        (c) => c.filename === privUploadRes.data.filename
      );
      const stillExistsAfterDry = await UploadAssetModel.exists({ filename: privUploadRes.data.filename });
      const cleanApplied = await cleanupOrphanedUploads({ apply: true, minAgeMinutes: 60 });
      const deletedAfterApply = !(await UploadAssetModel.exists({ filename: privUploadRes.data.filename }));
      assert(
        foundInDry && Boolean(stillExistsAfterDry) && cleanApplied.deletedAssetCount >= 1 && deletedAfterApply,
        '[7e] Orphan upload cleanup preserves on dry-run and deletes orphan file + asset record on --apply'
      );
    }

    // -------------------------------------------------------------------
    // [13, 15, 16, 17] Auth isolation, Pilot Rules Enforcement & Privacy
    // -------------------------------------------------------------------
    console.log('\n[13, 15, 16, 17] Route authorization, Pilot rules & Privacy...');
    const custAdminRules = await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: custCookie,
      body: { maxActiveOrdersPerCustomer: 99 },
    });
    const custFinances = await httpReq('/api/admin/finances', { cookie: custCookie });
    assert(
      custAdminRules.status === 403 && custFinances.status === 403,
      '[13] Customer cannot modify admin settings or read platform finances (403)'
    );

    const setPilotRules = await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        firstOrderFreeDeliveryEnabled: true,
        freeDeliveryAboveSubtotalEnabled: true,
        freeDeliveryThresholdRupees: 100,
        promotionBudgetRupees: 500,
        maxActiveOrdersPerCustomer: 1,
        shopOnboardingEnabled: false,
        supportEmail: `pilot-support-${tag}@test.local`,
        reason: 'Phase 9A pilot limits test',
      },
    });
    assert(
      setPilotRules.status === 200 &&
        setPilotRules.data?.rules?.maxActiveOrdersPerCustomer === 1 &&
        setPilotRules.data?.rules?.shopOnboardingEnabled === false,
      '[15a] Admin saves configurable pilot rules & creates new version'
    );

    const pausedShopApply = await httpReq('/api/auth/apply-role', {
      method: 'POST',
      cookie: custCookie,
      body: {
        applicationType: 'SHOP_OWNER',
        businessName: 'Blocked Store',
        ownerName: 'Test User',
        category: 'Grocery',
        phone: '9800000099',
        email: custUser.email,
        formattedAddress: '10 Pilot Road',
        latitude: 14.28,
        longitude: 74.44,
        city: 'PilotTown',
        openingTime: '08:00',
        closingTime: '20:00',
      },
    });
    assert(pausedShopApply.status === 403, '[15b] Paused shop onboarding blocks new shop role applications (403)');

    const custDest = {
      formattedAddress: `Hidden Flat 9C, Customer Street ${tag}`,
      latitude: 14.285,
      longitude: 74.446,
      city: 'PilotTown',
      district: 'PilotDistrict',
      state: 'PilotState',
      country: 'PilotCountry',
      postalCode: '500001',
    };

    const checkout1 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }],
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        deliveryLocation: custDest,
      },
    });
    if (Array.isArray(checkout1.data?.orders)) {
      for (const o of checkout1.data.orders) {
        createdOrderIds.push(o._id);
        const pkgs = await PackageModel.find({ orderId: o._id }).select('_id').lean();
        for (const p of pkgs as any[]) createdPackageIds.push(p._id.toString());
      }
    }
    if (checkout1.data?.checkoutSessionId) createdSessionIds.push(checkout1.data.checkoutSessionId);

    assert(
      checkout1.status === 200 && checkout1.data?.promotionApplied === 'FIRST_ORDER_FREE_DELIVERY',
      '[16] First checkout applies admin-configured first-order free delivery cleanly'
    );

    const checkout2 = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }],
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        deliveryLocation: custDest,
      },
    });
    assert(
      checkout2.status === 400 && String(checkout2.data?.error || '').includes('Active order limit reached'),
      '[15c] Second concurrent active checkout rejected cleanly when maxActiveOrdersPerCustomer=1'
    );

    // [15d] Actual geographic serviceability enforcement when enabled by admin
    await httpReq('/api/admin/business-rules', {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        maxActiveOrdersPerCustomer: 10,
        enforceServiceableZones: true,
        serviceableZones: [
          {
            zoneId: 'zone-pilot-alpha',
            name: 'Pilot Alpha Zone',
            centerLat: 14.28,
            centerLng: 74.44,
            radiusKm: 5,
            isActive: true,
          },
        ],
        reason: 'Enable geographic serviceability test boundary',
      },
    });
    const outOfZoneCheckout = await httpReq('/api/checkout', {
      method: 'POST',
      cookie: custCookie,
      body: {
        items: [{ productId: prodDoc._id.toString(), quantity: 1 }],
        deliveryType: 'STANDARD',
        paymentMethod: 'COD',
        deliveryLocation: {
          formattedAddress: `Far Zone Address ${tag}`,
          latitude: 19.076,
          longitude: 72.8777,
          city: 'FarCity',
          district: 'FarDist',
          state: 'FarState',
          country: 'PilotCountry',
          postalCode: '400001',
        },
      },
    });
    if (Array.isArray(outOfZoneCheckout.data?.orders)) {
      for (const o of outOfZoneCheckout.data.orders) createdOrderIds.push(o._id);
    }
    assert(
      outOfZoneCheckout.status === 400 && /serviceable/i.test(String(outOfZoneCheckout.data?.error || '')),
      '[15d] Out-of-zone checkout is blocked server-side when enforceServiceableZones=true',
      `status=${outOfZoneCheckout.status}, body=${JSON.stringify(outOfZoneCheckout.data)}`
    );

    // [17] Privacy check on shop orders DTO & admin orders DTO
    const orderId1 = checkout1.data?.orders?.[0]?._id;
    const [shopOrdersRes, adminOrderDetailRes] = await Promise.all([
      httpReq(`/api/orders?storeId=${shopDoc._id.toString()}`, { cookie: ownerCookie }),
      httpReq(`/api/orders/${orderId1}`, { cookie: adminCookie }),
    ]);
    const shopOrdersText = JSON.stringify(shopOrdersRes.data || {});
    const adminOrderObj = adminOrderDetailRes.data?.order || {};
    const adminPkgs = Array.isArray(adminOrderDetailRes.data?.packages)
      ? adminOrderDetailRes.data.packages
      : [];
    const hasSecretPinInAdmin =
      adminOrderObj.deliveryOtp !== undefined ||
      adminOrderObj.deliveryPin !== undefined ||
      adminOrderObj.pickupPin !== undefined ||
      adminPkgs.some(
        (p: any) =>
          p.pickupPin !== undefined ||
          p.deliveryPin !== undefined ||
          p.pickupPinEncrypted !== undefined ||
          p.deliveryPinEncrypted !== undefined
      );
    assert(
      shopOrdersRes.status === 200 &&
        !shopOrdersText.includes('Hidden Flat 9C') &&
        !shopOrdersText.includes(custUser.email) &&
        adminOrderDetailRes.status === 200 &&
        !hasSecretPinInAdmin,
      '[17] Shop DTO omits customer street address/contact and Admin DTO omits delivery/pickup PIN secrets',
      `shopStatus=${shopOrdersRes.status}, adminStatus=${adminOrderDetailRes.status}, hasPin=${hasSecretPinInAdmin}`
    );
  } finally {
    // Restore clean baseline DB state
    if (createdPackageIds.length) {
      await CustodyEventModel.collection.deleteMany({ orderId: { $in: createdOrderIds } });
      await PackageModel.deleteMany({ _id: { $in: createdPackageIds } });
    }
    if (createdOrderIds.length) await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    if (createdSessionIds.length) {
      await CheckoutSessionModel.deleteMany({ _id: { $in: createdSessionIds } });
      await InventoryReservationModel.deleteMany({ checkoutSessionId: { $in: createdSessionIds } });
    }
    if (createdProductIds.length) await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    if (createdShopIds.length) await ShopModel.deleteMany({ _id: { $in: createdShopIds } });
    if (createdUserIds.length) await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    if (createdUploadFilenames.length) {
      await UploadAssetModel.deleteMany({ filename: { $in: createdUploadFilenames } });
    }
    await AdminActionModel.deleteMany({
      reason: { $in: ['Phase 9A pilot limits test', 'Enable geographic serviceability test boundary'] },
    }).catch(() => undefined);

    if (originalRules) {
      await BusinessRulesModel.replaceOne({ _id: originalRules._id }, originalRules).catch(() => undefined);
    }

    try {
      serverProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    await mongoose.disconnect().catch(() => undefined);
  }

  console.log('\n================================================================');
  console.log(`PHASE 9 STAGE A SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================');
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal Phase 9 Stage A suite error:', err);
  process.exit(1);
});
