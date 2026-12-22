const INSECURE_PLACEHOLDERS = new Set([
  'localmesh-dev-secret-super-secure-key-at-least-32-chars-long!',
  'CHANGE_ME_TO_A_CRYPTOGRAPHIC_RANDOM_64_CHAR_SECRET',
  'CHANGE_ME_TO_A_SEPARATE_64_CHAR_PIN_SECRET',
  'dev-secret',
  'secret',
]);

function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  );
}

/**
 * Returns the JWT/HMAC secret bytes.
 * Fails hard in production if missing, too short (<32 chars), or matching a known placeholder.
 */
export function getJwtSecretString(): string {
  const secret = process.env.JWT_SECRET?.trim() || '';

  if (isProductionRuntime()) {
    if (!secret || secret.length < 32 || INSECURE_PLACEHOLDERS.has(secret)) {
      throw new Error(
        'FATAL SECURITY ERROR: JWT_SECRET must be set to a strong unique secret (>= 32 chars) in production.'
      );
    }
    return secret;
  }

  if (!secret || INSECURE_PLACEHOLDERS.has(secret)) {
    // Development/test ephemeral or explicit local dev warning fallback only outside production
    if (!globalThis.__waybasketDevSecret) {
      // Derive stable process-local fallback for dev/test scripts when .env.local isn't loaded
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
    if (!secret || secret.length < 32 || INSECURE_PLACEHOLDERS.has(secret)) {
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

  if (!secret || INSECURE_PLACEHOLDERS.has(secret)) {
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
    .filter((s) => s.length >= 32 && !INSECURE_PLACEHOLDERS.has(s));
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
  return {
    name: process.env.NEXT_PUBLIC_BRAND_NAME || process.env.BRAND_NAME || 'WayBasket',
    tagline:
      process.env.NEXT_PUBLIC_BRAND_TAGLINE ||
      process.env.BRAND_TAGLINE ||
      'Local Shops. Smarter Routes.',
  };
}

export function requireDbTransactions(): boolean {
  return process.env.REQUIRE_DB_TRANSACTIONS === 'true';
}
