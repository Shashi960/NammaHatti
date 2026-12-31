import crypto from 'crypto';
import { FinancialLedgerModel } from '@/models/FinancialLedger';
import { OrderModel } from '@/models/Order';
import { PackageModel } from '@/models/Package';
import { JournalLineInput, LedgerAccount, LedgerTransactionType } from '@/types/finance';
import { computePercentagePaise, toPaise } from '@/lib/money';

export class LedgerError extends Error {
  status: number;
  constructor(message: string, status: number = 400) {
    super(message);
    this.status = status;
  }
}

export interface RecordJournalInput {
  idempotencyKey: string;
  transactionType: LedgerTransactionType;
  amountPaise: number;
  lines: JournalLineInput[];
  checkoutSessionId?: string;
  checkoutCode?: string;
  orderId?: string;
  shopOrderCode?: string;
  packageId?: string;
  shopId?: string;
  partnerId?: string;
  settlementId?: string;
  pricingRuleVersion?: number;
  actorId: string;
  actorRole: string;
  reason: string;
  reversesTransactionRef?: string;
}

export interface EntityBalances {
  shopPayablePaise: number;
  partnerPayablePaise: number;
  partnerTipPayablePaise: number;
  partnerCodHeldPaise: number;
  platformRevenuePaise: number;
  platformPromoSubsidyPaise: number;
  refundObligationPaise: number;
  settlementClearedPaise: number;
  customerReceivablePaise: number;
}

function generateTransactionRef(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `FIN-${datePart}-${rand}`;
}

export function validateBalancedJournalLines(lines: JournalLineInput[], expectedAmountPaise?: number): number {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new LedgerError('Balanced journal transaction requires at least two entries', 400);
  }
  let debitTotal = 0;
  let creditTotal = 0;
  for (const line of lines) {
    if (!Number.isInteger(line.amountPaise) || line.amountPaise <= 0) {
      throw new LedgerError(`Invalid non-positive ledger line amountPaise: ${line.amountPaise}`, 400);
    }
    if (line.direction === 'DEBIT') debitTotal += line.amountPaise;
    else if (line.direction === 'CREDIT') creditTotal += line.amountPaise;
    else throw new LedgerError(`Invalid ledger direction: ${String(line.direction)}`, 400);
  }
  if (debitTotal !== creditTotal || debitTotal <= 0) {
    throw new LedgerError(
      `Unbalanced financial journal entry: debits=${debitTotal}, credits=${creditTotal}`,
      400
    );
  }
  if (expectedAmountPaise !== undefined && debitTotal !== expectedAmountPaise) {
    throw new LedgerError(
      `Header amountPaise (${expectedAmountPaise}) does not match entry total (${debitTotal})`,
      400
    );
  }
  return debitTotal;
}

function getOrderNumericFields(order: any) {
  const subtotalPaise =
    Number.isInteger(order.subtotalPaise) && (order.subtotalPaise > 0 || !order.subtotal)
      ? order.subtotalPaise
      : toPaise(order.subtotal || 0);
  const platformSubsidyPaise =
    Number.isInteger(order.platformSubsidyPaise) && order.platformSubsidyPaise >= 0
      ? order.platformSubsidyPaise
      : 0;
  const deliveryFeePaise =
    Number.isInteger(order.deliveryFeePaise) &&
    (order.deliveryFeePaise > 0 || !order.deliveryFee || platformSubsidyPaise > 0)
      ? order.deliveryFeePaise
      : toPaise(order.deliveryFee || 0);
  const originalDeliveryFeePaise =
    Number.isInteger(order.originalDeliveryFeePaise) && order.originalDeliveryFeePaise > 0
      ? order.originalDeliveryFeePaise
      : deliveryFeePaise + platformSubsidyPaise;
  const platformFeePaise =
    Number.isInteger(order.platformFeePaise) && (order.platformFeePaise > 0 || !order.platformFee)
      ? order.platformFeePaise
      : toPaise(order.platformFee || 0);
  const tipPaise = Number.isInteger(order.tipPaise) && order.tipPaise >= 0 ? order.tipPaise : 0;
  const packagingFeePaise =
    Number.isInteger(order.packagingFeePaise) && order.packagingFeePaise >= 0
      ? order.packagingFeePaise
      : 0;
  const hasExplicitZeroCommission =
    order.pricingRuleSnapshot?.pricingBasis === 'PER_CHECKOUT_JOURNEY' ||
    order.pricingRuleSnapshot?.shopCommission !== undefined;
  const shopCommissionPaise =
    Number.isInteger(order.shopCommissionPaise) &&
    (order.shopCommissionPaise > 0 ||
      order.pricingRuleVersion > 1 ||
      subtotalPaise === 0 ||
      hasExplicitZeroCommission)
      ? order.shopCommissionPaise
      : computePercentagePaise(subtotalPaise, 5);
  const computedShopNet = Math.max(0, subtotalPaise + packagingFeePaise - shopCommissionPaise);
  const shopNetPayablePaise =
    Number.isInteger(order.shopNetPayablePaise) &&
    (order.shopNetPayablePaise > 0 || computedShopNet === 0)
      ? order.shopNetPayablePaise
      : computedShopNet;
  const travellerEarningsPaise =
    Number.isInteger(order.travellerEarningsPaise) &&
    (order.travellerEarningsPaise > 0 || !order.travellerEarnings)
      ? order.travellerEarningsPaise
      : toPaise(order.travellerEarnings || 0);
  const totalPaise =
    Number.isInteger(order.totalPaise) && order.totalPaise > 0
      ? order.totalPaise
      : subtotalPaise + packagingFeePaise + deliveryFeePaise + platformFeePaise + tipPaise;

  return {
    subtotalPaise,
    packagingFeePaise,
    deliveryFeePaise,
    platformSubsidyPaise,
    originalDeliveryFeePaise,
    platformFeePaise,
    tipPaise,
    shopCommissionPaise,
    shopNetPayablePaise,
    travellerEarningsPaise,
    totalPaise,
  };
}

