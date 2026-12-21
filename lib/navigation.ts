/**
 * Coordinate-based navigation & map deep-link utilities.
 * Never hard-codes towns, cities, or routes, and preserves pre-assignment customer privacy.
 */

export type NavigationTravelMode = 'driving' | 'two-wheeler' | 'bicycling' | 'walking';

export function isValidCoordPair(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function mapVehicleTypeToGoogleMode(vehicleType?: string): NavigationTravelMode {
  switch (String(vehicleType || '').toUpperCase()) {
    case 'WALKING':
      return 'walking';
    case 'BICYCLE':
      return 'bicycling';
    case 'TWO_WHEELER':
      return 'two-wheeler';
    default:
      return 'driving';
  }
}

export function buildGoogleMapsPlaceUrl(lat: unknown, lng: unknown): string | null {
  if (!isValidCoordPair(lat, lng)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function buildGoogleMapsNavigationUrl(
  destLat: unknown,
  destLng: unknown,
  vehicleType?: string
): string | null {
  if (!isValidCoordPair(destLat, destLng)) return null;
  const mode = mapVehicleTypeToGoogleMode(vehicleType);
  const googleMode = mode === 'two-wheeler' ? 'driving' : mode;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${destLat},${destLng}`
  )}&travelmode=${encodeURIComponent(googleMode)}`;
}

export function buildGoogleMapsMultiStopUrl(
  origin: { latitude?: number; longitude?: number } | null | undefined,
  waypoints: Array<{ latitude?: number; longitude?: number }>,
  destination: { latitude?: number; longitude?: number } | null | undefined,
  vehicleType?: string
): string | null {
  if (
    !origin ||
    !destination ||
    !isValidCoordPair(origin.latitude, origin.longitude) ||
    !isValidCoordPair(destination.latitude, destination.longitude)
  ) {
    return buildGoogleMapsNavigationUrl(destination?.latitude, destination?.longitude, vehicleType);
  }
  const validWaypoints = waypoints
    .filter((w) => isValidCoordPair(w.latitude, w.longitude))
    .slice(0, 9)
    .map((w) => `${w.latitude},${w.longitude}`);

  const googleMode =
    mapVehicleTypeToGoogleMode(vehicleType) === 'two-wheeler'
      ? 'driving'
      : mapVehicleTypeToGoogleMode(vehicleType);

  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.latitude},${origin.longitude}`,
    destination: `${destination.latitude},${destination.longitude}`,
    travelmode: googleMode,
  });
  if (validWaypoints.length > 0) {
    params.set('waypoints', validWaypoints.join('|'));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Quantizes exact coordinates to an approximate ~1.1 km grid before assignment
 * so unassigned orders never reveal a customer's house coordinates or street.
 */
export function quantizeApproximateCoord(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.round(val * 100) / 100;
}
