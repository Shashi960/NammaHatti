import { PackageModel } from '@/models/Package';
import { CustodyEventModel } from '@/models/CustodyEvent';
import { OrderModel } from '@/models/Order';
import {
  decryptOtp,
  encryptOtp,
  encryptScopedPin,
  generateAssignmentNonce,
  generateCustodyEventId,
  generateSecureOtp,
  generateUniquePackageCode,
  hashOtp,
  hashScopedPin,
} from './crypto';
import { CustodyVerificationMethod, PackageCustodyState, PackageDestinationLocality } from '@/types/package';

function buildDestinationLocality(loc: any): PackageDestinationLocality {
  return {
    city: String(loc?.city || 'Destination Area'),
    district: String(loc?.district || ''),
    state: String(loc?.state || ''),
    postalCode: String(loc?.postalCode || ''),
  };
}

function summarizeOrderItems(items: any[]) {
  return (Array.isArray(items) ? items : []).map((it: any) => ({
    productId: String(it.productId || ''),
    name: String(it.name || 'Item'),
    quantity: Number(it.quantity) || 1,
    unit: String(it.unit || 'piece'),
    weightKg: Number(it.weightKg) || 0.5,
  }));
}

function calculateOrderWeightKg(items: any[]): number {
  const total = (Array.isArray(items) ? items : []).reduce((sum: number, it: any) => {
    const qty = Math.max(1, Number(it.quantity) || 1);
    const wt = Number(it.weightKg) > 0 ? Number(it.weightKg) : 0.5;
    return sum + qty * wt;
  }, 0);
  return Math.max(0.1, Math.round(total * 100) / 100);
}

export async function recordCustodyEvent(
  params: {
    packageId: string;
    orderId: string;
    orderReference: string;
    checkoutCode?: string;
    previousState: PackageCustodyState | 'NONE';
    newState: PackageCustodyState;
    actorId: string;
    actorRole: string;
    assignmentId?: string;
    verificationMethod: CustodyVerificationMethod;
    reason?: string;
    metadata?: Record<string, any>;
  },
  opt: Record<string, any> = {}
) {
  const [evt] = await CustodyEventModel.create(
    [
      {
        eventId: generateCustodyEventId(),
        packageId: params.packageId,
        orderId: params.orderId,
        orderReference: params.orderReference,
        checkoutCode: params.checkoutCode || '',
        previousState: params.previousState,
        newState: params.newState,
        actorId: params.actorId,
        actorRole: params.actorRole,
        assignmentId: params.assignmentId || '',
        verificationMethod: params.verificationMethod,
        reason: params.reason || '',
        metadata: params.metadata || {},
        timestamp: new Date(),
      },
    ],
    opt
  );
  return evt;
}

/**
 * Creates 1..N physical Package documents + initial CustodyEvents inside an order checkout transaction.
 */
export async function createPackagesForOrder(
  params: {
    orderId: string;
    orderNumber: string;
    checkoutSessionId: string;
    checkoutCode: string;
    shopOrderCode: string;
    shopId: string;
    shopName: string;
    customerId: string;
    deliveryLocation: any;
    items: any[];
    packageCount?: number;
    actorId: string;
    actorRole: string;
    initialState?: PackageCustodyState;
    primaryPin?: string;
    expiresAt?: Date;
  },
  opt: Record<string, any> = {}
) {
  const count = Math.min(20, Math.max(1, Math.round(params.packageCount || 1)));
  const totalWt = calculateOrderWeightKg(params.items);
  const perPkgWt = Math.max(0.1, Math.round((totalWt / count) * 100) / 100);
  const itemsSummary = summarizeOrderItems(params.items);
  const destLocality = buildDestinationLocality(params.deliveryLocation);
  const expiresAt = params.expiresAt || new Date(Date.now() + 72 * 60 * 60 * 1000);
  const custodyState: PackageCustodyState = params.initialState || 'CREATED';

  const createdDocs: any[] = [];
  for (let seq = 1; seq <= count; seq++) {
    const pkgId = generateUniquePackageCode();
    const rawDeliveryPin =
      seq === 1 && params.primaryPin && /^\d{6}$/.test(params.primaryPin)
        ? params.primaryPin
        : generateSecureOtp();

    const [pkg] = await PackageModel.create(
      [
        {
          packageId: pkgId,
          checkoutSessionId: params.checkoutSessionId,
          checkoutCode: params.checkoutCode,
          orderId: params.orderId,
          shopOrderCode: params.shopOrderCode,
          orderNumber: params.orderNumber,
          sequenceNumber: seq,
          totalOrderPackages: count,
          shopId: params.shopId,
          shopName: params.shopName,
          customerId: params.customerId,
          destinationLocality: destLocality,
          weightKg: perPkgWt,
          custodyState,
          itemSummary: seq === 1 ? itemsSummary : itemsSummary.slice(0, 1),
          deliveryPinHash: hashScopedPin('DELIVERY', `${pkgId}:${params.orderId}`, rawDeliveryPin),
          deliveryPinEncrypted: encryptScopedPin('DELIVERY', rawDeliveryPin),
          deliveryPinExpiresAt: expiresAt,
          deliveryPinAttempts: 0,
          deliveryPinMaxAttempts: 5,
          deliveryPinKeyVersion: 1,
        },
      ],
      opt
    );

    await recordCustodyEvent(
      {
        packageId: pkgId,
        orderId: params.orderId,
        orderReference: params.shopOrderCode || params.orderNumber,
        checkoutCode: params.checkoutCode,
        previousState: 'NONE',
        newState: custodyState,
        actorId: params.actorId,
        actorRole: params.actorRole,
        verificationMethod: 'SYSTEM_CHECKOUT',
        reason: `Package ${seq} of ${count} registered`,
      },
      opt
    );

    createdDocs.push(pkg);
  }

  return createdDocs;
}

