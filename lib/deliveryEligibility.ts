import { isStorePubliclyOrderable } from './shopVerification';

export type DeliveryEligibilityCode =
  | 'OUT_OF_STOCK'
  | 'UNAVAILABLE'
  | 'LOCATION_REQUIRED'
  | 'REQUIRES_ROUTE_CONFIRMATION';

export interface ProductDeliveryEligibility {
  code: DeliveryEligibilityCode;
  label: string;
  detail: string;
  canAddToCart: boolean;
  distanceIsEstimate: boolean;
  promisedEta: null;
}

/**
 * Separates customer product discovery from delivery feasibility.
 * Never fabricates partner availability, arrival times (promisedEta is always null in Phase 5),
 * or road distances when only straight-line estimates exist.
 */
export function evaluateProductDeliveryEligibility(input: {
  product: {
    availability?: string;
    stock?: number;
    isArchived?: boolean;
  } | null | undefined;
  shop: {
    verificationStatus?: string;
    minOrderAmount?: number;
  } | null | undefined;
  hasCoordinates: boolean;
  distanceKm?: number | null;
  nearbyRadiusKm?: number;
}): ProductDeliveryEligibility {
  const { product, shop, hasCoordinates, distanceKm, nearbyRadiusKm = 15 } = input;

  if (!shop || !isStorePubliclyOrderable(shop) || !product || product.isArchived) {
    return {
      code: 'UNAVAILABLE',
      label: 'Currently unavailable',
      detail: 'This listing or store is not currently active for public orders.',
      canAddToCart: false,
      distanceIsEstimate: false,
      promisedEta: null,
    };
  }

  if (product.availability === 'UNAVAILABLE') {
    return {
      code: 'UNAVAILABLE',
      label: 'Currently unavailable',
      detail: 'Temporarily marked unavailable by the merchant.',
      canAddToCart: false,
      distanceIsEstimate: hasCoordinates && typeof distanceKm === 'number',
      promisedEta: null,
    };
  }

  if (product.availability === 'OUT_OF_STOCK' || Number(product.stock || 0) <= 0) {
    return {
      code: 'OUT_OF_STOCK',
      label: 'Out of stock',
      detail: 'This item currently has zero remaining inventory.',
      canAddToCart: false,
      distanceIsEstimate: hasCoordinates && typeof distanceKm === 'number',
      promisedEta: null,
    };
  }

  if (!hasCoordinates || distanceKm === null || distanceKm === undefined || !Number.isFinite(distanceKm)) {
    return {
      code: 'LOCATION_REQUIRED',
      label: 'Delivery availability requires location',
      detail:
        'Select or enable your delivery location to see estimated shop distance; route feasibility is verified at checkout.',
      canAddToCart: true,
      distanceIsEstimate: false,
      promisedEta: null,
    };
  }

  const rounded = distanceKm.toFixed(1);
  if (distanceKm <= nearbyRadiusKm) {
    return {
      code: 'REQUIRES_ROUTE_CONFIRMATION',
      label: 'Available for ordering — delivery availability requires confirmation',
      detail: `Store is ~${rounded} km away (straight-line estimate). Fulfilment depends on commuter route matching after checkout.`,
      canAddToCart: true,
      distanceIsEstimate: true,
      promisedEta: null,
    };
  }

  return {
    code: 'REQUIRES_ROUTE_CONFIRMATION',
    label: 'Delivery availability requires confirmation (distant store)',
    detail: `Store is ~${rounded} km away (straight-line estimate, beyond your nearby discovery filter). Checkout validates feasibility and compatible route availability.`,
    canAddToCart: true,
    distanceIsEstimate: true,
    promisedEta: null,
  };
}
