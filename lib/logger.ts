import { getLoggingConfig } from './config';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type MonitoringCategory =
  | 'API_ERROR'
  | 'DB_CONNECTIVITY'
  | 'TX_FAILURE'
  | 'CHECKOUT'
  | 'ASSIGNMENT_CONFLICT'
  | 'PIN_VERIFICATION'
  | 'FINANCIAL_RECONCILIATION'
  | 'STORAGE'
  | 'ROUTING'
  | 'RATE_LIMIT'
  | 'SECURITY'
  | 'SYSTEM';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(password|passhash|passwordhash|pin|pickuppin|deliverypin|otp|deliveryotp|token|jwt|secret|authorization|cookie|aadhaar|pan|licence|license|vehicle|card|bank|ifsc|upi|formattedaddress|residentialaddress|exactaddress|streetaddress|customerphone|latitude|longitude|apikey|api_key)/i;

const JWT_STRING_PATTERN = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
const AADHAAR_PATTERN = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const URL_API_KEY_PATTERN = /([?&]key=)[^&\s]+/gi;

export function sanitizeLogString(input: string): string {
  return input
    .replace(JWT_STRING_PATTERN, '[REDACTED_JWT]')
    .replace(AADHAAR_PATTERN, '[REDACTED_ID]')
    .replace(URL_API_KEY_PATTERN, '$1[REDACTED_KEY]');
}

export function redactSensitiveValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeLogString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeLogString(value.message || ''),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactSensitiveValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export interface LogEventInput {
  level: LogLevel;
  category: MonitoringCategory;
  event: string;
  message: string;
  requestId?: string;
  actorId?: string;
  entityId?: string;
  details?: Record<string, unknown>;
}

export function formatStructuredLog(input: LogEventInput): string {
  const payload = {
    timestamp: new Date().toISOString(),
    level: input.level,
    category: input.category,
    event: input.event,
    message: sanitizeLogString(input.message),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.actorId ? { actorId: input.actorId } : {}),
    ...(input.entityId ? { entityId: input.entityId } : {}),
    ...(input.details ? { details: redactSensitiveValue(input.details) } : {}),
  };
  return JSON.stringify(payload);
}

export function logEvent(input: LogEventInput): void {
  const cfg = getLoggingConfig();
  const minRank = LEVEL_RANK[(cfg.level as LogLevel) || 'info'] ?? 20;
  if (LEVEL_RANK[input.level] < minRank) return;

  const line = cfg.structured
    ? formatStructuredLog(input)
    : `[${input.level.toUpperCase()}] [${input.category}] ${input.event}: ${sanitizeLogString(input.message)}`;

  if (input.level === 'error') {
    console.error(line);
  } else if (input.level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
