export type PackageCustodyState =
  | 'CREATED'
  | 'PACKED'
  | 'READY_FOR_PICKUP'
  | 'ASSIGNED'
  | 'PICKED_UP'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'FAILED_DELIVERY'
  | 'DAMAGED'
  | 'LOST'
  | 'RETURNED_TO_SHOP'
  | 'DISPUTED'
  | 'ADMIN_RESOLVED';

export type CustodyVerificationMethod =
  | 'SYSTEM_CHECKOUT'
  | 'SHOP_PREP'
  | 'ROUTE_ASSIGNMENT'
  | 'PICKUP_PIN'
  | 'DELIVERY_PIN'
  | 'PARTNER_TRANSIT'
  | 'PARTNER_RELEASE'
  | 'ADMIN_OVERRIDE'
  | 'PIN_REISSUE'
  | 'MIGRATION_007';

export interface PackageItemSummary {
  productId: string;
  name: string;
  quantity: number;
  unit: string;
  weightKg: number;
}

export interface PackageDestinationLocality {
  city: string;
  district: string;
  state: string;
  postalCode: string;
}

export interface PackageLabelData {
  brandName: string;
  packageId: string;
  checkoutCode: string;
  shopOrderCode: string;
  orderNumber: string;
  shopId: string;
  shopName: string;
  sequenceNumber: number;
  totalOrderPackages: number;
  destinationLocality: PackageDestinationLocality;
  custodyState: PackageCustodyState;
  weightKg: number;
  itemCount: number;
  qrPayload: string;
}
