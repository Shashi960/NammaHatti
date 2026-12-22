import net from 'net';
import tls from 'tls';
import { getRedisConfig } from './config';
import { logEvent } from './logger';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  adapter: 'memory' | 'redis';
}

export interface RateLimitAdapter {
  check(key: string, limit: number, windowMs: number): Promise<RateLimitDecision>;
  ping(): Promise<boolean>;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __waybasketRateLimits: Map<string, RateLimitBucket> | undefined;
}

export function getMemoryRateLimitStore(): Map<string, RateLimitBucket> {
  if (!globalThis.__waybasketRateLimits) {
    globalThis.__waybasketRateLimits = new Map();
  }
  return globalThis.__waybasketRateLimits;
}

export class MemoryRateLimitAdapter implements RateLimitAdapter {
  checkSync(key: string, limit: number, windowMs: number): RateLimitDecision {
    const store = getMemoryRateLimitStore();
    const now = Date.now();
    const existing = store.get(key);

    if (store.size > 5000) {
      for (const [k, v] of store.entries()) {
        if (v.resetAt <= now) store.delete(k);
      }
    }

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
        adapter: 'memory',
      };
    }

    if (existing.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        adapter: 'memory',
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      adapter: 'memory',
    };
  }

  async check(key: string, limit: number, windowMs: number): Promise<RateLimitDecision> {
    return this.checkSync(key, limit, windowMs);
  }

  async ping(): Promise<boolean> {
    return true;
  }
}

function encodeRespCommand(args: string[]): string {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    const buf = Buffer.from(arg, 'utf8');
    out += `$${buf.length}\r\n${arg}\r\n`;
  }
  return out;
}

function parseRespReply(buf: Buffer): { value: string | number | null; restOffset: number } | null {
  const str = buf.toString('utf8');
  const crlf = str.indexOf('\r\n');
  if (crlf === -1) return null;

  const prefix = str[0];
  const body = str.slice(1, crlf);
  if (prefix === '+') {
    return { value: body, restOffset: Buffer.byteLength(str.slice(0, crlf + 2), 'utf8') };
  }
  if (prefix === ':') {
    return { value: Number(body), restOffset: Buffer.byteLength(str.slice(0, crlf + 2), 'utf8') };
  }
  if (prefix === '-') {
    throw new Error(`Redis error: ${body}`);
  }
  if (prefix === '$') {
    const len = Number(body);
    if (len === -1) {
      return { value: null, restOffset: Buffer.byteLength(str.slice(0, crlf + 2), 'utf8') };
    }
    const startByte = Buffer.byteLength(str.slice(0, crlf + 2), 'utf8');
    if (buf.length < startByte + len + 2) return null;
    return {
      value: buf.subarray(startByte, startByte + len).toString('utf8'),
      restOffset: startByte + len + 2,
    };
  }
  throw new Error(`Unsupported RESP reply prefix: ${prefix}`);
}

/**
 * Lightweight zero-dependency Redis RESP2 TCP/TLS rate-limit adapter for multi-instance deployments.
 */
export class RedisRespRateLimitAdapter implements RateLimitAdapter {
  private urlStr: string;
  private timeoutMs: number;

  constructor(urlStr: string, timeoutMs = 1500) {
    this.urlStr = urlStr;
    this.timeoutMs = timeoutMs;
  }

  private async runCommands(commands: string[][]): Promise<Array<string | number | null>> {
    const parsed = new URL(this.urlStr);
    const useTls = parsed.protocol === 'rediss:';
    const host = parsed.hostname || '127.0.0.1';
    const port = Number(parsed.port) || 6379;
    const password = parsed.password ? decodeURIComponent(parsed.password) : '';
    const dbIndex = parsed.pathname && parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0;

    const allCmds: string[][] = [];
    if (password) allCmds.push(['AUTH', password]);
    if (Number.isInteger(dbIndex) && dbIndex > 0) allCmds.push(['SELECT', String(dbIndex)]);
    const userStartIdx = allCmds.length;
    allCmds.push(...commands);

    return new Promise((resolve, reject) => {
      let settled = false;
      let rxBuf = Buffer.alloc(0);
      const results: Array<string | number | null> = [];

      const socket = useTls
        ? tls.connect({ host, port, servername: host })
        : net.createConnection({ host, port });

      const finishErr = (err: Error) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(err);
      };

      socket.setTimeout(this.timeoutMs);
      socket.on('timeout', () => finishErr(new Error('Redis connection timed out')));
      socket.on('error', (err) => finishErr(err));

      socket.on('connect', () => {
        const payload = allCmds.map(encodeRespCommand).join('');
        socket.write(payload);
      });

      socket.on('data', (chunk: Buffer) => {
        rxBuf = Buffer.concat([rxBuf, chunk]);
        try {
          while (results.length < allCmds.length) {
            const parsedReply = parseRespReply(rxBuf);
            if (!parsedReply) break;
            results.push(parsedReply.value);
            rxBuf = rxBuf.subarray(parsedReply.restOffset);
          }
          if (results.length >= allCmds.length && !settled) {
            settled = true;
            socket.end();
            resolve(results.slice(userStartIdx));
          }
        } catch (err: any) {
          finishErr(err instanceof Error ? err : new Error(String(err)));
        }
      });
    });
  }

  async ping(): Promise<boolean> {
    try {
      const [reply] = await this.runCommands([['PING']]);
      return String(reply).toUpperCase() === 'PONG';
    } catch {
      return false;
    }
  }

  async check(key: string, limit: number, windowMs: number): Promise<RateLimitDecision> {
    const namespacedKey = `wb:rl:${key}`;
    const [countRaw] = await this.runCommands([['INCR', namespacedKey]]);
    const count = Number(countRaw) || 1;

    if (count === 1) {
      await this.runCommands([['PEXPIRE', namespacedKey, String(windowMs)]]);
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
        adapter: 'redis',
      };
    }

    if (count > limit) {
      const [ttlRaw] = await this.runCommands([['PTTL', namespacedKey]]);
      let ttlMs = Number(ttlRaw);
      if (!Number.isFinite(ttlMs) || ttlMs < 0) {
        await this.runCommands([['PEXPIRE', namespacedKey, String(windowMs)]]);
        ttlMs = windowMs;
      }
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
        adapter: 'redis',
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
      adapter: 'redis',
    };
  }
}

const memoryAdapter = new MemoryRateLimitAdapter();

export function getActiveRateLimitAdapter(): RateLimitAdapter {
  const { driver, redisUrl } = getRedisConfig();
  if (driver === 'redis' && redisUrl) {
    return new RedisRespRateLimitAdapter(redisUrl);
  }
  return memoryAdapter;
}

export async function checkSharedRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitDecision> {
  const { driver, redisUrl, failClosed } = getRedisConfig();
  if (driver === 'redis' && redisUrl) {
    const adapter = new RedisRespRateLimitAdapter(redisUrl);
    try {
      return await adapter.check(key, limit, windowMs);
    } catch (err: any) {
      logEvent({
        level: 'error',
        category: 'RATE_LIMIT',
        event: 'REDIS_RATE_LIMIT_FAILURE',
        message: `Shared Redis rate-limit check failed: ${err?.message || 'unknown'}`,
        details: { failClosed },
      });
      if (failClosed) {
        return { allowed: false, remaining: 0, retryAfterSeconds: 60, adapter: 'redis' };
      }
    }
  }
  return memoryAdapter.check(key, limit, windowMs);
}