export class FinancialLedgerService {
  /**
   * Records an append-only balanced financial journal transaction.
   * If a duplicate idempotencyKey exists, returns `{ duplicate: true, entry }` instead of double-posting.
   */
  async recordBalancedTransaction(
    input: RecordJournalInput,
    opt: Record<string, any> = {}
  ): Promise<{ entry: any; duplicate: boolean }> {
    const cleanLines = input.lines.filter((l) => l.amountPaise !== 0);
    const totalPaise = validateBalancedJournalLines(cleanLines, input.amountPaise);

    const existing = await FinancialLedgerModel.findOne(
      { idempotencyKey: input.idempotencyKey },
      null,
      opt
    ).lean();
    if (existing) {
      return { entry: existing, duplicate: true };
    }

    const transactionRef = generateTransactionRef();
    try {
      const [created] = await FinancialLedgerModel.create(
        [
          {
            transactionRef,
            idempotencyKey: input.idempotencyKey,
            transactionType: input.transactionType,
            currency: 'INR',
            amountPaise: totalPaise,
            lines: cleanLines,
            checkoutSessionId: input.checkoutSessionId,
            checkoutCode: input.checkoutCode,
            orderId: input.orderId,
            shopOrderCode: input.shopOrderCode,
            packageId: input.packageId,
            shopId: input.shopId,
            partnerId: input.partnerId,
            settlementId: input.settlementId,
            pricingRuleVersion: input.pricingRuleVersion,
            actorId: input.actorId,
            actorRole: input.actorRole,
            reason: input.reason,
            reversesTransactionRef: input.reversesTransactionRef,
            timestamp: new Date(),
          },
        ],
        opt
      );
      return { entry: created.toObject ? created.toObject() : created, duplicate: false };
    } catch (err: any) {
      if (err?.code === 11000) {
        const retryExisting = await FinancialLedgerModel.findOne(
          { idempotencyKey: input.idempotencyKey },
          null,
          opt
        ).lean();
        if (retryExisting) {
          return { entry: retryExisting, duplicate: true };
        }
      }
      throw err;
    }
  }