/**
 * Ensures an Order (including pre-Phase-7 seeded/test orders created directly via OrderModel)
 * has at least one physical Package document & CustodyEvent.
 */
export async function ensurePackagesForOrder(order: any, opt: Record<string, any> = {}) {
  const orderId = order._id.toString();
  const existing = await PackageModel.find({ orderId }, null, opt).sort({ sequenceNumber: 1 });
  if (existing.length > 0) return existing;

  const checkoutCode = order.checkoutCode || `NP-${String(order.orderNumber || orderId).slice(-6).toUpperCase()}`;
  const shopOrderCode = order.shopOrderCode || `${checkoutCode}-01`;
  const existingOtp = order.deliveryOtpEncrypted ? decryptOtp(order.deliveryOtpEncrypted) : null;

  let initialState: PackageCustodyState = 'CREATED';
  if (order.orderStatus === 'READY_FOR_PICKUP' || order.orderStatus === 'ROUTE_MATCHING') {
    initialState = 'READY_FOR_PICKUP';
  } else if (order.orderStatus === 'TRAVELLER_ASSIGNED') {
    initialState = 'ASSIGNED';
  } else if (order.orderStatus === 'PICKED_UP') {
    initialState = 'PICKED_UP';
  } else if (order.orderStatus === 'OUT_FOR_DELIVERY') {
    initialState = 'OUT_FOR_DELIVERY';
  } else if (order.orderStatus === 'DELIVERED' || order.orderStatus === 'COMPLETED') {
    initialState = 'DELIVERED';
  }

  const created = await createPackagesForOrder(
    {
      orderId,
      orderNumber: order.orderNumber,
      checkoutSessionId: order.checkoutSessionId || orderId,
      checkoutCode,
      shopOrderCode,
      shopId: String(order.shopId),
      shopName: String(order.shopName),
      customerId: String(order.customerId),
      deliveryLocation: order.deliveryLocation,
      items: order.items || [],
      packageCount: 1,
      actorId: String(order.customerId || 'SYSTEM'),
      actorRole: 'SYSTEM',
      initialState,
      primaryPin: existingOtp || undefined,
      expiresAt: order.deliveryOtpExpiresAt || new Date(Date.now() + 72 * 3600 * 1000),
    },
    opt
  );

  // Also sync order reference fields safely if missing
  await OrderModel.updateOne(
    { _id: order._id },
    {
      $set: {
        checkoutCode: order.checkoutCode || checkoutCode,
        shopOrderCode: order.shopOrderCode || shopOrderCode,
        packageId: order.packageId || created[0].packageId,
        packageIds: created.map((p) => p.packageId),
        packageCountExpected: created.length,
      },
    },
    opt
  );

  return created;
}

/**
 * Allows a Shop Owner to split an unpicked, unassigned shop order into N physical packages
 * (e.g., Package 1 of 2, Package 2 of 2) before pickup assignment.
 */
