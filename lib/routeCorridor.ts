import { haversineDistanceKm } from '@/services/MapService';
import { isStorePubliclyOrderable } from '@/lib/shopVerification';
import { isValidCoordPair } from '@/lib/navigation';

export interface RouteLatLng {
  lat: number;
  lng: number;
}

export interface CorridorGeometry {
  points: RouteLatLng[];
  distanceKm: number;
  durationMinutes: number | null;
  isEstimate: boolean;
  geometryType: 'GOOGLE_DIRECTIONS' | 'STRAIGHT_LINE_FALLBACK';
}

export interface OrderCapacityAnalysis {
  valid: boolean;
  packageCount: number;
  weightKg: number;
  missingWeightItems: string[];
}

export function analyzeOrderCapacity(order: any): OrderCapacityAnalysis {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) {
    return { valid: false, packageCount: 0, weightKg: 0, missingWeightItems: ['No order items'] };
  }

  let packageCount = 0;
  let weightKg = 0;
  const missingWeightItems: string[] = [];

  for (const item of items) {
    const qty = Number(item?.quantity);
    const w = Number(item?.weightKg);
    if (!Number.isFinite(qty) || qty <= 0) {
      missingWeightItems.push(`${item?.name || 'Item'} (invalid quantity)`);
      continue;
    }
    if (!Number.isFinite(w) || w <= 0) {
      missingWeightItems.push(`${item?.name || 'Item'} (missing item weight)`);
      continue;
    }
    packageCount += qty;
    weightKg += qty * w;
  }

  const expectedBoxes = Math.max(
    Number(order?.packageCountExpected) || 0,
    Array.isArray(order?.packageIds) ? order.packageIds.length : 0
  );
  const finalPackageCount = Math.max(packageCount, expectedBoxes);

  return {
    valid: missingWeightItems.length === 0 && finalPackageCount > 0 && weightKg > 0,
    packageCount: finalPackageCount,
    weightKg: Math.round(weightKg * 100) / 100,
    missingWeightItems,
  };
}

/**
 * Computes lateral distance (km) and along-route progression (0..1+) of a point onto a polyline corridor.
 */
export function projectPointOntoCorridor(
  point: RouteLatLng,
  routePoints: RouteLatLng[]
): {
  lateralDistanceKm: number;
  progressFraction: number;
  projectedPoint: RouteLatLng;
} {
  if (routePoints.length < 2) {
    const p = routePoints[0] || point;
    return {
      lateralDistanceKm: haversineDistanceKm(point.lat, point.lng, p.lat, p.lng),
      progressFraction: 0,
      projectedPoint: p,
    };
  }

  // Cumulative straight distances along segments
  const cumKm: number[] = [0];
  for (let i = 1; i < routePoints.length; i++) {
    const segLen = haversineDistanceKm(
      routePoints[i - 1].lat,
      routePoints[i - 1].lng,
      routePoints[i].lat,
      routePoints[i].lng
    );
    cumKm.push(cumKm[i - 1] + segLen);
  }
  const totalKm = cumKm[cumKm.length - 1];

  let bestLateral = Infinity;
  let bestProgress = 0;
  let bestProj = routePoints[0];

  for (let i = 0; i < routePoints.length - 1; i++) {
    const a = routePoints[i];
    const b = routePoints[i + 1];
    const refLatRad = (((a.lat + b.lat) / 2) * Math.PI) / 180;
    const kmPerDegLat = 111.32;
    const kmPerDegLng = Math.max(0.01, 111.32 * Math.cos(refLatRad));

    const ax = a.lng * kmPerDegLng;
    const ay = a.lat * kmPerDegLat;
    const bx = b.lng * kmPerDegLng;
    const by = b.lat * kmPerDegLat;
    const px = point.lng * kmPerDegLng;
    const py = point.lat * kmPerDegLat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;

    const tRaw = abLenSq > 1e-8 ? ((px - ax) * abx + (py - ay) * aby) / abLenSq : 0;
    const tClamped = Math.max(0, Math.min(1, tRaw));
    const projLat = a.lat + tClamped * (b.lat - a.lat);
    const projLng = a.lng + tClamped * (b.lng - a.lng);
    const distKm = haversineDistanceKm(point.lat, point.lng, projLat, projLng);

    if (distKm < bestLateral) {
      bestLateral = distKm;
      bestProj = { lat: projLat, lng: projLng };
      if (totalKm > 1e-4) {
        const segLen = cumKm[i + 1] - cumKm[i];
        bestProgress = (cumKm[i] + tRaw * segLen) / totalKm;
      } else {
        bestProgress = 0;
      }
    }
  }

  return {
    lateralDistanceKm: Math.round(bestLateral * 100) / 100,
    progressFraction: bestProgress,
    projectedPoint: bestProj,
  };
}

