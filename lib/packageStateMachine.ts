import { PackageCustodyState } from '@/types/package';
import { OrderStatus } from '@/types/order';

export const VALID_PACKAGE_TRANSITIONS: Record<PackageCustodyState, PackageCustodyState[]> = {
  CREATED: ['PACKED', 'READY_FOR_PICKUP', 'RETURNED_TO_SHOP', 'ADMIN_RESOLVED'],
  PACKED: ['READY_FOR_PICKUP', 'RETURNED_TO_SHOP', 'ADMIN_RESOLVED'],
  READY_FOR_PICKUP: ['ASSIGNED', 'RETURNED_TO_SHOP', 'ADMIN_RESOLVED'],
  ASSIGNED: ['PICKED_UP', 'READY_FOR_PICKUP', 'DAMAGED', 'LOST', 'DISPUTED', 'ADMIN_RESOLVED'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_DELIVERY', 'DAMAGED', 'LOST', 'RETURNED_TO_SHOP', 'DISPUTED', 'ADMIN_RESOLVED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED_DELIVERY', 'DAMAGED', 'LOST', 'RETURNED_TO_SHOP', 'DISPUTED', 'ADMIN_RESOLVED'],
  DELIVERED: ['DISPUTED', 'ADMIN_RESOLVED'],
  FAILED_DELIVERY: ['OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED_TO_SHOP', 'LOST', 'DISPUTED', 'ADMIN_RESOLVED'],
  DAMAGED: ['RETURNED_TO_SHOP', 'DISPUTED', 'ADMIN_RESOLVED'],
  LOST: ['DISPUTED', 'ADMIN_RESOLVED'],
  RETURNED_TO_SHOP: ['ADMIN_RESOLVED'],
  DISPUTED: ['ADMIN_RESOLVED', 'RETURNED_TO_SHOP', 'DELIVERED'],
  ADMIN_RESOLVED: [],
};

export function canTransitionPackage(
  current: PackageCustodyState,
  next: PackageCustodyState
): boolean {
  if (current === next) return true;
  const allowed = VALID_PACKAGE_TRANSITIONS[current] || [];
  return allowed.includes(next);
}

export function validatePackageTransition(
  current: PackageCustodyState,
  next: PackageCustodyState
): void {
  if (!canTransitionPackage(current, next)) {
    throw new Error(`Invalid package custody transition from "${current}" to "${next}"`);
  }
}

export const PACKAGE_STATE_LABELS: Record<PackageCustodyState, string> = {
  CREATED: 'Order Created',
  PACKED: 'Packed by Shop',
  READY_FOR_PICKUP: 'Ready for Pickup',
  ASSIGNED: 'Partner Assigned',
  PICKED_UP: 'Picked Up (PIN Verified)',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERED: 'Delivered (PIN Verified)',
  FAILED_DELIVERY: 'Delivery Attempt Failed',
  DAMAGED: 'Reported Damaged',
  LOST: 'Reported Lost',
  RETURNED_TO_SHOP: 'Returned to Shop',
  DISPUTED: 'Custody Disputed',
  ADMIN_RESOLVED: 'Admin Resolved',
};

export const RESOLVED_PACKAGE_STATES: PackageCustodyState[] = [
  'DELIVERED',
  'RETURNED_TO_SHOP',
  'ADMIN_RESOLVED',
];

/**
 * Multi-package order rollup rule:
 * An order with multiple packages is NEVER marked DELIVERED until ALL required packages
 * are delivered or formally resolved.
 */
export function deriveOrderRollupFromPackages(
  packageStates: PackageCustodyState[]
): {
  allDeliveredOrResolved: boolean;
  anyDisputedOrException: boolean;
  allPickedUpOrFurther: boolean;
  suggestedOrderStatus: OrderStatus | null;
} {
  if (packageStates.length === 0) {
    return {
      allDeliveredOrResolved: false,
      anyDisputedOrException: false,
      allPickedUpOrFurther: false,
      suggestedOrderStatus: null,
    };
  }

  const allDeliveredOrResolved = packageStates.every((s) => RESOLVED_PACKAGE_STATES.includes(s));
  const allDelivered = packageStates.every((s) => s === 'DELIVERED');
  const allReturned = packageStates.every((s) => s === 'RETURNED_TO_SHOP');
  const anyException = packageStates.some((s) =>
    ['DAMAGED', 'LOST', 'FAILED_DELIVERY', 'DISPUTED'].includes(s)
  );
  const allPickedUpOrFurther = packageStates.every((s) =>
    ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_DELIVERY', 'DAMAGED', 'LOST', 'RETURNED_TO_SHOP', 'DISPUTED', 'ADMIN_RESOLVED'].includes(s)
  );

  let suggestedOrderStatus: OrderStatus | null = null;
  if (allDeliveredOrResolved) {
    if (allReturned) {
      suggestedOrderStatus = 'CANCELLED';
    } else if (allDelivered) {
      suggestedOrderStatus = 'DELIVERED';
    } else {
      suggestedOrderStatus = 'DISPUTED';
    }
  } else if (anyException) {
    suggestedOrderStatus = 'DISPUTED';
  } else if (packageStates.some((s) => s === 'OUT_FOR_DELIVERY') && allPickedUpOrFurther) {
    suggestedOrderStatus = 'OUT_FOR_DELIVERY';
  } else if (allPickedUpOrFurther) {
    suggestedOrderStatus = 'PICKED_UP';
  }

  return {
    allDeliveredOrResolved,
    anyDisputedOrException: anyException,
    allPickedUpOrFurther,
    suggestedOrderStatus,
  };
}