export async function splitOrderIntoPackages(
  params: {
    order: any;
    count: number;
    actorId: string;
  },
  opt: Record<string, any> = {}
) {
  const { order, count, actorId } = params;
  if (count < 1 || count > 20) {
    throw new Error('Package count must be between 1 and 20');
  }
  if (order.travellerId || ['TRAVELLER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED'].includes(order.orderStatus)) {
    throw new Error('Cannot change package split after partner assignment, pickup, delivery, or cancellation');
  }

  const orderId = order._id.toString();
  const current = await ensurePackagesForOrder(order, opt);
  if (current.length === count) return current;

  if (current.some((p: any) => !['CREATED', 'PACKED', 'READY_FOR_PICKUP'].includes(p.custodyState))) {
    throw new Error('Packages can only be split before assignment/pickup');
  }

  const targetState: PackageCustodyState =
    current[0]?.custodyState || (order.orderStatus === 'READY_FOR_PICKUP' ? 'READY_FOR_PICKUP' : 'PACKED');

  const totalWt = calculateOrderWeightKg(order.items);
  const perPkgWt = Math.max(0.1, Math.round((totalWt / count) * 100) / 100);
  const itemsSummary = summarizeOrderItems(order.items);
  const destLocality = buildDestinationLocality(order.deliveryLocation);
  const checkoutCode = order.checkoutCode || `NP-${order.orderNumber.slice(-5)}`;
  const shopOrderCode = order.shopOrderCode || `${checkoutCode}-01`;

  if (count < current.length) {
    // Reduce: only remove unlabelled extras cleanly by deleting tail docs above count
    const removeIds = current.slice(count).map((p: any) => p._id);
    await PackageModel.deleteMany({ _id: { $in: removeIds } }, opt);
    const kept = current.slice(0, count);
    for (let i = 0; i < kept.length; i++) {
      kept[i].totalOrderPackages = count;
      kept[i].weightKg = perPkgWt;
      await kept[i].save(opt);
    }
    await OrderModel.updateOne(
      { _id: order._id },
      {
        $set: {
          packageIds: kept.map((p: any) => p.packageId),
          packageId: kept[0].packageId,
          packageCountExpected: count,
        },
      },
      opt
    );
    return kept;
  }

  // Update existing packages' total & weight, then add seq current.length+1..count
  for (const p of current) {
    p.totalOrderPackages = count;
    p.weightKg = perPkgWt;
    await p.save(opt);
  }

  const allPkgs = [...current];
  for (let seq = current.length + 1; seq <= count; seq++) {
    const pkgId = generateUniquePackageCode();
    const rawDelPin = generateSecureOtp();
    const [pkg] = await PackageModel.create(
      [
        {
          packageId: pkgId,
          checkoutSessionId: order.checkoutSessionId || orderId,
          checkoutCode,
          orderId,
          shopOrderCode,
          orderNumber: order.orderNumber,
          sequenceNumber: seq,
          totalOrderPackages: count,
          shopId: String(order.shopId),
          shopName: String(order.shopName),
          customerId: String(order.customerId),
          destinationLocality: destLocality,
          weightKg: perPkgWt,
          custodyState: targetState,
          itemSummary: itemsSummary,
          deliveryPinHash: hashScopedPin('DELIVERY', `${pkgId}:${orderId}`, rawDelPin),
          deliveryPinEncrypted: encryptScopedPin('DELIVERY', rawDelPin),
          deliveryPinExpiresAt: order.deliveryOtpExpiresAt || new Date(Date.now() + 72 * 3600 * 1000),
          deliveryPinAttempts: 0,
          deliveryPinMaxAttempts: 5,
          deliveryPinKeyVersion: 1,
        },
      ],
      opt
    );

    await recordCustodyEvent(
      {
        packageId: pkgId,
        orderId,
        orderReference: shopOrderCode,
        checkoutCode,
        previousState: 'NONE',
        newState: targetState,
        actorId,
        actorRole: 'SHOP',
        verificationMethod: 'SHOP_PREP',
        reason: `Added physical package ${seq} of ${count} during shop preparation`,
      },
      opt
    );

    allPkgs.push(pkg);
  }

  await OrderModel.updateOne(
    { _id: order._id },
    {
      $set: {
        packageIds: allPkgs.map((p: any) => p.packageId),
        packageId: allPkgs[0].packageId,
        packageCountExpected: allPkgs.length,
      },
    },
    opt
  );

  return allPkgs;
}

/**
 * Generates fresh, cryptographically random scoped Pickup PINs for every package of an order
 * when assigned to a verified delivery partner. Always rotates `assignmentNonce`.
 */