function parseTimeToMinutes(hhmm: string | undefined | null): number | null {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function parseTripDateTime(dateStr: string, timeStr: string): Date | null {
  if (!dateStr || !timeStr) return null;
  const d = new Date(`${dateStr.trim()}T${timeStr.trim()}:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isShopHoursCompatible(
  shop: { openingTime?: string; closingTime?: string } | null | undefined,
  departureTime: string,
  arrivalTime: string
): { compatible: boolean; reason: string } {
  const openMin = parseTimeToMinutes(shop?.openingTime);
  const closeMin = parseTimeToMinutes(shop?.closingTime);
  const depMin = parseTimeToMinutes(departureTime);
  const arrMin = parseTimeToMinutes(arrivalTime);

  if (openMin === null || closeMin === null || depMin === null || arrMin === null) {
    return { compatible: true, reason: 'Operating hours assumed open (partial schedule metadata)' };
  }

  // Handle overnight shifts vs standard day shifts cleanly
  const tripEnd = arrMin >= depMin ? arrMin : arrMin + 24 * 60;
  const shopEnd = closeMin > openMin ? closeMin : closeMin + 24 * 60;

  const overlaps = Math.max(depMin, openMin) <= Math.min(tripEnd, shopEnd);
  if (!overlaps) {
    return {
      compatible: false,
      reason: `Shop operating hours (${shop?.openingTime}–${shop?.closingTime}) do not overlap trip window (${departureTime}–${arrivalTime})`,
    };
  }
  return {
    compatible: true,
    reason: `Open during trip window (${shop?.openingTime}–${shop?.closingTime})`,
  };
}

/**
 * Generates a coordinate + postal composite key so unrelated places with similar city names
 * never merge into a single destination group.
 */
export function buildDestinationLocalityKey(location: any): {
  key: string;
  label: string;
} {
  const lat = Number(location?.latitude);
  const lng = Number(location?.longitude);
  const city = String(location?.city || 'Destination Area').trim();
  const district = String(location?.district || '').trim();
  const postal = String(location?.postalCode || '').trim();

  // ~2.5 km grid bucket ensures distant areas sharing a town name do not collapse
  const latBucket = Number.isFinite(lat) ? (Math.round(lat * 40) / 40).toFixed(3) : '0';
  const lngBucket = Number.isFinite(lng) ? (Math.round(lng * 40) / 40).toFixed(3) : '0';
  const cleanPostal = postal && postal !== '000000' ? postal : '';
  const slugCity = city.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'area';

  const key = `${slugCity}:${cleanPostal || 'nopost'}:${latBucket}_${lngBucket}`;
  const parts = [city, district, cleanPostal].filter(Boolean);
  return {
    key,
    label: parts.join(' · ') || 'Destination Area',
  };
}

export interface CorridorOrderEvaluation {
  matched: boolean;
  reasons: string[];
  pickupDistanceFromOriginKm: number;
  pickupDetourFromCorridorKm: number;
  incrementalDetourKm: number;
  deliveryLocalityDistanceKm: number;
  pickupProgress: number;
  deliveryProgress: number;
  packageCount: number;
  weightKg: number;
  missingCapacityInfo: boolean;
  routeIsEstimate: boolean;
}

export function evaluateOrderCorridorCompatibility(input: {
  trip: {
    origin: { latitude: number; longitude: number };
    destination: { latitude: number; longitude: number };
    travelDate: string;
    departureTime: string;
    estimatedArrivalTime: string;
    maxDetourKm?: number;
    maxPackageCapacity: number;
    currentPackageCount?: number;
    maxWeightKg: number;
    currentWeightKg?: number;
  };
  corridor: CorridorGeometry;
  locality: {
    centroid: { latitude: number; longitude: number };
    radiusKm: number;
  };
  partnerMaxRadiusKm: number;
  matchRadiusKm: number;
  order: any;
  shop: any;
  now?: Date;
  remainingPackagesOverride?: number;
  remainingWeightOverride?: number;
}): CorridorOrderEvaluation {
  const { trip, corridor, locality, order, shop } = input;
  const now = input.now || new Date();
  const reasons: string[] = [];
  let matched = true;

  const maxDetourKm = Math.max(0.5, Number(trip.maxDetourKm ?? 5));
  const partnerRadiusKm = Math.min(locality.radiusKm || 5, input.partnerMaxRadiusKm || 7);

  // 1. Shop verification status check
  if (!shop || !isStorePubliclyOrderable(shop)) {
    matched = false;
    reasons.push('Selling shop is not currently verified or active');
  }

  // 2. Order state readiness check (must be unassigned and READY_FOR_PICKUP or ROUTE_MATCHING)
  if (order.travellerId) {
    matched = false;
    reasons.push('Order is already assigned to a delivery partner');
  }
  if (!['READY_FOR_PICKUP', 'ROUTE_MATCHING'].includes(order.orderStatus)) {
    matched = false;
    reasons.push(`Order is in "${order.orderStatus}" status and not ready for pickup collection`);
  }

  // 3. Validate coordinates
  const shopLat = order.shopLocation?.latitude;
  const shopLng = order.shopLocation?.longitude;
  const delLat = order.deliveryLocation?.latitude;
  const delLng = order.deliveryLocation?.longitude;
  if (!isValidCoordPair(shopLat, shopLng) || !isValidCoordPair(delLat, delLng)) {
    return {
      matched: false,
      reasons: ['Missing valid pickup or delivery coordinates'],
      pickupDistanceFromOriginKm: 0,
      pickupDetourFromCorridorKm: 0,
      incrementalDetourKm: 0,
      deliveryLocalityDistanceKm: 0,
      pickupProgress: 0,
      deliveryProgress: 0,
      packageCount: 0,
      weightKg: 0,
      missingCapacityInfo: true,
      routeIsEstimate: corridor.isEstimate,
    };
  }

  // 4. Expiry & Delivery deadline checks
  if (order.deliveryDeadlineAt) {
    const deadlineDate = new Date(order.deliveryDeadlineAt);
    if (Number.isNaN(deadlineDate.getTime()) || deadlineDate.getTime() <= now.getTime()) {
      matched = false;
      reasons.push('Order delivery deadline has expired');
    } else {
      const tripArrivalDate = parseTripDateTime(trip.travelDate, trip.estimatedArrivalTime);
      if (tripArrivalDate && tripArrivalDate.getTime() > deadlineDate.getTime()) {
        matched = false;
        reasons.push(
          `Estimated trip arrival (${trip.travelDate} ${trip.estimatedArrivalTime}) is after delivery deadline (${deadlineDate.toISOString().slice(0, 16)})`
        );
      }
    }
  }

  // 5. Shop operating hours check
  const hoursCheck = isShopHoursCompatible(shop, trip.departureTime, trip.estimatedArrivalTime);
  if (!hoursCheck.compatible) {
    matched = false;
  }
  reasons.push(hoursCheck.reason);

  // 6. Approved residential locality rule (destination must lie within partner verified locality radius; pickup shop can be outside!)
  const localityDistKm = haversineDistanceKm(
    locality.centroid.latitude,
    locality.centroid.longitude,
    delLat,
    delLng
  );
  if (localityDistKm > partnerRadiusKm) {
    matched = false;
    reasons.push(
      `Customer destination (~${localityDistKm.toFixed(1)} km est.) is outside verified residential locality radius (${partnerRadiusKm} km)`
    );
  } else {
    reasons.push(
      `Customer destination within approved locality (~${localityDistKm.toFixed(1)} km est. <= ${partnerRadiusKm} km)`
    );
  }

  // 7. Route corridor geometry, pickup-before-delivery progression, travel direction & detour check
  const pickupProj = projectPointOntoCorridor({ lat: shopLat, lng: shopLng }, corridor.points);
  const deliveryProj = projectPointOntoCorridor({ lat: delLat, lng: delLng }, corridor.points);

  const pickupFromOriginKm = haversineDistanceKm(
    trip.origin.latitude,
    trip.origin.longitude,
    shopLat,
    shopLng
  );
  const deliveryToDestKm = haversineDistanceKm(
    trip.destination.latitude,
    trip.destination.longitude,
    delLat,
    delLng
  );
  const pickupToDeliveryKm = haversineDistanceKm(shopLat, shopLng, delLat, delLng);

  const directCorridorKm = Math.max(
    corridor.distanceKm,
    haversineDistanceKm(
      trip.origin.latitude,
      trip.origin.longitude,
      trip.destination.latitude,
      trip.destination.longitude
    )
  );

  const detouredPathKm = pickupFromOriginKm + pickupToDeliveryKm + deliveryToDestKm;
  const incrementalDetourKm = Math.max(0, Math.round((detouredPathKm - directCorridorKm) * 100) / 100);

  // Lateral pickup distance from corridor
  if (pickupProj.lateralDistanceKm > maxDetourKm) {
    matched = false;
    reasons.push(
      `Pickup shop is ~${pickupProj.lateralDistanceKm.toFixed(1)} km off trip corridor (max detour ${maxDetourKm} km)`
    );
  } else {
    reasons.push(
      `Pickup shop lies along corridor (~${pickupProj.lateralDistanceKm.toFixed(1)} km lateral est.)`
    );
  }

  // Delivery compatibility with corridor endpoint / segment
  const destGateKm = Math.max(input.matchRadiusKm || 5, maxDetourKm);
  if (deliveryToDestKm > destGateKm && deliveryProj.lateralDistanceKm > maxDetourKm) {
    matched = false;
    reasons.push(
      `Customer destination (~${deliveryToDestKm.toFixed(1)} km from trip end) is too far off corridor`
    );
  }

  // Travel direction dot product & pickup-before-delivery feasibility
  const refLatRad = ((trip.origin.latitude + trip.destination.latitude) / 2) * (Math.PI / 180);
  const kmLng = Math.max(0.01, 111.32 * Math.cos(refLatRad));
  const tripVecX = (trip.destination.longitude - trip.origin.longitude) * kmLng;
  const tripVecY = (trip.destination.latitude - trip.origin.latitude) * 111.32;
  const ordVecX = (delLng - shopLng) * kmLng;
  const ordVecY = (delLat - shopLat) * 111.32;

  const tripMag = Math.hypot(tripVecX, tripVecY);
  const ordMag = Math.hypot(ordVecX, ordVecY);
  if (tripMag > 0.25 && ordMag > 0.25) {
    const cosAngle = (tripVecX * ordVecX + tripVecY * ordVecY) / (tripMag * ordMag);
    if (cosAngle < 0) {
      matched = false;
      reasons.push('Order pickup-to-delivery direction moves opposite to your declared travel direction');
    }
  }

  if (deliveryProj.progressFraction < pickupProj.progressFraction - 0.08) {
    matched = false;
    reasons.push('Pickup shop appears further down-route than delivery drop-off (violates pickup-before-delivery feasibility)');
  }

  if (incrementalDetourKm > maxDetourKm + Math.max(0, deliveryToDestKm * 0.25)) {
    matched = false;
    reasons.push(
      `Incremental route detour (~${incrementalDetourKm.toFixed(1)} km est.) exceeds maximum allowed detour (${maxDetourKm} km)`
    );
  }

  // 8. Package count, weight & missing capacity validation (NEVER assume 0 weight!)
  const cap = analyzeOrderCapacity(order);
  const remainingPkgs =
    input.remainingPackagesOverride !== undefined
      ? input.remainingPackagesOverride
      : Math.max(0, (trip.maxPackageCapacity || 0) - (trip.currentPackageCount || 0));
  const remainingWt =
    input.remainingWeightOverride !== undefined
      ? input.remainingWeightOverride
      : Math.max(0, (trip.maxWeightKg || 0) - (trip.currentWeightKg || 0));

  if (!cap.valid) {
    matched = false;
    reasons.push(
      `Requires clarification — missing valid capacity data: ${cap.missingWeightItems.join(', ')}`
    );
  } else {
    if (cap.packageCount > remainingPkgs) {
      matched = false;
      reasons.push(
        `Order needs ${cap.packageCount} package slots, exceeding remaining trip capacity (${remainingPkgs})`
      );
    }
    if (cap.weightKg > remainingWt + 0.001) {
      matched = false;
      reasons.push(
        `Order weight (${cap.weightKg.toFixed(2)} kg) exceeds remaining weight capacity (${remainingWt.toFixed(2)} kg)`
      );
    }
  }

  return {
    matched,
    reasons,
    pickupDistanceFromOriginKm: Math.round(pickupFromOriginKm * 100) / 100,
    pickupDetourFromCorridorKm: pickupProj.lateralDistanceKm,
    incrementalDetourKm,
    deliveryLocalityDistanceKm: localityDistKm,
    pickupProgress: Math.round(pickupProj.progressFraction * 1000) / 1000,
    deliveryProgress: Math.round(deliveryProj.progressFraction * 1000) / 1000,
    packageCount: cap.packageCount,
    weightKg: cap.weightKg,
    missingCapacityInfo: !cap.valid,
    routeIsEstimate: corridor.isEstimate,
  };
}