  /**
   * Records CHECKOUT_AUTH and optional PAYMENT_DEMO_CAPTURED for each newly created shop order.
   */
  async recordCheckoutOrderEntries(
    params: {
      order: any;
      actorId: string;
      actorRole: string;
    },
    opt: Record<string, any> = {}
  ) {
    const { order, actorId, actorRole } = params;
    const orderId = order._id.toString();
    const nums = getOrderNumericFields(order);
    const grossClearingPaise = nums.totalPaise + nums.platformSubsidyPaise;

    if (grossClearingPaise <= 0) {
      return { auth: null, capture: null };
    }

    const lines: JournalLineInput[] = [];
    if (nums.totalPaise > 0) {
      lines.push({
        account: 'CUSTOMER_RECEIVABLE',
        entityType: 'CUSTOMER',
        entityId: order.customerId,
        direction: 'DEBIT',
        amountPaise: nums.totalPaise,
      });
    }
    if (nums.platformSubsidyPaise > 0) {
      lines.push({
        account: 'PLATFORM_PROMO_SUBSIDY',
        entityType: 'PLATFORM',
        entityId: 'platform',
        direction: 'DEBIT',
        amountPaise: nums.platformSubsidyPaise,
      });
    }
    lines.push({
      account: 'UNEARNED_ORDER_CLEARING',
      entityType: 'ORDER',
      entityId: orderId,
      direction: 'CREDIT',
      amountPaise: grossClearingPaise,
    });

    const auth = await this.recordBalancedTransaction(
      {
        idempotencyKey: `CHK:${orderId}`,
        transactionType: 'CHECKOUT_AUTH',
        amountPaise: grossClearingPaise,
        lines,
        checkoutSessionId: order.checkoutSessionId,
        checkoutCode: order.checkoutCode,
        orderId,
        shopOrderCode: order.shopOrderCode,
        shopId: order.shopId,
        pricingRuleVersion: order.pricingRuleVersion || 1,
        actorId,
        actorRole,
        reason: `Checkout authorization for order ${order.orderNumber} (${order.deliveryType})`,
      },
      opt
    );

    let capture = null;
    if (order.paymentMethod === 'DEMO_ONLINE' && order.paymentStatus === 'PAID' && nums.totalPaise > 0) {
      capture = await this.recordBalancedTransaction(
        {
          idempotencyKey: `PAY:${orderId}`,
          transactionType: 'PAYMENT_DEMO_CAPTURED',
          amountPaise: nums.totalPaise,
          lines: [
            {
              account: 'PLATFORM_CASH_CLEARING',
              entityType: 'PLATFORM',
              entityId: 'platform',
              direction: 'DEBIT',
              amountPaise: nums.totalPaise,
            },
            {
              account: 'CUSTOMER_RECEIVABLE',
              entityType: 'CUSTOMER',
              entityId: order.customerId,
              direction: 'CREDIT',
              amountPaise: nums.totalPaise,
            },
          ],
          checkoutSessionId: order.checkoutSessionId,
          checkoutCode: order.checkoutCode,
          orderId,
          shopOrderCode: order.shopOrderCode,
          shopId: order.shopId,
          pricingRuleVersion: order.pricingRuleVersion || 1,
          actorId,
          actorRole,
          reason: `Demo online capture recorded for order ${order.orderNumber}`,
        },
        opt
      );
    }

    return { auth, capture };
  }

