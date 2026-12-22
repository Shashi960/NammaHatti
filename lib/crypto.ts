import crypto from 'crypto';
import { getJwtSecretString, getPinSecretString, getPreviousPinSecrets } from './config';

function deriveKey(purpose: string): Buffer {
  return crypto
    .createHmac('sha256', getJwtSecretString())
    .update(`waybasket-key:${purpose}`)
    .digest();
}

function derivePinKey(kind: 'PICKUP' | 'DELIVERY', usage: 'hmac' | 'aes', secret: string): Buffer {
  return crypto
    .createHmac('sha256', secret)
    .update(`waybasket-pin:${kind}:${usage}:v1`)
    .digest();
}

const UNAMBIGUOUS_ALPHANUM = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates a cryptographically secure 6-digit OTP/PIN string ("100000" - "999999").
 */
export function generateSecureOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Generates a public checkout reference (e.g. WB-K7M3P).
 * Supports expanding length cleanly if collisions occur.
 */
export function generateCheckoutReference(length = 5): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += UNAMBIGUOUS_ALPHANUM[crypto.randomInt(0, UNAMBIGUOUS_ALPHANUM.length)];
  }
  return `WB-${code}`;
}

/**
 * Collision-safe checkout reference allocator that expands length automatically if needed.
 */
export async function allocateUniqueCheckoutReference(
  existsFn: (code: string) => Promise<boolean>
): Promise<string> {
  for (let length = 5; length <= 8; length++) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateCheckoutReference(length);
      if (!(await existsFn(candidate))) {
        return candidate;
      }
    }
  }
  return `WB-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

/**
 * Generates a unique, opaque physical package identifier (e.g. PK-9K4M2P7X).
 */
export function generateUniquePackageCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += UNAMBIGUOUS_ALPHANUM[crypto.randomInt(0, UNAMBIGUOUS_ALPHANUM.length)];
  }
  return `PK-${code}`;
}

/**
 * Generates an assignment nonce rotated whenever a package is assigned or reassigned,
 * ensuring prior Pickup PINs are permanently invalidated on reassignment.
 */
export function generateAssignmentNonce(): string {
  return crypto.randomBytes(12).toString('hex');
}

/**
 * Generates a unique append-only CustodyEvent identifier.
 */
export function generateCustodyEventId(): string {
  return `CE-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/**
 * Generates a unique, non-predictable package ID (legacy wrapper + checkout fallback).
 */
export function generatePackageId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `WB-PKG-${datePart}-${randPart}`;
}

/**
 * Keyed HMAC-SHA256 for Pickup or Delivery PINs bound to exact scopeId (`packageId:assignmentNonce` or `packageId:orderId`).
 */
export function hashScopedPin(
  kind: 'PICKUP' | 'DELIVERY',
  scopeId: string,
  pin: string,
  secretOverride?: string
): string {
  const secret = secretOverride || getPinSecretString();
  return crypto
    .createHmac('sha256', derivePinKey(kind, 'hmac', secret))
    .update(`${kind}:${scopeId}:${pin.trim()}`)
    .digest('hex');
}

/**
 * Constant-time comparison against stored HMAC hash, honoring staged PIN_SECRET rotation.
 */
export function verifyScopedPinHash(
  kind: 'PICKUP' | 'DELIVERY',
  scopeId: string,
  candidatePin: string,
  storedHash: string
): boolean {
  if (!storedHash || !candidatePin) return false;
  const secrets = [getPinSecretString(), ...getPreviousPinSecrets()];
  const bufB = Buffer.from(storedHash, 'hex');
  for (const secret of secrets) {
    const candidateHash = hashScopedPin(kind, scopeId, candidatePin, secret);
    const bufA = Buffer.from(candidateHash, 'hex');
    if (bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)) {
      return true;
    }
  }
  return false;
}

/**
 * AES-256-GCM encryption for authorized PIN retrieval (Pickup PIN -> assigned partner; Delivery PIN -> customer).
 */
export function encryptScopedPin(kind: 'PICKUP' | 'DELIVERY', pin: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    'aes-256-gcm',
    derivePinKey(kind, 'aes', getPinSecretString()),
    iv
  );
  const encrypted = Buffer.concat([cipher.update(pin.trim(), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptScopedPin(kind: 'PICKUP' | 'DELIVERY', payload: string | undefined | null): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  const [ivHex, tagHex, dataHex] = parts;
  const secrets = [getPinSecretString(), ...getPreviousPinSecrets()];
  for (const secret of secrets) {
    try {
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        derivePinKey(kind, 'aes', secret),
        Buffer.from(ivHex, 'hex')
      );
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      // try rotated secret
    }
  }
  return null;
}

/**
 * Computes HMAC-SHA256 hash of an order's delivery OTP scoped to that orderId.
 */
export function hashOtp(orderId: string, otp: string): string {
  return crypto
    .createHmac('sha256', deriveKey('otp-hmac'))
    .update(`${orderId}:${otp.trim()}`)
    .digest('hex');
}

/**
 * Constant-time comparison against stored HMAC hash.
 */
export function verifyOtpHash(orderId: string, candidateOtp: string, storedHash: string): boolean {
  const candidateHash = hashOtp(orderId, candidateOtp);
  const bufA = Buffer.from(candidateHash, 'hex');
  const bufB = Buffer.from(storedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Encrypts the delivery OTP using AES-256-GCM so only authorized Customer API calls
 * can reveal it without storing raw plaintext OTPs in MongoDB.
 */
export function encryptOtp(otp: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey('otp-aes'), iv);
  const encrypted = Buffer.concat([cipher.update(otp, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptOtp(payload: string): string | null {
  try {
    const parts = payload.split(':');
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      deriveKey('otp-aes'),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Escapes untrusted strings before rendering inside HTML contexts (e.g., Google Maps InfoWindow).
 */
export function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
