export interface ParsedCoordinates {
  provided: boolean;
  lat: number | null;
  lng: number | null;
  error?: string;
}

/**
 * Escapes all regex metacharacters cleanly so search input cannot cause ReDoS
 * or unsafe MongoDB $regex evaluation.
 */
export function escapeRegex(raw: string, maxLen = 80): string {
  const trimmed = String(raw || '').trim().slice(0, maxLen);
  return trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseValidatedCoordinates(
  latStr: string | null | undefined,
  lngStr: string | null | undefined
): ParsedCoordinates {
  const rawLat = (latStr ?? '').trim();
  const rawLng = (lngStr ?? '').trim();

  if (!rawLat && !rawLng) {
    return { provided: false, lat: null, lng: null };
  }
  if (!rawLat || !rawLng) {
    return {
      provided: false,
      lat: null,
      lng: null,
      error: 'Both lat and lng coordinates must be provided together.',
    };
  }

  const lat = Number(rawLat);
  const lng = Number(rawLng);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return {
      provided: false,
      lat: null,
      lng: null,
      error: 'Invalid coordinates: lat must be in [-90, 90] and lng in [-180, 180].',
    };
  }

  return { provided: true, lat, lng };
}

export function normalizeRadiusKm(
  raw: string | null | undefined,
  defaultKm = 15,
  maxKm = 100
): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return defaultKm;
  return Math.min(Math.max(parsed, 0.5), maxKm);
}

export function normalizePagination(
  pageRaw: string | null | undefined,
  limitRaw: string | null | undefined,
  defaultLimit = 24,
  maxLimit = 50
): { page: number; limit: number } {
  const p = parseInt(String(pageRaw || '1'), 10);
  const l = parseInt(String(limitRaw || String(defaultLimit)), 10);
  const page = Number.isFinite(p) && p >= 1 ? Math.min(p, 1000) : 1;
  const limit = Number.isFinite(l) && l >= 1 ? Math.min(l, maxLimit) : defaultLimit;
  return { page, limit };
}

export function hasValidShopCoordinates(shop: any): boolean {
  const lat = shop?.location?.latitude;
  const lng = shop?.location?.longitude;
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}
