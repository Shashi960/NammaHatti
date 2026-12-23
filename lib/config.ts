const INSECURE_PLACEHOLDERS = new Set([
  'localmesh-dev-secret-super-secure-key-at-least-32-chars-long!',
  'CHANGE_ME_TO_A_CRYPTOGRAPHIC_RANDOM_64_CHAR_SECRET',
  'CHANGE_ME_TO_A_SEPARATE_64_CHAR_PIN_SECRET',
  'REPLACE_WITH_UNIQUE_64_CHAR_RANDOM_PROD_JWT_SECRET',
  'REPLACE_WITH_UNIQUE_64_CHAR_RANDOM_PROD_PIN_SECRET',
  'REPLACE_WITH_MIN_64_CHAR_RANDOM_STAGING_JWT_SECRET',
  'REPLACE_WITH_DIFFERENT_MIN_64_CHAR_RANDOM_STAGING_PIN_SECRET',
  'dev-secret',
  'secret',
]);

export type AppEnvironmentMode = 'development' | 'test' | 'staging' | 'production';

export function getEnvironmentMode(): AppEnvironmentMode {
  const explicit = (process.env.APP_ENV || '').trim().toLowerCase();
  if (explicit === 'staging' || explicit === 'production' || explicit === 'test' || explicit === 'development') {
    return explicit;
  }
  if (process.env.NODE_ENV === 'production') return 'production';
  if (process.env.NODE_ENV === 'test') return 'test';
  return 'development';
}

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  );
}

function isInsecureSecret(secret: string): boolean {
  return (
    !secret ||
    secret.length < 32 ||
    INSECURE_PLACEHOLDERS.has(secret) ||
    secret.startsWith('REPLACE_WITH_') ||
    secret.startsWith('CHANGE_ME_')
  );
}

/**
 * Returns the JWT/HMAC secret bytes.
 * Fails hard in production if missing, too short (<32 chars), or matching a known placeholder.
 */
export function getJwtSecretString(): string {
  const secret = process.env.JWT_SECRET?.trim() || '';

  if (isProductionRuntime()) {
    if (isInsecureSecret(secret)) {
      throw new Error(
        'FATAL SECURITY ERROR: JWT_SECRET must be set to a strong unique secret (>= 32 chars) in production.'
      );
    }
    return secret;
  }

  if (isInsecureSecret(secret)) {
    if (!globalThis.__waybasketDevSecret) {
      globalThis.__waybasketDevSecret = 'waybasket-local-dev-ephemeral-key-not-for-production-use-32+';
    }
    return globalThis.__waybasketDevSecret;
  }

  return secret;
}

declare global {
  // eslint-disable-next-line no-var
  var __waybasketDevSecret: string | undefined;
  // eslint-disable-next-line no-var
  var __waybasketDevPinSecret: string | undefined;
}

/**
 * Returns the dedicated secret used to key Pickup/Delivery PIN HMAC hashes and AES-GCM encryption.
 * Fails hard in production if missing, weak (<32 chars), matching a placeholder, or identical to JWT_SECRET.
 */
export function getPinSecretString(): string {
  const secret = process.env.PIN_SECRET?.trim() || '';

  if (isProductionRuntime()) {
    const jwtSecret = process.env.JWT_SECRET?.trim() || '';
    if (isInsecureSecret(secret)) {
      throw new Error(
        'FATAL SECURITY ERROR: PIN_SECRET must be set to a strong unique secret (>= 32 chars) in production.'
      );
    }
    if (jwtSecret && secret === jwtSecret) {
      throw new Error(
        'FATAL SECURITY ERROR: PIN_SECRET must be distinct from JWT_SECRET in production.'
      );
    }
    return secret;
  }

  if (isInsecureSecret(secret)) {
    if (!globalThis.__waybasketDevPinSecret) {
      globalThis.__waybasketDevPinSecret =
        'waybasket-local-dev-ephemeral-pin-key-not-for-prod-32+';
    }
    return globalThis.__waybasketDevPinSecret;
  }

  return secret;
}

/**
 * Optional comma-separated previous PIN_SECRET values accepted for read-only verification/decryption
 * during staged secret rotation. Never used for new writes.
 */
export function getPreviousPinSecrets(): string[] {
  const raw = process.env.PIN_SECRET_PREVIOUS || '';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => !isInsecureSecret(s));
}

export function getSessionCookieOptions(maxAgeSeconds?: number) {
  const allowHttpLocal = process.env.ALLOW_HTTP_LOCAL === 'true';
  const secure = allowHttpLocal ? false : process.env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
    ...(maxAgeSeconds !== undefined ? { maxAge: maxAgeSeconds } : {}),
  };
}

export function getBrandConfig() {
  const envName = (process.env.NEXT_PUBLIC_BRAND_NAME || process.env.BRAND_NAME || '').trim();
  const envTagline = (process.env.NEXT_PUBLIC_BRAND_TAGLINE || process.env.BRAND_TAGLINE || '').trim();
  return {
    name: !envName || /^(way ?basket|local ?mesh)$/i.test(envName) ? 'NammaPete' : envName,
    tagline:
      !envTagline || /Smarter Routes/i.test(envTagline)
        ? 'Local Shops. Local Journeys. Local Connections.'
        : envTagline,
  };
}

export function requireDbTransactions(): boolean {
  return process.env.REQUIRE_DB_TRANSACTIONS === 'true';
}

