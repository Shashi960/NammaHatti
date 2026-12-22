import { Location, createLocation } from '@/types/location';
import { getMapsConfig, getRedisConfig } from '@/lib/config';
import { logEvent } from '@/lib/logger';
import { getActiveRateLimitAdapter } from '@/lib/rateLimit';

export interface RouteDistanceResult {
  distanceKm: number;
  durationMinutes: number;
  isFallback: boolean;
}

export interface RouteCorridorResult {
  points: Array<{ lat: number; lng: number }>;
  distanceKm: number;
  durationMinutes: number | null;
  isEstimate: boolean;
  geometryType: 'GOOGLE_DIRECTIONS' | 'STRAIGHT_LINE_FALLBACK';
}

export interface IMapService {
  calculateDistance(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number }
  ): Promise<RouteDistanceResult>;
  getRouteCorridor(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    vehicleType?: string
  ): Promise<RouteCorridorResult>;
  geocode(address: string): Promise<Location[]>;
  reverseGeocode(lat: number, lng: number): Promise<Location>;
}

/**
 * Great-circle distance between two points using the Haversine formula (in kilometers).
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c;
  return Math.round(d * 100) / 100;
}

declare global {
  // eslint-disable-next-line no-var
  var __waybasketMapsQuota: { dayKey: string; count: number } | undefined;
}

function getTodayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getMapsUsageSnapshot(): {
  dayKey: string;
  requestsUsed: number;
  dailyRequestLimit: number;
  routingEnabled: boolean;
} {
  const cfg = getMapsConfig();
  const dayKey = getTodayUtcKey();
  const bucket = globalThis.__waybasketMapsQuota;
  const requestsUsed = bucket && bucket.dayKey === dayKey ? bucket.count : 0;
  return {
    dayKey,
    requestsUsed,
    dailyRequestLimit: cfg.dailyRequestLimit,
    routingEnabled: cfg.routingEnabled,
  };
}

export function resetMapsQuotaForTesting(): void {
  globalThis.__waybasketMapsQuota = undefined;
}

async function tryConsumePaidMapsQuota(operation: string): Promise<string | null> {
  const cfg = getMapsConfig();
  const apiKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!cfg.routingEnabled || !cfg.hasServerKey || !apiKey) {
    return null;
  }

  const dayKey = getTodayUtcKey();
  if (cfg.dailyRequestLimit <= 0) {
    return null;
  }

  const redisCfg = getRedisConfig();
  if (redisCfg.driver === 'redis' && redisCfg.redisUrl) {
    try {
      const decision = await getActiveRateLimitAdapter().check(
        `maps:daily:${dayKey}`,
        cfg.dailyRequestLimit,
        24 * 60 * 60 * 1000
      );
      if (!decision.allowed) {
        logEvent({
          level: 'warn',
          category: 'ROUTING',
          event: 'MAPS_DAILY_QUOTA_EXCEEDED',
          message: 'Shared multi-instance Google Maps daily quota exceeded; falling back cleanly',
          details: { operation, dayKey, dailyRequestLimit: cfg.dailyRequestLimit },
        });
        return null;
      }
      return apiKey;
    } catch (err: any) {
      logEvent({
        level: 'warn',
        category: 'ROUTING',
        event: 'MAPS_SHARED_QUOTA_FALLBACK',
        message: 'Shared Maps quota check failed; falling back to local estimate',
        details: { operation, error: err?.message },
      });
      return null;
    }
  }

  if (!globalThis.__waybasketMapsQuota || globalThis.__waybasketMapsQuota.dayKey !== dayKey) {
    globalThis.__waybasketMapsQuota = { dayKey, count: 0 };
  }

  if (globalThis.__waybasketMapsQuota.count >= cfg.dailyRequestLimit) {
    logEvent({
      level: 'warn',
      category: 'ROUTING',
      event: 'MAPS_DAILY_QUOTA_EXCEEDED',
      message: 'Google Maps daily request cap reached; falling back to estimate/offline mode',
      details: {
        operation,
        dayKey,
        dailyRequestLimit: cfg.dailyRequestLimit,
      },
    });
    return null;
  }

  globalThis.__waybasketMapsQuota.count += 1;
  return apiKey;
}

export class DefaultMapService implements IMapService {
  async calculateDistance(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number }
  ): Promise<RouteDistanceResult> {
    const apiKey = await tryConsumePaidMapsQuota('distancematrix');
    if (apiKey) {
      try {
        const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${origin.lat},${origin.lng}&destinations=${destination.lat},${destination.lng}&key=${apiKey}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
        const data = await res.json();
        if (data.status === 'OK' && data.rows?.[0]?.elements?.[0]?.status === 'OK') {
          const element = data.rows[0].elements[0];
          return {
            distanceKm: Math.round((element.distance.value / 1000) * 10) / 10,
            durationMinutes: Math.round(element.duration.value / 60),
            isFallback: false,
          };
        }
      } catch (err: any) {
        logEvent({
          level: 'warn',
          category: 'ROUTING',
          event: 'DISTANCE_MATRIX_FALLBACK',
          message: 'Google Distance Matrix unavailable; using straight-line fallback',
          details: { error: err?.message },
        });
      }
    }

    // Straight-line fallback with urban velocity model (avg 25 km/h + 5 min overhead)
    const dist = haversineDistanceKm(origin.lat, origin.lng, destination.lat, destination.lng);
    const estMinutes = Math.max(5, Math.round((dist / 25) * 60) + 5);
    return {
      distanceKm: dist,
      durationMinutes: estMinutes,
      isFallback: true,
    };
  }

  /**
   * Returns verified road corridor geometry via Google Directions when configured,
   * or cleanly falls back to straight-line endpoints marked `isEstimate: true` without
   * claiming road distance or fabricated arrival times.
   */
  async getRouteCorridor(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    vehicleType?: string
  ): Promise<RouteCorridorResult> {
    const apiKey = await tryConsumePaidMapsQuota('directions');
    if (apiKey) {
      try {
        const gMode =
          vehicleType === 'WALKING'
            ? 'walking'
            : vehicleType === 'BICYCLE'
            ? 'bicycling'
            : 'driving';
        const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}&mode=${gMode}&key=${apiKey}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
        const data = await res.json();
        const route0 = data?.routes?.[0];
        const leg0 = route0?.legs?.[0];
        if (data?.status === 'OK' && route0 && leg0) {
          const decoded: Array<{ lat: number; lng: number }> = [];
          const encoded = route0.overview_polyline?.points;
          if (typeof encoded === 'string' && encoded.length > 0) {
            let idx = 0;
            let lat = 0;
            let lng = 0;
            while (idx < encoded.length) {
              let b = 0;
              let shift = 0;
              let result = 0;
              do {
                b = encoded.charCodeAt(idx++) - 63;
                result |= (b & 0x1f) << shift;
                shift += 5;
              } while (b >= 0x20 && idx < encoded.length);
              lat += result & 1 ? ~(result >> 1) : result >> 1;
              shift = 0;
              result = 0;
              do {
                b = encoded.charCodeAt(idx++) - 63;
                result |= (b & 0x1f) << shift;
                shift += 5;
              } while (b >= 0x20 && idx < encoded.length);
              lng += result & 1 ? ~(result >> 1) : result >> 1;
              decoded.push({ lat: lat / 1e5, lng: lng / 1e5 });
            }
          }
          return {
            points: decoded.length >= 2 ? decoded : [origin, destination],
            distanceKm: Math.round(((leg0.distance?.value || 0) / 1000) * 100) / 100,
            durationMinutes: Math.max(1, Math.round((leg0.duration?.value || 0) / 60)),
            isEstimate: false,
            geometryType: 'GOOGLE_DIRECTIONS',
          };
        }
      } catch (err: any) {
        logEvent({
          level: 'warn',
          category: 'ROUTING',
          event: 'DIRECTIONS_FALLBACK',
          message: 'Google Directions unavailable; returning straight-line corridor estimate',
          details: { error: err?.message },
        });
      }
    }

    const straightKm = haversineDistanceKm(origin.lat, origin.lng, destination.lat, destination.lng);
    return {
      points: [origin, destination],
      distanceKm: straightKm,
      durationMinutes: null,
      isEstimate: true,
      geometryType: 'STRAIGHT_LINE_FALLBACK',
    };
  }

  async geocode(address: string): Promise<Location[]> {
    const apiKey = await tryConsumePaidMapsQuota('geocode');
    if (apiKey) {
      try {
        const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${apiKey}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
        const data = await res.json();
        if (data.status === 'OK' && data.results?.length) {
          return data.results.map((res: any) => {
            const lat = res.geometry.location.lat;
            const lng = res.geometry.location.lng;
            return createLocation({
              placeId: res.place_id,
              formattedAddress: res.formatted_address,
              latitude: lat,
              longitude: lng,
              city: this.extractComponent(res.address_components, 'locality') || 'Generic Locality',
              district: this.extractComponent(res.address_components, 'administrative_area_level_2') || '',
              state: this.extractComponent(res.address_components, 'administrative_area_level_1') || '',
              country: this.extractComponent(res.address_components, 'country') || 'DemoCountry',
              postalCode: this.extractComponent(res.address_components, 'postal_code') || '000000',
            });
          });
        }
      } catch (err) {
        console.warn('Google Maps Geocoding failed, falling back to synthetic coordinates');
      }
    }

    // OpenStreetMap Nominatim real geocoding fallback (no API key required)
    try {
      const osmUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(address)}`;
      const res = await fetch(osmUrl, {
        headers: {
          'User-Agent': 'WayBasket/1.0 (local-commerce-app)',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const items = await res.json();
        if (Array.isArray(items) && items.length > 0) {
          return items
            .map((item: any) => {
              const lat = Number.parseFloat(item.lat);
              const lng = Number.parseFloat(item.lon);
              if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
              const addr = item.address || {};
              const city =
                addr.city ||
                addr.town ||
                addr.village ||
                addr.suburb ||
                addr.neighbourhood ||
                addr.state_district ||
                item.display_name?.split(',')[0]?.trim() ||
                'Local Area';
              return createLocation({
                placeId: item.place_id ? `osm:${item.place_id}` : undefined,
                formattedAddress: item.display_name || address,
                latitude: lat,
                longitude: lng,
                city,
                district: addr.state_district || addr.county || '',
                state: addr.state || '',
                country: addr.country || '',
                postalCode: addr.postcode || '',
              });
            })
            .filter((loc): loc is Location => Boolean(loc));
        }
        return [];
      }
    } catch {
      console.warn('OpenStreetMap Nominatim geocoding failed, using offline coordinate fallback');
    }

    // Offline last-resort fallback so tests and offline dev never crash
    const hash = address.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const pseudoLat = 12.9 + (hash % 100) * 0.005;
    const pseudoLng = 77.5 + (hash % 80) * 0.005;

    return [
      createLocation({
        formattedAddress: address,
        latitude: Math.round(pseudoLat * 10000) / 10000,
        longitude: Math.round(pseudoLng * 10000) / 10000,
        city: address.split(',')[0].trim() || 'Local Area',
        district: '',
        state: '',
        country: '',
        postalCode: '',
      }),
    ];
  }

  async reverseGeocode(lat: number, lng: number): Promise<Location> {
    const apiKey = await tryConsumePaidMapsQuota('reverse_geocode');
    if (apiKey) {
      try {
        const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${apiKey}`;
        const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
        const data = await res.json();
        if (data.status === 'OK' && data.results?.[0]) {
          const res0 = data.results[0];
          return createLocation({
            placeId: res0.place_id,
            formattedAddress: res0.formatted_address,
            latitude: lat,
            longitude: lng,
            city: this.extractComponent(res0.address_components, 'locality') || 'Local Area',
            district: this.extractComponent(res0.address_components, 'administrative_area_level_2') || '',
            state: this.extractComponent(res0.address_components, 'administrative_area_level_1') || '',
            country: this.extractComponent(res0.address_components, 'country') || '',
            postalCode: this.extractComponent(res0.address_components, 'postal_code') || '',
          });
        }
      } catch {
        console.warn('Google Maps Reverse Geocoding failed, falling back to OpenStreetMap Nominatim');
      }
    }

    // OpenStreetMap Nominatim real reverse geocoding fallback (no API key required)
    try {
      const osmUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
      const res = await fetch(osmUrl, {
        headers: {
          'User-Agent': 'WayBasket/1.0 (local-commerce-app)',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.display_name) {
          const addr = data.address || {};
          const city =
            addr.city ||
            addr.town ||
            addr.village ||
            addr.suburb ||
            addr.neighbourhood ||
            addr.state_district ||
            data.display_name.split(',')[0]?.trim() ||
            'Pinned Area';
          return createLocation({
            placeId: data.place_id ? `osm:${data.place_id}` : undefined,
            formattedAddress: data.display_name,
            latitude: lat,
            longitude: lng,
            city,
            district: addr.state_district || addr.county || '',
            state: addr.state || '',
            country: addr.country || '',
            postalCode: addr.postcode || '',
          });
        }
      }
    } catch {
      console.warn('OpenStreetMap Nominatim reverse geocoding failed, using pinned coordinate fallback');
    }

    return createLocation({
      formattedAddress: `Pinned Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      latitude: lat,
      longitude: lng,
      city: 'Pinned Area',
      district: '',
      state: '',
      country: '',
      postalCode: '',
    });
  }

  private extractComponent(components: any[], type: string): string {
    if (!components) return '';
    const comp = components.find((c: any) => c.types?.includes(type));
    return comp ? comp.long_name : '';
  }
}

export const mapService = new DefaultMapService();