export async function assignPickupPinsToOrderPackages(
  params: {
    order: any;
    partnerId: string;
    partnerName: string;
    routePoolId: string;
    travellerTripId?: string;
    expiryHours?: number;
    expiresAt?: Date;
    now?: Date;
  },
  opt: Record<string, any> = {}
) {
  const pkgs = await ensurePackagesForOrder(params.order, opt);
  const now = params.now || new Date();
  const expiresAt =
    params.expiresAt || new Date(now.getTime() + (params.expiryHours || 48) * 3600 * 1000);
  const orderId = params.order._id.toString();

  for (const pkg of pkgs) {
    const prevState = pkg.custodyState;
    const nonce = generateAssignmentNonce();
    const rawPickupPin = generateSecureOtp();

    pkg.assignmentNonce = nonce;
    pkg.assignedPartnerId = params.partnerId;
    pkg.assignedPartnerName = params.partnerName;
    pkg.routePoolId = params.routePoolId;
    pkg.travellerTripId = params.travellerTripId || undefined;
    pkg.pickupPinHash = hashScopedPin('PICKUP', `${pkg.packageId}:${nonce}`, rawPickupPin);
    pkg.pickupPinEncrypted = encryptScopedPin('PICKUP', rawPickupPin);
    pkg.pickupPinExpiresAt = expiresAt;
    pkg.pickupPinAttempts = 0;
    pkg.pickupPinLockedUntil = undefined;
    pkg.pickupPinVerifiedAt = undefined;
    pkg.custodyState = 'ASSIGNED';
    pkg.assignedAt = now;
    await pkg.save(opt);

    await recordCustodyEvent(
      {
        packageId: pkg.packageId,
        orderId,
        orderReference: pkg.shopOrderCode || pkg.orderNumber,
        checkoutCode: pkg.checkoutCode,
        previousState: prevState,
        newState: 'ASSIGNED',
        actorId: params.partnerId,
        actorRole: 'TRAVELLER',
        assignmentId: params.routePoolId,
        verificationMethod: 'ROUTE_ASSIGNMENT',
        reason: `Assigned to verified partner ${params.partnerName}; scoped Pickup PIN issued`,
      },
      opt
    );
  }

  return pkgs;
}

/**
 * Invalidates active Pickup PINs when an assignment is released or cancelled prior to pickup.
 */
export async function invalidateOrderPickupPins(
  params: {
    orderId: string;
    actorId: string;
    actorRole: string;
    reason: string;
  },
  opt: Record<string, any> = {}
) {
  const pkgs = await PackageModel.find(
    { orderId: params.orderId, custodyState: 'ASSIGNED' },
    null,
    opt
  );
  for (const pkg of pkgs) {
    const prevAssignment = pkg.routePoolId || pkg.assignmentNonce || '';
    pkg.custodyState = 'READY_FOR_PICKUP';
    pkg.assignedPartnerId = undefined;
    pkg.assignedPartnerName = undefined;
    pkg.routePoolId = undefined;
    pkg.travellerTripId = undefined;
    pkg.assignmentNonce = undefined;
    pkg.pickupPinHash = undefined;
    pkg.pickupPinEncrypted = undefined;
    pkg.pickupPinExpiresAt = undefined;
    pkg.pickupPinAttempts = 0;
    pkg.pickupPinLockedUntil = undefined;
    pkg.pickupPinVerifiedAt = undefined;
    await pkg.save(opt);

    await recordCustodyEvent(
      {
        packageId: pkg.packageId,
        orderId: params.orderId,
        orderReference: pkg.shopOrderCode || pkg.orderNumber,
        checkoutCode: pkg.checkoutCode,
        previousState: 'ASSIGNED',
        newState: 'READY_FOR_PICKUP',
        actorId: params.actorId,
        actorRole: params.actorRole,
        assignmentId: prevAssignment,
        verificationMethod: 'PARTNER_RELEASE',
        reason: params.reason,
      },
      opt
    );
  }
}

/**
 * Reissues a synced 6-digit Delivery PIN on both Package and legacy Order fields (used by Admin PIN_REISSUE).
 */
export async function reissuePackageDeliveryPin(
  pkg: any,
  actor: { id: string; role: string; reason: string },
  opt: Record<string, any> = {}
) {
  const freshPin = generateSecureOtp();
  const expiresAt = new Date(Date.now() + 72 * 3600 * 1000);

  pkg.deliveryPinHash = hashScopedPin('DELIVERY', `${pkg.packageId}:${pkg.orderId}`, freshPin);
  pkg.deliveryPinEncrypted = encryptScopedPin('DELIVERY', freshPin);
  pkg.deliveryPinExpiresAt = expiresAt;
  pkg.deliveryPinAttempts = 0;
  pkg.deliveryPinLockedUntil = undefined;
  pkg.deliveryPinVerifiedAt = undefined;
  await pkg.save(opt);

  if (pkg.sequenceNumber === 1) {
    await OrderModel.updateOne(
      { _id: pkg.orderId },
      {
        $set: {
          deliveryOtpHash: hashOtp(pkg.orderId, freshPin),
          deliveryOtpEncrypted: encryptOtp(freshPin),
          deliveryOtpExpiresAt: expiresAt,
          otpAttempts: 0,
        },
        $unset: { otpVerifiedAt: '', deliveryOtp: '' },
      },
      opt
    );
  }

  await recordCustodyEvent(
    {
      packageId: pkg.packageId,
      orderId: pkg.orderId,
      orderReference: pkg.shopOrderCode || pkg.orderNumber,
      checkoutCode: pkg.checkoutCode,
      previousState: pkg.custodyState,
      newState: pkg.custodyState,
      actorId: actor.id,
      actorRole: actor.role,
      verificationMethod: 'PIN_REISSUE',
      reason: actor.reason,
    },
    opt
  );
}
