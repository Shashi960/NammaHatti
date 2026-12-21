import crypto from 'crypto';
import { getJwtSecretString } from './config';

function deriveKey(purpose: string): Buffer {
  return crypto
    .createHmac('sha256', getJwtSecretString())
    .update(`waybasket-key:${purpose}`)
    .digest();
}

/**
 * Generates a cryptographically secure 6-digit OTP string ("100000" - "999999").
 */
export function generateSecureOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Generates a unique, non-predictable package ID (e.g. WB-PKG-20261207-A1B2C3D4).
 */
export function generatePackageId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `WB-PKG-${datePart}-${randPart}`;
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
 * Encrypts the delivery OTP using AES-256-GCM so only authorized Customer/Admin API calls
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
