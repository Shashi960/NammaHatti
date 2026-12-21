import { haversineDistanceKm } from '@/services/MapService';

export interface RiskIndicator {
  code:
    | 'DUPLICATE_PHONE'
    | 'DUPLICATE_EMAIL'
    | 'SIMILAR_BUSINESS_NAME'
    | 'PROXIMATE_COORDINATES'
    | 'REPEATED_ATTEMPTS'
    | 'INCONSISTENT_ADDRESS'
    | 'HIGH_CANCELLATION_RATE'
    | 'REPEATED_COMPLAINTS';
  severity: 'LOW' | 'MEDIUM';
  label: string;
  detail: string;
}

function normalizePhone(phone: string | undefined): string {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

function normalizeText(str: string | undefined): string {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Computes non-conclusive administrative review signals for registered shops.
 * Indicators NEVER automatically classify a store as fraudulent or block/reject it.
 */
export function computeShopRiskIndicators(params: {
  shop: any;
  allShops: any[];
  orderStats?: { total: number; cancelled: number };
  reportCount?: number;
}): RiskIndicator[] {
  const { shop, allShops, orderStats, reportCount = 0 } = params;
  const indicators: RiskIndicator[] = [];
  const shopId = shop._id?.toString();
  const phoneNorm = normalizePhone(shop.phone);
  const emailNorm = String(shop.email || '').toLowerCase().trim();
  const nameNorm = normalizeText(shop.businessName);
  const lat = shop.location?.latitude;
  const lng = shop.location?.longitude;

  const others = allShops.filter((s) => s._id?.toString() !== shopId);

  if (phoneNorm.length >= 8) {
    const dupPhone = others.filter((s) => normalizePhone(s.phone) === phoneNorm);
    if (dupPhone.length > 0) {
      indicators.push({
        code: 'DUPLICATE_PHONE',
        severity: 'LOW',
        label: 'Shared Contact Number',
        detail: `${dupPhone.length} other store(s) share this phone number (valid if multi-store owner).`,
      });
    }
  }

  if (emailNorm) {
    const dupEmail = others.filter((s) => String(s.email || '').toLowerCase().trim() === emailNorm);
    if (dupEmail.length > 0) {
      indicators.push({
        code: 'DUPLICATE_EMAIL',
        severity: 'LOW',
        label: 'Shared Email Address',
        detail: `${dupEmail.length} other store(s) use the same email address.`,
      });
    }
  }

  if (nameNorm.length >= 4) {
    const simName = others.filter((s) => normalizeText(s.businessName) === nameNorm);
    if (simName.length > 0) {
      indicators.push({
        code: 'SIMILAR_BUSINESS_NAME',
        severity: 'MEDIUM',
        label: 'Duplicate Business Name',
        detail: `Exact normalized business name matches ${simName.length} other store(s).`,
      });
    }
  }

  if (typeof lat === 'number' && typeof lng === 'number') {
    const closeOther = others.filter((s) => {
      const oLat = s.location?.latitude;
      const oLng = s.location?.longitude;
      if (typeof oLat !== 'number' || typeof oLng !== 'number') return false;
      return haversineDistanceKm(lat, lng, oLat, oLng) <= 0.05; // within 50 meters
    });
    if (closeOther.length > 0) {
      indicators.push({
        code: 'PROXIMATE_COORDINATES',
        severity: 'MEDIUM',
        label: 'Very Close Map Coordinates',
        detail: `Pin is within 50m of ${closeOther.length} existing store(s). May share a market building.`,
      });
    }
  }

  if ((shop.submissionAttempts ?? 0) >= 3) {
    indicators.push({
      code: 'REPEATED_ATTEMPTS',
      severity: 'MEDIUM',
      label: 'Multiple Submission Attempts',
      detail: `Submitted ${shop.submissionAttempts} times.`,
    });
  }

  const cityToken = String(shop.location?.city || '').toLowerCase().trim();
  const addrLower = String(shop.address || '').toLowerCase();
  if (
    cityToken &&
    cityToken !== 'select city' &&
    addrLower.length > 6 &&
    !addrLower.includes(cityToken)
  ) {
    indicators.push({
      code: 'INCONSISTENT_ADDRESS',
      severity: 'LOW',
      label: 'Address / Map Locality Mismatch',
      detail: `Map city "${shop.location?.city}" does not appear in street address text.`,
    });
  }

  if (orderStats && orderStats.total >= 5) {
    const cancelRate = orderStats.cancelled / orderStats.total;
    if (cancelRate >= 0.3) {
      indicators.push({
        code: 'HIGH_CANCELLATION_RATE',
        severity: 'MEDIUM',
        label: 'Elevated Cancellation Rate',
        detail: `${orderStats.cancelled} of ${orderStats.total} orders (${Math.round(cancelRate * 100)}%) cancelled.`,
      });
    }
  }

  if (reportCount >= 2) {
    indicators.push({
      code: 'REPEATED_COMPLAINTS',
      severity: 'MEDIUM',
      label: 'Multiple Customer Reports',
      detail: `${reportCount} customer reports submitted referencing this store.`,
    });
  }

  return indicators;
}
