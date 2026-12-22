/**
 * WayBasket Migration 007 — Legacy Plaintext Delivery OTP Purge & Package Custody Backfill.
 *
 * Defaults to DRY_RUN (zero writes). Pass `--apply` to execute migrations.
 * - NEVER logs or prints raw plaintext OTPs or decrypted PINs.
 * - Scrubs all legacy plaintext `deliveryOtp` fields from orders:
 *   * Historical/terminal orders (`DELIVERED`, `COMPLETED`, `CANCELLED`, `FAILED`, `REFUNDED`): unsets plaintext `deliveryOtp`.
 *   * Active legacy orders still carrying plaintext `deliveryOtp` without `deliveryOtpHash`: converts to
 *     keyed HMAC `deliveryOtpHash` + AES-256-GCM `deliveryOtpEncrypted` and unsets plaintext `deliveryOtp`.
 * - Backfills `checkoutCode` (WB-XXXXX) on CheckoutSession & Order records and `shopOrderCode` on Orders.
 * - Backfills initial `Package` + `CustodyEvent` (verificationMethod: 'MIGRATION_007') for historical Orders.
 */
import mongoose from 'mongoose';
import crypto from 'crypto';
import {
  allocateUniqueCheckoutReference,
  encryptOtp,
  encryptScopedPin,
  generateCustodyEventId,
  generateSecureOtp,
  generateUniquePackageCode,
  hashOtp,
  hashScopedPin,
} from '../../lib/crypto';
import { PackageCustodyState } from '../../types/package';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/localmesh';