  /**
   * Recognizes payable earnings (shop, partner, tip, platform revenue) ONLY when:
   * - Order is DELIVERED or COMPLETED
   * - Zero packages are DAMAGED, LOST, RETURNED, FAILED_DELIVERY, or ADMIN_RESOLVED
   * - Order has not already recognized earnings (atomic conditional lock via earningsRecognizedAt)
   * - Order has not been flagged for exclusion/exception reversal
   */
  async recognizeOrderDeliveryEarnings(
    params: {
      orderId: string;
      actorId: string;
      actorRole: string;
      forcePartnerId?: string;
    },
    opt: Record<string, any> = {}
  ): Promise<{ recognized: boolean; skippedReason?: string; entry?: any }> {
    const order: any = await OrderModel.findById(params.orderId, null, opt);
    if (!order) {
      throw new LedgerError('Order not found for earnings recognition', 404);
    }
    if (!['DELIVERED', 'COMPLETED'].includes(order.orderStatus)) {
      return { recognized: false, skippedReason: `Order status is ${order.orderStatus}, not delivered` };
    }
    if (order.earningsRecognizedAt) {
      const existing = await FinancialLedgerModel.findOne(
        { idempotencyKey: `DELIVER:${params.orderId}` },
        null,
        opt
      ).lean();
      return { recognized: false, skippedReason: 'Earnings already recognized', entry: existing };
    }

    const exceptionPkgs = await PackageModel.countDocuments(
      {
        orderId: params.orderId,
        custodyState: { $in: ['DAMAGED', 'LOST', 'RETURNED', 'FAILED_DELIVERY', 'ADMIN_RESOLVED'] },
      },
      opt
    );
    if (exceptionPkgs > 0) {
      return {
        recognized: false,
        skippedReason: 'Exception or admin-resolved packages exist; manual financial resolution required',
      };
    }

    const partnerId = params.forcePartnerId || order.travellerId || 'platform';
    const nums = getOrderNumericFields(order);
    const totalClearingPaise =
      nums.subtotalPaise +
      nums.packagingFeePaise +
      nums.originalDeliveryFeePaise +
      nums.platformFeePaise +
      nums.tipPaise;

    if (totalClearingPaise <= 0) {
      return { recognized: false, skippedReason: 'Zero order value' };
    }

    // Ensure CHECKOUT_AUTH exists for legacy Phase 1-7 orders that might reach DELIVERED in tests
    const existingAuth = await FinancialLedgerModel.findOne(
      { idempotencyKey: `CHK:${params.orderId}` },
      null,
      opt
    ).lean();
    if (!existingAuth) {
      await this.recordCheckoutOrderEntries(
        { order, actorId: params.actorId, actorRole: params.actorRole },
        opt
      );
    }

    // Atomic conditional lock to prevent duplicate earnings under concurrent requests
    const locked = await OrderModel.findOneAndUpdate(
      {
        _id: params.orderId,
        orderStatus: { $in: ['DELIVERED', 'COMPLETED'] },
        earningsRecognizedAt: null,
      },
      {
        $set: {
          earningsRecognizedAt: new Date(),
          shopNetPayablePaise: nums.shopNetPayablePaise,
        },
      },
      { returnDocument: 'after', ...opt }
    );
    if (!locked) {
      return { recognized: false, skippedReason: 'Concurrent earnings lock already acquired' };
    }

    const creditLines: JournalLineInput[] = [];
    if (nums.shopNetPayablePaise > 0) {
      creditLines.push({
        account: 'SHOP_PAYABLE',
        entityType: 'SHOP',
        entityId: order.shopId,
        direction: 'CREDIT',
        amountPaise: nums.shopNetPayablePaise,
      });
    }
    if (nums.travellerEarningsPaise > 0 && partnerId !== 'platform') {
      creditLines.push({
        account: 'PARTNER_PAYABLE',
        entityType: 'PARTNER',
        entityId: partnerId,
        direction: 'CREDIT',
        amountPaise: nums.travellerEarningsPaise,
      });
    }
    const tipIsPaidOrCollected =
      order.paymentMethod === 'DEMO_ONLINE'
        ? order.paymentStatus === 'PAID'
        : ['CASH_COLLECTED', 'RECONCILED'].includes(order.codStatus);

    if (nums.tipPaise > 0 && partnerId !== 'platform' && tipIsPaidOrCollected) {
      creditLines.push({
        account: 'PARTNER_TIP_PAYABLE',
        entityType: 'PARTNER',
        entityId: partnerId,
        direction: 'CREDIT',
        amountPaise: nums.tipPaise,
      });
    }

    const allocatedSoFar = creditLines.reduce((sum, l) => sum + l.amountPaise, 0);
    // Keep unpaid pre-checkout tips parked in UNEARNED_ORDER_CLEARING instead of recognizing
    // them into PLATFORM_REVENUE or PARTNER_TIP_PAYABLE before payment confirmation.
    const unpaidHeldTipPaise =
      nums.tipPaise > 0 && partnerId !== 'platform' && !tipIsPaidOrCollected ? nums.tipPaise : 0;
    const remainderPlatformPaise = totalClearingPaise - allocatedSoFar - unpaidHeldTipPaise;
    if (remainderPlatformPaise > 0) {
      creditLines.push({
        account: 'PLATFORM_REVENUE',
        entityType: 'PLATFORM',
        entityId: 'platform',
        direction: 'CREDIT',
        amountPaise: remainderPlatformPaise,
      });
    }

    const finalCreditsSum = creditLines.reduce((sum, l) => sum + l.amountPaise, 0);
    const debitLines: JournalLineInput[] = [
      {
        account: 'UNEARNED_ORDER_CLEARING',
        entityType: 'ORDER',
        entityId: params.orderId,
        direction: 'DEBIT',
        amountPaise: finalCreditsSum,
      },
    ];

    // If partner share somehow exceeded original clearing (e.g. promo test override), platform subsidy balances it
    if (finalCreditsSum > totalClearingPaise) {
      debitLines[0].amountPaise = totalClearingPaise;
      debitLines.push({
        account: 'PLATFORM_PROMO_SUBSIDY',
        entityType: 'PLATFORM',
        entityId: 'platform',
        direction: 'DEBIT',
        amountPaise: finalCreditsSum - totalClearingPaise,
      });
    }

    const { entry } = await this.recordBalancedTransaction(
      {
        idempotencyKey: `DELIVER:${params.orderId}`,
        transactionType: 'ORDER_DELIVERY_EARNING',
        amountPaise: finalCreditsSum,
        lines: [...debitLines, ...creditLines],
        checkoutSessionId: order.checkoutSessionId,
        checkoutCode: order.checkoutCode,
        orderId: params.orderId,
        shopOrderCode: order.shopOrderCode,
        shopId: order.shopId,
        partnerId: partnerId !== 'platform' ? partnerId : undefined,
        pricingRuleVersion: order.pricingRuleVersion || 1,
        actorId: params.actorId,
        actorRole: params.actorRole,
        reason: `Recognized delivery earnings for completed order ${order.orderNumber}`,
      },
      opt
    );

    return { recognized: true, entry };
  }

