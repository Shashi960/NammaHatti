import { NextRequest, NextResponse } from 'next/server';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __waybasketRateLimits: Map<string, RateLimitBucket> | undefined;
}

function getRateLimitStore(): Map<string, RateLimitBucket> {
  if (!globalThis.__waybasketRateLimits) {
    globalThis.__waybasketRateLimits = new Map();
  }
  return globalThis.__waybasketRateLimits;
}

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
  const store = getRateLimitStore();
  const now = Date.now();
  const existing = store.get(key);

  // Opportunistic cleanup to keep memory bounded
  if (store.size > 5000) {
    for (const [k, v] of store.entries()) {
      if (v.resetAt <= now) store.delete(k);
    }
  }

  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: Math.ceil(windowMs / 1000) };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function clearRateLimitsForTest(): void {
  getRateLimitStore().clear();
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