export function getDatabasePoolConfig() {
  const maxPoolSize = Math.max(5, Math.min(100, Number(process.env.DB_MAX_POOL_SIZE) || 20));
  const minPoolSize = Math.max(0, Math.min(maxPoolSize, Number(process.env.DB_MIN_POOL_SIZE) || 2));
  return {
    maxPoolSize,
    minPoolSize,
    serverSelectionTimeoutMS: Math.max(2000, Number(process.env.DB_SERVER_SELECTION_TIMEOUT_MS) || 10000),
    socketTimeoutMS: Math.max(5000, Number(process.env.DB_SOCKET_TIMEOUT_MS) || 45000),
  };
}

export function getMapsConfig() {
  const provider = (process.env.MAPS_PROVIDER || 'google').trim().toLowerCase();
  const routingEnabled = process.env.MAPS_ROUTING_ENABLED !== 'false';
  const dailyRequestLimit = Math.max(0, Number(process.env.MAPS_DAILY_REQUEST_LIMIT) || 1000);
  return {
    provider,
    routingEnabled,
    dailyRequestLimit,
    hasServerKey: Boolean((process.env.GOOGLE_MAPS_API_KEY || '').trim()),
    hasBrowserKey: Boolean((process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim()),
  };
}

export function getRedisConfig() {
  const driver =
    (process.env.RATE_LIMIT_DRIVER || '').trim().toLowerCase() === 'redis'
      ? 'redis'
      : 'memory';
  const redisUrl = (process.env.REDIS_URL || '').trim();
  const strictProdRuntime = isProductionRuntime() && process.env.ALLOW_HTTP_LOCAL !== 'true';
  const rawFailClosed = (process.env.RATE_LIMIT_FAIL_CLOSED || '').trim().toLowerCase();
  const failClosed =
    rawFailClosed === 'true' || (strictProdRuntime && rawFailClosed !== 'false');
  return { driver, redisUrl, failClosed };
}

export function getLoggingConfig() {
  const level = (process.env.LOG_LEVEL || 'info').trim().toLowerCase();
  const structured = process.env.STRUCTURED_LOGS !== 'false';
  return { level, structured };
}

/**
 * Validates all mandatory production/staging startup invariants.
 * When `strict` is true (or real HTTPS non-local production runtime), throws immediately
 * if required secrets, DB transaction flags, mock blocks, storage, or Redis URLs are invalid.
 */
export function validateProductionEnvironment(opts: { strict?: boolean } = {}): {
  ok: boolean;
  mode: AppEnvironmentMode;
  errors: string[];
} {
  const mode = getEnvironmentMode();
  const isStrictProd =
    Boolean(opts.strict) ||
    (isProductionRuntime() && process.env.ALLOW_HTTP_LOCAL !== 'true');
  const errors: string[] = [];

  if (isProductionRuntime() || opts.strict) {
    try {
      getJwtSecretString();
    } catch (e: any) {
      errors.push(e.message);
    }
    if (isStrictProd || Boolean((process.env.PIN_SECRET || '').trim())) {
      try {
        getPinSecretString();
      } catch (e: any) {
        errors.push(e.message);
      }
    }
  }

  if (isStrictProd) {
    const mongoUri = (process.env.MONGODB_URI || '').trim();
    if (!mongoUri) {
      errors.push('FATAL CONFIG ERROR: MONGODB_URI must be explicitly configured in production.');
    }
    if (process.env.REQUIRE_DB_TRANSACTIONS !== 'true') {
      errors.push('FATAL SECURITY ERROR: REQUIRE_DB_TRANSACTIONS=true is mandatory in production.');
    }
    if (process.env.ALLOW_MOCK_INTEGRATIONS === 'true') {
      errors.push('FATAL SECURITY ERROR: ALLOW_MOCK_INTEGRATIONS must be false in production.');
    }
    if (process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === 'true') {
      errors.push('FATAL SECURITY ERROR: NEXT_PUBLIC_ENABLE_DEMO_LOGIN must be false in production.');
    }
    if (
      process.env.STORAGE_DRIVER?.toLowerCase() !== 's3' &&
      process.env.ALLOW_LOCAL_UPLOADS !== 'true'
    ) {
      errors.push(
        'FATAL CONFIG ERROR: STORAGE_DRIVER=s3 must be configured in production (local ephemeral storage is disabled).'
      );
    }
    const { driver, redisUrl } = getRedisConfig();
    if (driver === 'redis' && !redisUrl) {
      errors.push('FATAL CONFIG ERROR: REDIS_URL must be set when RATE_LIMIT_DRIVER=redis.');
    }
    if (
      driver === 'redis' &&
      (process.env.RATE_LIMIT_FAIL_CLOSED || '').trim().toLowerCase() === 'false'
    ) {
      errors.push(
        'FATAL SECURITY ERROR: RATE_LIMIT_FAIL_CLOSED cannot be false in strict production when RATE_LIMIT_DRIVER=redis.'
      );
    }
    const appUrl = (process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim();
    if (appUrl && !appUrl.startsWith('https://') && !opts.strict) {
      errors.push('FATAL SECURITY ERROR: APP_BASE_URL must use https:// in production.');
    }
  }

  if (errors.length > 0 && (isStrictProd || isProductionRuntime())) {
    throw new Error(errors.join(' | '));
  }

  return { ok: errors.length === 0, mode, errors };
}