  /**
   * Records a post-delivery tip added by the customer after completion.
   */
  async recordPostDeliveryTip(
    params: {
      order: any;
      tipPaise: number;
      actorId: string;
    },
    opt: Record<string, any> = {}
  ) {
    if (!Number.isInteger(params.tipPaise) || params.tipPaise <= 0) {
      throw new LedgerError('Tip amount must be a positive integer in paise', 400);
    }
    if (!params.order.travellerId) {
      throw new LedgerError('Cannot record tip: order has no assigned delivery partner', 400);
    }
    const orderId = params.order._id.toString();
    const isConfirmedPaid =
      params.order.paymentMethod === 'DEMO_ONLINE'
        ? params.order.paymentStatus === 'PAID'
        : ['CASH_COLLECTED', 'RECONCILED'].includes(params.order.codStatus);
    const debitAccount: LedgerAccount =
      params.order.paymentMethod === 'DEMO_ONLINE' ? 'PLATFORM_CASH_CLEARING' : 'CUSTOMER_RECEIVABLE';
    const creditAccount: LedgerAccount = isConfirmedPaid
      ? 'PARTNER_TIP_PAYABLE'
      : 'UNEARNED_ORDER_CLEARING';

    return this.recordBalancedTransaction(
      {
        idempotencyKey: `TIP_POST:${orderId}`,
        transactionType: 'POST_DELIVERY_TIP',
        amountPaise: params.tipPaise,
        lines: [
          {
            account: debitAccount,
            entityType: debitAccount === 'PLATFORM_CASH_CLEARING' ? 'PLATFORM' : 'CUSTOMER',
            entityId: debitAccount === 'PLATFORM_CASH_CLEARING' ? 'platform' : params.order.customerId,
            direction: 'DEBIT',
            amountPaise: params.tipPaise,
          },
          {
            account: creditAccount,
            entityType: creditAccount === 'PARTNER_TIP_PAYABLE' ? 'PARTNER' : 'ORDER',
            entityId:
              creditAccount === 'PARTNER_TIP_PAYABLE' ? params.order.travellerId : orderId,
            direction: 'CREDIT',
            amountPaise: params.tipPaise,
          },
        ],
        checkoutSessionId: params.order.checkoutSessionId,
        checkoutCode: params.order.checkoutCode,
        orderId,
        shopOrderCode: params.order.shopOrderCode,
        shopId: params.order.shopId,
        partnerId: params.order.travellerId,
        actorId: params.actorId,
        actorRole: 'CUSTOMER',
        reason: isConfirmedPaid
          ? `Confirmed post-delivery tip of ₹${(params.tipPaise / 100).toFixed(2)} for partner`
          : `Unpaid post-delivery tip of ₹${(params.tipPaise / 100).toFixed(2)} parked in clearing until payment/COD reconciliation`,
      },
      opt
    );
  }