function parseArg(prefix: string, fallback: string): string {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

function mapLegacyOrderToPackageState(orderStatus?: string): PackageCustodyState {
  switch (orderStatus) {
    case 'PREPARING':
    case 'SHOP_CONFIRMED':
      return 'PACKED';
    case 'READY_FOR_PICKUP':
    case 'ROUTE_MATCHING':
      return 'READY_FOR_PICKUP';
    case 'TRAVELLER_ASSIGNED':
      return 'ASSIGNED';
    case 'PICKED_UP':
      return 'PICKED_UP';
    case 'OUT_FOR_DELIVERY':
      return 'OUT_FOR_DELIVERY';
    case 'DELIVERED':
    case 'COMPLETED':
      return 'DELIVERED';
    case 'FAILED':
      return 'FAILED_DELIVERY';
    case 'CANCELLED':
    case 'REFUNDED':
      return 'RETURNED_TO_SHOP';
    case 'DISPUTED':
      return 'DISPUTED';
    default:
      return 'CREATED';
  }
}

async function ensureIndexIfMissing(
  col: {
    indexes: () => Promise<any[]>;
    createIndex: (spec: Record<string, any>, options?: Record<string, any>) => Promise<any>;
  },
  spec: Record<string, any>,
  options: Record<string, any> & { name: string },
  apply: boolean
): Promise<boolean> {
  const existing = await col.indexes().catch(() => []);
  const specStr = JSON.stringify(spec);
  const found = existing.some(
    (idx: any) => idx.name === options.name || JSON.stringify(idx.key) === specStr
  );
  if (found) return false;
  if (apply) {
    await col.createIndex(spec, options);
  }
  return true;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const sessionsColName = parseArg('--sessions-col=', 'checkoutsessions');
  const ordersColName = parseArg('--orders-col=', 'orders');
  const packagesColName = parseArg('--packages-col=', 'packages');
  const eventsColName = parseArg('--events-col=', 'custodyevents');

  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db!;

  const sessionsCol = db.collection(sessionsColName);
  const ordersCol = db.collection(ordersColName);
  const packagesCol = db.collection(packagesColName);
  const eventsCol = db.collection(eventsColName);

  let proposedOtpPurges = 0;
  let purgedOtps = 0;
  let proposedSessions = 0;
  let modifiedSessions = 0;
  let proposedOrderRefs = 0;
  let modifiedOrderRefs = 0;
  let proposedPackages = 0;
  let backfilledPackages = 0;

  // 1. Scan all orders containing legacy plaintext deliveryOtp (NEVER log the OTP value!)
  const plaintextOrders = await ordersCol
    .find({ deliveryOtp: { $exists: true, $ne: null } })
    .project({
      _id: 1,
      orderStatus: 1,
      deliveryOtp: 1,
      deliveryOtpHash: 1,
      deliveryOtpEncrypted: 1,
      deliveryOtpExpiresAt: 1,
    })
    .toArray();

  proposedOtpPurges = plaintextOrders.length;
  if (apply && plaintextOrders.length > 0) {
    const terminalStatuses = new Set(['DELIVERED', 'COMPLETED', 'CANCELLED', 'FAILED', 'REFUNDED']);
    for (const ord of plaintextOrders) {
      const ordId = ord._id.toString();
      const isTerminal = terminalStatuses.has(ord.orderStatus);
      const updates: Record<string, any> = { $unset: { deliveryOtp: '' } };

      if (!isTerminal && !ord.deliveryOtpHash) {
        const rawCandidate =
          typeof ord.deliveryOtp === 'string' && /^\d{6}$/.test(ord.deliveryOtp.trim())
            ? ord.deliveryOtp.trim()
            : generateSecureOtp();
        updates.$set = {
          deliveryOtpHash: hashOtp(ordId, rawCandidate),
          deliveryOtpEncrypted: encryptOtp(rawCandidate),
          deliveryOtpExpiresAt:
            ord.deliveryOtpExpiresAt || new Date(Date.now() + 72 * 3600 * 1000),
          migratedOtpPolicyVersion: 7,
        };
      } else {
        updates.$set = { migratedOtpPolicyVersion: 7 };
      }

      const r = await ordersCol.updateOne({ _id: ord._id }, updates);
      if (r.modifiedCount > 0) purgedOtps++;
    }
  }

  // 2. Backfill CheckoutSession checkoutCode (WB-XXXXX)
  const sessionsMissingCode = await sessionsCol
    .find({ $or: [{ checkoutCode: { $exists: false } }, { checkoutCode: null }, { checkoutCode: '' }] })
    .project({ _id: 1, orderIds: 1 })
    .toArray();
  proposedSessions = sessionsMissingCode.length;

  const sessionCodeById = new Map<string, string>();
  if (apply && sessionsMissingCode.length > 0) {
    for (const s of sessionsMissingCode) {
      const code = await allocateUniqueCheckoutReference(async (c) => {
        const hit = await sessionsCol.findOne({ checkoutCode: c }, { projection: { _id: 1 } });
        return Boolean(hit);
      });
      await sessionsCol.updateOne({ _id: s._id }, { $set: { checkoutCode: code } });
      sessionCodeById.set(s._id.toString(), code);
      modifiedSessions++;
    }
  }

  // 3. Backfill Order checkoutCode / shopOrderCode & initial Package + CustodyEvent
  const allOrders = await ordersCol
    .find({
      $or: [
        { checkoutCode: { $exists: false } },
        { shopOrderCode: { $exists: false } },
        { packageIds: { $exists: false } },
        { packageIds: { $size: 0 } },
      ],
    })
    .toArray();

  for (const ord of allOrders) {
    const ordId = ord._id.toString();
    const needsRef = !ord.checkoutCode || !ord.shopOrderCode;
    if (needsRef) proposedOrderRefs++;

    const existingPkgCount = await packagesCol.countDocuments({ orderId: ordId });
    if (existingPkgCount === 0) proposedPackages++;

    if (apply) {
      let cCode = ord.checkoutCode;
      if (!cCode && ord.checkoutSessionId) {
        cCode = sessionCodeById.get(String(ord.checkoutSessionId));
        if (!cCode) {
          const sessDoc = await sessionsCol.findOne(
            { _id: mongoose.Types.ObjectId.isValid(ord.checkoutSessionId) ? new mongoose.Types.ObjectId(ord.checkoutSessionId) : ord.checkoutSessionId } as any,
            { projection: { checkoutCode: 1 } }
          );
          cCode = sessDoc?.checkoutCode;
        }
      }
      if (!cCode) {
        const shortHash = crypto
          .createHash('sha256')
          .update(ordId)
          .digest('hex')
          .slice(0, 6)
          .toUpperCase();
        cCode = `WB-${shortHash}`;
      }
      const sOrderCode = ord.shopOrderCode || `${cCode}-01`;

      let createdPkgId = ord.packageId;
      if (existingPkgCount === 0) {
        const pkgId = ord.packageId || generateUniquePackageCode();
        createdPkgId = pkgId;
        const pkgState = mapLegacyOrderToPackageState(ord.orderStatus);
        const totalWt = Array.isArray(ord.items)
          ? Math.max(
              0.1,
              Math.round(
                ord.items.reduce(
                  (acc: number, it: any) =>
                    acc + Math.max(1, Number(it.quantity) || 1) * (Number(it.weightKg) || 0.5),
                  0
                ) * 100
              ) / 100
            )
          : 0.5;
        const fallbackPin = generateSecureOtp();

        await packagesCol.insertOne({
          packageId: pkgId,
          checkoutSessionId: ord.checkoutSessionId || ordId,
          checkoutCode: cCode,
          orderId: ordId,
          shopOrderCode: sOrderCode,
          orderNumber: ord.orderNumber || `ORD-${ordId.slice(-6).toUpperCase()}`,
          sequenceNumber: 1,
          totalOrderPackages: 1,
          shopId: String(ord.shopId || ''),
          shopName: String(ord.shopName || 'Verified Shop'),
          customerId: String(ord.customerId || ''),
          destinationLocality: {
            city: ord.deliveryLocation?.city || 'Destination Area',
            district: ord.deliveryLocation?.district || '',
            state: ord.deliveryLocation?.state || '',
            postalCode: ord.deliveryLocation?.postalCode || '',
          },
          assignedPartnerId: ord.travellerId || undefined,
          assignedPartnerName: ord.travellerName || undefined,
          routePoolId: ord.routePoolId || undefined,
          travellerTripId: ord.travellerTripId || undefined,
          weightKg: totalWt,
          custodyState: pkgState,
          itemSummary: (Array.isArray(ord.items) ? ord.items : []).map((it: any) => ({
            productId: String(it.productId || ''),
            name: String(it.name || 'Item'),
            quantity: Number(it.quantity) || 1,
            unit: String(it.unit || 'piece'),
            weightKg: Number(it.weightKg) || 0.5,
          })),
          deliveryPinHash: hashScopedPin('DELIVERY', `${pkgId}:${ordId}`, fallbackPin),
          deliveryPinEncrypted: encryptScopedPin('DELIVERY', fallbackPin),
          deliveryPinExpiresAt: ord.deliveryOtpExpiresAt || new Date(Date.now() + 72 * 3600 * 1000),
          deliveryPinAttempts: 0,
          deliveryPinMaxAttempts: 5,
          deliveryPinKeyVersion: 1,
          createdAt: ord.createdAt || new Date(),
          updatedAt: new Date(),
        });

        await eventsCol.insertOne({
          eventId: generateCustodyEventId(),
          packageId: pkgId,
          orderId: ordId,
          orderReference: sOrderCode,
          checkoutCode: cCode,
          previousState: 'NONE',
          newState: pkgState,
          actorId: 'MIGRATION_007',
          actorRole: 'SYSTEM',
          verificationMethod: 'MIGRATION_007',
          reason: 'Backfilled package custody record from legacy order',
          metadata: {},
          timestamp: new Date(),
        });
        backfilledPackages++;
      }

      const updRes = await ordersCol.updateOne(
        { _id: ord._id },
        {
          $set: {
            checkoutCode: cCode,
            shopOrderCode: sOrderCode,
            packageId: createdPkgId,
            packageIds: createdPkgId ? [createdPkgId] : [],
            packageCountExpected: 1,
          },
        }
      );
      if (updRes.modifiedCount > 0 && needsRef) modifiedOrderRefs++;
    }
  }

  // 4. Synchronize supporting Phase 7 unique & lookup indexes
  let proposedIndexes = 0;
  let createdIndexes = 0;
  const idxSpecs: Array<{
    col: any;
    spec: Record<string, any>;
    options: Record<string, any> & { name: string };
  }> = [
    {
      col: packagesCol,
      spec: { packageId: 1 },
      options: { unique: true, name: 'uniq_package_id' },
    },
    {
      col: packagesCol,
      spec: { orderId: 1, sequenceNumber: 1 },
      options: { unique: true, name: 'uniq_order_seq' },
    },
    {
      col: eventsCol,
      spec: { eventId: 1 },
      options: { unique: true, name: 'uniq_custody_event_id' },
    },
    {
      col: sessionsCol,
      spec: { checkoutCode: 1 },
      options: {
        unique: true,
        partialFilterExpression: { checkoutCode: { $type: 'string' } },
        name: 'uniq_checkout_code',
      },
    },
  ];

  for (const idx of idxSpecs) {
    const missing = await ensureIndexIfMissing(idx.col, idx.spec, idx.options, apply);
    if (missing) {
      proposedIndexes++;
      if (apply) createdIndexes++;
    }
  }

  console.log(`MODE=${apply ? 'APPLY' : 'DRY_RUN'}`);
  console.log(`PROPOSED_PLAINTEXT_OTP_PURGES=${proposedOtpPurges}`);
  console.log(`PROPOSED_SESSIONS=${proposedSessions}`);
  console.log(`PROPOSED_ORDER_REFS=${proposedOrderRefs}`);
  console.log(`PROPOSED_PACKAGES=${proposedPackages}`);
  console.log(`PROPOSED_INDEXES=${proposedIndexes}`);
  console.log(`PLAINTEXT_OTPS_PURGED=${apply ? purgedOtps : 0}`);
  console.log(`MODIFIED_SESSIONS=${apply ? modifiedSessions : 0}`);
  console.log(`MODIFIED_ORDERS=${apply ? modifiedOrderRefs : 0}`);
  console.log(`BACKFILLED_PACKAGES=${apply ? backfilledPackages : 0}`);
  console.log(`CREATED_INDEXES=${apply ? createdIndexes : 0}`);
  console.log(
    `ACTUAL_WRITES=${
      apply ? purgedOtps + modifiedSessions + modifiedOrderRefs + backfilledPackages + createdIndexes : 0
    }`
  );

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 007 failed:', err);
  process.exit(1);
});
