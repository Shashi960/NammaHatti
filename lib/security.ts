import { NextRequest, NextResponse } from 'next/server';
import {
  MemoryRateLimitAdapter,
  checkSharedRateLimit,
  getMemoryRateLimitStore,
} from './rateLimit';

const syncMemoryLimiter = new MemoryRateLimitAdapter();

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    return fwd.split(',')[0].trim();
  }
  return req.headers.get('x-real-ip') || '127.0.0.1';
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const res = syncMemoryLimiter.checkSync(key, limit, windowMs);
  return {
    allowed: res.allowed,
    remaining: res.remaining,
    retryAfterSeconds: res.retryAfterSeconds,
  };
}

export { checkSharedRateLimit };

export function clearRateLimitsForTest(): void {
  getMemoryRateLimitStore().clear();
}

/**
 * Verifies same-origin for cookie-authenticated state-changing requests (CSRF defense).
 * Also validates Content-Type on JSON mutations when present so simple cross-site HTML forms are blocked.
 */
export function verifyCsrfOrigin(
  req: NextRequest,
  opts?: { allowMultipart?: boolean }
): { ok: boolean; response?: NextResponse } {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');

  const allowedExtras = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isAllowedOriginUrl = (candidateUrl: string): boolean => {
    try {
      const parsed = new URL(candidateUrl);
      if (allowedExtras.includes(parsed.origin)) return true;
      if (!host) return true;
      return parsed.host === host;
    } catch {
      return false;
    }
  };

  if (origin) {
    if (!isAllowedOriginUrl(origin)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'CSRF validation failed: Origin mismatch' },
          { status: 403 }
        ),
      };
    }
  } else if (referer) {
    if (!isAllowedOriginUrl(referer)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'CSRF validation failed: Referer mismatch' },
          { status: 403 }
        ),
      };
    }
  }

  // Require application/json on JSON endpoints (or multipart/form-data where explicitly allowed)
  const contentType = req.headers.get('content-type');
  if (contentType) {
    const lower = contentType.toLowerCase();
    const isJson = lower.includes('application/json');
    const isMultipart = Boolean(opts?.allowMultipart && lower.includes('multipart/form-data'));
    if (!isJson && !isMultipart) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Invalid Content-Type: application/json required' },
          { status: 415 }
        ),
      };
    }
  }

  return { ok: true };
}