  /**
   * Releases previously parked unpaid pre/post-delivery tips from UNEARNED_ORDER_CLEARING
   * into settlement-eligible PARTNER_TIP_PAYABLE once COD cash or online payment is confirmed.
   */
  async releaseConfirmedOrderTips(
    params: {
      orderId: string;
      actorId: string;
      actorRole: string;
    },
    opt: Record<string, any> = {}
  ) {
    const order: any = await OrderModel.findById(params.orderId, null, opt).lean();
    if (!order || !order.travellerId) return { releasedPaise: 0 };

    const tipSum = (order.tipPaise || 0) + (order.postDeliveryTipPaise || 0);
    if (tipSum <= 0) return { releasedPaise: 0 };

    // Compute how much of this order's tips was already credited to PARTNER_TIP_PAYABLE
    const existingCreditedAgg = FinancialLedgerModel.aggregate([
      { $match: { orderId: params.orderId } },
      { $unwind: '$lines' },
      {
        $match: {
          'lines.account': 'PARTNER_TIP_PAYABLE',
          'lines.direction': 'CREDIT',
        },
      },
      { $group: { _id: null, total: { $sum: '$lines.amountPaise' } } },
    ]);
    if (opt?.session) existingCreditedAgg.session(opt.session);
    const rows = await existingCreditedAgg;
    const alreadyCredited = rows[0]?.total || 0;
    const toRelease = Math.max(0, tipSum - alreadyCredited);
    if (toRelease <= 0) return { releasedPaise: 0 };

    await this.recordBalancedTransaction(
      {
        idempotencyKey: `TIP_RELEASE:${params.orderId}`,
        transactionType: 'MANUAL_ADJUSTMENT',
        amountPaise: toRelease,
        lines: [
          {
            account: 'UNEARNED_ORDER_CLEARING',
            entityType: 'ORDER',
            entityId: params.orderId,
            direction: 'DEBIT',
            amountPaise: toRelease,
          },
          {
            account: 'PARTNER_TIP_PAYABLE',
            entityType: 'PARTNER',
            entityId: order.travellerId,
            direction: 'CREDIT',
            amountPaise: toRelease,
          },
        ],
        checkoutSessionId: order.checkoutSessionId,
        checkoutCode: order.checkoutCode,
        orderId: params.orderId,
        shopOrderCode: order.shopOrderCode,
        shopId: order.shopId,
        partnerId: order.travellerId,
        actorId: params.actorId,
        actorRole: params.actorRole,
        reason: `Released confirmed tip of ₹${(toRelease / 100).toFixed(2)} to partner payable upon reconciliation`,
      },
      opt
    );

    return { releasedPaise: toRelease };
  }

