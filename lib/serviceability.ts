import { haversineDistanceKm } from '@/services/MapService';
import { BusinessRulesConfig, ServiceableZoneConfig } from '@/types/businessRules';

export interface ServiceabilityResult {
  serviceable: boolean;
  enforced: boolean;
  matchedZoneName: string | null;
  reason?: string;
}

/**
 * Evaluates whether a geographic coordinate lies inside any active administrator-configured
 * serviceable zone when `enforceServiceableZones` is enabled. Zero regions are hard-coded.
 */
export function evaluateLocationServiceability(
  latitude: number | undefined | null,
  longitude: number | undefined | null,
  rules: Pick<BusinessRulesConfig, 'enforceServiceableZones' | 'serviceableZones'> | null | undefined
): ServiceabilityResult {
  const enforced = Boolean(rules?.enforceServiceableZones);
  const zones: ServiceableZoneConfig[] = Array.isArray(rules?.serviceableZones)
    ? rules!.serviceableZones.filter(
        (z) =>
          Boolean(z) &&
          z.isActive !== false &&
          Number.isFinite(Number(z.centerLat)) &&
          Number.isFinite(Number(z.centerLng)) &&
          Number(z.radiusKm) > 0
      )
    : [];

  if (!enforced) {
    return { serviceable: true, enforced: false, matchedZoneName: null };
  }

  if (zones.length === 0) {
    return {
      serviceable: false,
      enforced: true,
      matchedZoneName: null,
      reason: 'Platform serviceability enforcement is enabled, but no active serviceable zones are configured.',
    };
  }

  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return {
      serviceable: false,
      enforced: true,
      matchedZoneName: null,
      reason: 'Valid geographic coordinates are required to verify delivery serviceability.',
    };
  }

  for (const zone of zones) {
    const distKm = haversineDistanceKm(latitude, longitude, zone.centerLat, zone.centerLng);
    if (distKm <= zone.radiusKm) {
      return {
        serviceable: true,
        enforced: true,
        matchedZoneName: zone.name || zone.zoneId,
      };
    }
  }

  return {
    serviceable: false,
    enforced: true,
    matchedZoneName: null,
    reason: 'Selected delivery location is outside active serviceable zones configured for this pilot.',
  };
}