  /**
   * Handles cancellation and custody exception accounting idempotently:
   * - If pre-delivery (unearned): clears UNEARNED_ORDER_CLEARING and credits CUSTOMER_RECEIVABLE + PLATFORM_PROMO_SUBSIDY.
   * - If customer already paid (DEMO_ONLINE), records REFUND_OBLIGATION once (no duplicate refunds).
   * - If earnings were already recognized, posts EARNING_REVERSAL after checking payables won't go negative.
   */
  async recordOrderCancellationOrException(
    params: {
      order: any;
      reason: string;
      actorId: string;
      actorRole: string;
      issueRefundIfPaid?: boolean;
    },
    opt: Record<string, any> = {}
  ): Promise<{ cancelledEntry?: any; reversalEntry?: any; refundEntry?: any }> {
    const { order, reason, actorId, actorRole } = params;
    const orderId = order._id.toString();
    const nums = getOrderNumericFields(order);
    let cancelledEntry = null;
    let reversalEntry = null;
    let refundEntry = null;

    const existingAuth = await FinancialLedgerModel.findOne(
      { idempotencyKey: `CHK:${orderId}` },
      null,
      opt
    ).lean();

    if (!existingAuth) {
      // Nothing was posted to the ledger yet for this legacy order
      return {};
    }

    if (!order.earningsRecognizedAt) {
      const grossClearingPaise = nums.totalPaise + nums.platformSubsidyPaise;
      if (grossClearingPaise > 0) {
        const lines: JournalLineInput[] = [
          {
            account: 'UNEARNED_ORDER_CLEARING',
            entityType: 'ORDER',
            entityId: orderId,
            direction: 'DEBIT',
            amountPaise: grossClearingPaise,
          },
        ];
        if (nums.totalPaise > 0) {
          lines.push({
            account: 'CUSTOMER_RECEIVABLE',
            entityType: 'CUSTOMER',
            entityId: order.customerId,
            direction: 'CREDIT',
            amountPaise: nums.totalPaise,
          });
        }
        if (nums.platformSubsidyPaise > 0) {
          lines.push({
            account: 'PLATFORM_PROMO_SUBSIDY',
            entityType: 'PLATFORM',
            entityId: 'platform',
            direction: 'CREDIT',
            amountPaise: nums.platformSubsidyPaise,
          });
        }

        const res = await this.recordBalancedTransaction(
          {
            idempotencyKey: `CANCEL:${orderId}`,
            transactionType: 'ORDER_CANCELLATION',
            amountPaise: grossClearingPaise,
            lines,
            checkoutSessionId: order.checkoutSessionId,
            checkoutCode: order.checkoutCode,
            orderId,
            shopOrderCode: order.shopOrderCode,
            shopId: order.shopId,
            pricingRuleVersion: order.pricingRuleVersion || 1,
            actorId,
            actorRole,
            reason,
            reversesTransactionRef: existingAuth.transactionRef,
          },
          opt
        );
        cancelledEntry = res.entry;
      }
    } else if (!order.earningsReversedAt) {
      // Earnings were already recognized — reverse them safely without driving balances negative
      const earnedEntry: any = await FinancialLedgerModel.findOne(
        { idempotencyKey: `DELIVER:${orderId}` },
        null,
        opt
      ).lean();

      if (earnedEntry) {
        const shopBal = await this.getAccountBalance('SHOP_PAYABLE', 'SHOP', order.shopId, opt);
        const shopReversalAmt = (earnedEntry.lines || [])
          .filter((l: any) => l.account === 'SHOP_PAYABLE' && l.direction === 'CREDIT')
          .reduce((s: number, l: any) => s + l.amountPaise, 0);
        if (shopReversalAmt > shopBal) {
          throw new LedgerError(
            'Cannot reverse shop payable directly: balance was already settled. Reverse or adjust settlement first.',
            409
          );
        }

        if (order.travellerId) {
          const partnerBal = await this.getAccountBalance('PARTNER_PAYABLE', 'PARTNER', order.travellerId, opt);
          const partnerReversalAmt = (earnedEntry.lines || [])
            .filter((l: any) => l.account === 'PARTNER_PAYABLE' && l.direction === 'CREDIT')
            .reduce((s: number, l: any) => s + l.amountPaise, 0);
          if (partnerReversalAmt > partnerBal) {
            throw new LedgerError(
              'Cannot reverse partner payable directly: balance was already settled. Reverse settlement first.',
              409
            );
          }
        }

        const lockedRev = await OrderModel.findOneAndUpdate(
          { _id: orderId, earningsRecognizedAt: { $ne: null }, earningsReversedAt: null },
          { $set: { earningsReversedAt: new Date() } },
          { returnDocument: 'after', ...opt }
        );
        if (lockedRev) {
          const reversedLines: JournalLineInput[] = (earnedEntry.lines || []).map((l: any) => ({
            account: l.account,
            entityType: l.entityType,
            entityId: l.entityId,
            direction: l.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
            amountPaise: l.amountPaise,
          }));
          const res = await this.recordBalancedTransaction(
            {
              idempotencyKey: `REV:${orderId}`,
              transactionType: 'EARNING_REVERSAL',
              amountPaise: earnedEntry.amountPaise,
              lines: reversedLines,
              checkoutSessionId: order.checkoutSessionId,
              checkoutCode: order.checkoutCode,
              orderId,
              shopOrderCode: order.shopOrderCode,
              shopId: order.shopId,
              partnerId: order.travellerId,
              actorId,
              actorRole,
              reason,
              reversesTransactionRef: earnedEntry.transactionRef,
            },
            opt
          );
          reversalEntry = res.entry;
        }
      }
    }

    const paidPrepaid =
      params.issueRefundIfPaid !== false &&
      (order.paymentMethod === 'DEMO_ONLINE' || order.paymentStatus === 'PAID') &&
      order.paymentStatus !== 'REFUNDED' &&
      nums.totalPaise > 0;

    if (paidPrepaid) {
      const refRes = await this.recordBalancedTransaction(
        {
          idempotencyKey: `REFUND:${orderId}`,
          transactionType: 'REFUND_OBLIGATION',
          amountPaise: nums.totalPaise,
          lines: [
            {
              account: 'CUSTOMER_RECEIVABLE',
              entityType: 'CUSTOMER',
              entityId: order.customerId,
              direction: 'DEBIT',
              amountPaise: nums.totalPaise,
            },
            {
              account: 'REFUND_OBLIGATION',
              entityType: 'CUSTOMER',
              entityId: order.customerId,
              direction: 'CREDIT',
              amountPaise: nums.totalPaise,
            },
          ],
          checkoutSessionId: order.checkoutSessionId,
          checkoutCode: order.checkoutCode,
          orderId,
          shopOrderCode: order.shopOrderCode,
          shopId: order.shopId,
          actorId,
          actorRole,
          reason: `Refund obligation recorded: ${reason}`,
        },
        opt
      );
      refundEntry = refRes.entry;
    }

    return { cancelledEntry, reversalEntry, refundEntry };
  }

  /**
   * Computes exact integer-paise balance for one account & entity.
   */
  async getAccountBalance(
    account: LedgerAccount,
    entityType: JournalLineInput['entityType'],
    entityId: string,
    opt: Record<string, any> = {}
  ): Promise<number> {
    const creditNormalAccounts = new Set<LedgerAccount>([
      'UNEARNED_ORDER_CLEARING',
      'SHOP_PAYABLE',
      'PARTNER_PAYABLE',
      'PARTNER_TIP_PAYABLE',
      'PLATFORM_REVENUE',
      'REFUND_OBLIGATION',
      'SETTLEMENT_CLEARING',
    ]);

    const agg = FinancialLedgerModel.aggregate([
      {
        $match: {
          'lines.account': account,
          'lines.entityType': entityType,
          'lines.entityId': entityId,
        },
      },
      { $unwind: '$lines' },
      {
        $match: {
          'lines.account': account,
          'lines.entityType': entityType,
          'lines.entityId': entityId,
        },
      },
      {
        $group: {
          _id: '$lines.direction',
          total: { $sum: '$lines.amountPaise' },
        },
      },
    ]);
    if (opt?.session) {
      agg.session(opt.session);
    }
    const rows: Array<{ _id: 'DEBIT' | 'CREDIT'; total: number }> = await agg;
    const debits = rows.find((r) => r._id === 'DEBIT')?.total || 0;
    const credits = rows.find((r) => r._id === 'CREDIT')?.total || 0;
    return creditNormalAccounts.has(account) ? credits - debits : debits - credits;
  }

  /**
   * Summarizes all account balances across the whole platform or filtered entity.
   */
  async summarizeAccounts(
    filter: { shopId?: string; partnerId?: string; from?: Date; to?: Date } = {},
    opt: Record<string, any> = {}
  ): Promise<Record<LedgerAccount, number>> {
    const match: Record<string, any> = {};
    if (filter.from || filter.to) {
      match.timestamp = {};
      if (filter.from) match.timestamp.$gte = filter.from;
      if (filter.to) match.timestamp.$lte = filter.to;
    }

    const lineMatch: Record<string, any> = {};
    if (filter.shopId) {
      lineMatch['lines.entityType'] = 'SHOP';
      lineMatch['lines.entityId'] = filter.shopId;
    }
    if (filter.partnerId) {
      lineMatch['lines.entityType'] = 'PARTNER';
      lineMatch['lines.entityId'] = filter.partnerId;
    }

    const pipeline: any[] = [];
    if (Object.keys(match).length > 0) pipeline.push({ $match: match });
    pipeline.push({ $unwind: '$lines' });
    if (Object.keys(lineMatch).length > 0) pipeline.push({ $match: lineMatch });
    pipeline.push({
      $group: {
        _id: { account: '$lines.account', direction: '$lines.direction' },
        total: { $sum: '$lines.amountPaise' },
      },
    });

    const agg = FinancialLedgerModel.aggregate(pipeline);
    if (opt?.session) agg.session(opt.session);
    const rows = await agg;

    const map: Record<string, { DEBIT: number; CREDIT: number }> = {};
    for (const r of rows) {
      const acct = r._id.account;
      if (!map[acct]) map[acct] = { DEBIT: 0, CREDIT: 0 };
      map[acct][r._id.direction as 'DEBIT' | 'CREDIT'] = r.total;
    }

    const debitNormal = (acct: LedgerAccount) => (map[acct]?.DEBIT || 0) - (map[acct]?.CREDIT || 0);
    const creditNormal = (acct: LedgerAccount) => (map[acct]?.CREDIT || 0) - (map[acct]?.DEBIT || 0);

    return {
      CUSTOMER_RECEIVABLE: debitNormal('CUSTOMER_RECEIVABLE'),
      PLATFORM_CASH_CLEARING: debitNormal('PLATFORM_CASH_CLEARING'),
      UNEARNED_ORDER_CLEARING: creditNormal('UNEARNED_ORDER_CLEARING'),
      PARTNER_COD_HELD: debitNormal('PARTNER_COD_HELD'),
      PLATFORM_PROMO_SUBSIDY: debitNormal('PLATFORM_PROMO_SUBSIDY'),
      SHOP_PAYABLE: creditNormal('SHOP_PAYABLE'),
      PARTNER_PAYABLE: creditNormal('PARTNER_PAYABLE'),
      PARTNER_TIP_PAYABLE: creditNormal('PARTNER_TIP_PAYABLE'),
      PLATFORM_REVENUE: creditNormal('PLATFORM_REVENUE'),
      REFUND_OBLIGATION: creditNormal('REFUND_OBLIGATION'),
      SETTLEMENT_CLEARING: creditNormal('SETTLEMENT_CLEARING'),
      PARTNER_ADVANCE_HELD: debitNormal('PARTNER_ADVANCE_HELD'),
    };
  }
}

export const financialLedgerService = new FinancialLedgerService();
export { getOrderNumericFields };
