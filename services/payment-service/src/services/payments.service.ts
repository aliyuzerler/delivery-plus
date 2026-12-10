import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InvalidStateTransitionError,
  NotFoundError,
  UnauthorizedError,
  OrderStatus,
  PAYMENT_TRANSITIONS,
  PaymentStatus,
  UserRole,
  isTransitionAllowed,
  KafkaProducerService,
  TOPICS,
  PaymentEventType,
  PaymentEvent,
  generateCorrelationId,
} from '@food-delivery/shared';
import { PaymentsRepository, RefundDetails, isUniqueViolation } from '../repositories/payments.repository';
import { PaymentWebhookEventsRepository } from '../repositories/payment-webhook-events.repository';
import { BuyerProfile, UserServiceClient } from '../common/user-service.client';
import { RestaurantSettlementClient } from '../common/restaurant-settlement.client';
import { Refund, RefundInitiator } from '../entities/refund.entity';
import { OrderDto, OrderServiceClient } from '../common/order-service.client';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { ProcessPaymentDto } from '../dto/process-payment.dto';
import { AddressDetails, BasketItem, BuyerDetails, ChargeResult, PAYMENT_PROVIDER, PaymentProvider, WebhookPayload } from '../providers/payment-provider';
import { ACTIVE_PAYMENT_STATUSES, Payment, UQ_PAYMENTS_ACTIVE_ORDER } from '../entities/payment.entity';
import { v5 as uuidv5 } from 'uuid';
import { randomUUID } from 'crypto';

/**
 * Fixed namespace for deterministic payment event ids. Never change it: consumers
 * deduplicate by eventId, and a new namespace would make re-published events look new.
 */
export const PAYMENT_EVENT_NAMESPACE = '6f1c2b9e-6a4d-4f3e-9d7a-2f0b8c1e5a47';

/**
 * Side effects owed for each payment status. A status with no entry (PROCESSING,
 * REFUNDED) has no Kafka event or order update.
 */
/** Orders in these states no longer react to a payment outcome. */
const TERMINAL_ORDER_STATUSES: OrderStatus[] = [OrderStatus.FAILED, OrderStatus.CANCELLED, OrderStatus.DELIVERED];

/**
 * A refund (#56) has no order update of its own: the order is already CANCELLED, and order-service
 * records the refunded payment from the event.
 */
const SIDE_EFFECTS: Partial<Record<PaymentStatus, { eventType: PaymentEventType; orderStatus?: OrderStatus }>> = {
  [PaymentStatus.PENDING]: { eventType: PaymentEventType.CREATED, orderStatus: OrderStatus.PAYMENT_PENDING },
  [PaymentStatus.COMPLETED]: { eventType: PaymentEventType.COMPLETED, orderStatus: OrderStatus.CONFIRMED },
  [PaymentStatus.FAILED]: { eventType: PaymentEventType.FAILED, orderStatus: OrderStatus.FAILED },
  [PaymentStatus.REFUNDED]: { eventType: PaymentEventType.REFUNDED },
};

/**
 * Faz 2.3 + 2.4: the PSP's buyer/addresses/basket from what the platform actually knows — no
 * invented fields. `identityNumber` uses iyzipico's documented sandbox value until TCKN collection
 * is a deliberate (KVKK) profile decision (ADR-003). Real providers need phone and city; the
 * simulator ignores them, so the check is per provider.
 *
 * Faz 2.4 marketplace settlement: a restaurant with an ACTIVE sub-merchant registration gets its
 * basket item split — `subMerchantPrice` is the payment minus the platform's commission (cents
 * math, so the two parts always sum back to the exact price). Without settlement the item stays
 * on the platform account: the simulator accepts that, iyzipico refuses it (the restaurant must
 * finish its payout registration before it can be paid).
 */
export function composeThreeDsBuyer(
  payment: Payment,
  order: { id: string; status: OrderStatus; totalAmount: string; deliveryAddress?: string | null },
  buyer: BuyerProfile,
  providerName: string,
  settlement: { subMerchantKey: string } | null,
  commissionRate = 0.1,
): { buyer: BuyerDetails; billingAddress: AddressDetails; shippingAddress: AddressDetails; basketItems: BasketItem[] } {
  if (providerName === 'iyzico' && !buyer.phone) {
    throw new BadRequestError('Profilinizde doğrulanmış bir telefon numarası yok; ödeme için gereklidir.');
  }
  if (providerName === 'iyzico' && !buyer.city) {
    throw new BadRequestError('Profilinizde şehir bilgisi yok; ödeme için gereklidir.');
  }
  const [name = buyer.fullName, ...rest] = buyer.fullName.trim().split(/\s+/);
  const address = buyer.address?.trim() || order.deliveryAddress?.trim() || 'Adres kayıtlı değil';
  const city = buyer.city?.trim() || 'Belirtilmemiş';
  return {
    buyer: {
      id: buyer.id,
      name,
      surname: rest.join(' ') || buyer.fullName,
      identityNumber: '11111111111',
      email: buyer.email,
      gsmNumber: buyer.phone ?? '',
      registrationAddress: address,
      city,
      country: 'Türkiye',
    },
    billingAddress: { address, contactName: buyer.fullName, city, country: 'Türkiye' },
    shippingAddress: { address, contactName: buyer.fullName, city, country: 'Türkiye' },
    // One item carries the whole order, so prices always sum to the payment; the marketplace split
    // rides on that item via the restaurant's sub-merchant registration (Faz 2.4).
    basketItems: [
      {
        id: `${order.id}:total`,
        name: `Sipariş ${order.id.slice(0, 8)}`,
        category1: 'Yemek',
        itemType: 'PHYSICAL',
        price: payment.amount,
        ...(settlement ? { subMerchantKey: settlement.subMerchantKey, subMerchantPrice: subMerchantShare(payment.amount, commissionRate) } : {}),
      },
    ],
  };
}

/**
 * Faz 2.4: the restaurant's share of a TRY price after the platform's commission — in cents, so
 * `share + commission` always equals the price exactly, at every rate.
 */
export function subMerchantShare(amount: string, commissionRate: number): string {
  const cents = Math.round(Number(amount) * 100);
  if (!Number.isInteger(cents) || cents <= 0) throw new BadRequestError(`Geçersiz ödeme tutarı: ${amount}`);
  const shareCents = cents - Math.round(cents * commissionRate);
  return (shareCents / 100).toFixed(2);
}

/** Faz 3.1 / Order 360: the refund card of the panel's order detail screen. */
export interface AdminPaymentRefundView {
  id: string;
  amount: string;
  reason: string | null;
  initiatedBy: string;
  source: string;
  createdAt: Date;
}

/** Who ended an order, as order.cancelled carries it, to the refund's initiator. */
const REFUND_INITIATORS: Record<string, RefundInitiator> = {
  CUSTOMER: RefundInitiator.CUSTOMER,
  RESTAURANT: RefundInitiator.RESTAURANT,
  SYSTEM: RefundInitiator.SYSTEM,
};

/** Why an order was cancelled and by whom, for the refund it triggers. */
export interface CancelledOrder {
  orderId: string;
  cancelledBy?: string | null;
  cancellationReason?: string | null;
  /** What reported it, e.g. `order.cancelled:<eventId>`. */
  source: string;
}

/** How long a request may hold the side-effects lease before another retry can take over. */
export const SIDE_EFFECTS_LEASE_MS = 30_000;

/** #18: why a payment abandoned in PROCESSING ends FAILED. True for the simulator: nothing was charged. */
export const ABANDONED_PROCESSING_REASON = 'Payment processing was interrupted, so you were not charged.';

/** #201: the answer to `simulateFailure` when PAYMENT_TEST_HOOKS is off. */
export const SIMULATE_FAILURE_DISABLED = 'simulateFailure is a test hook and is disabled';

/** What to do when side effects are owed but another request holds the lease. */
type OnBusy = 'return' | 'conflict';

/** Deterministic eventId: the same (payment, event type) always yields the same id. */
export function paymentEventId(paymentId: string, eventType: PaymentEventType): string {
  return uuidv5(`${paymentId}:${eventType}`, PAYMENT_EVENT_NAMESPACE);
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly payments: PaymentsRepository,
    private readonly orderClient: OrderServiceClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly kafkaProducer: KafkaProducerService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly userClient: UserServiceClient,
    private readonly webhookEvents: PaymentWebhookEventsRepository,
    private readonly settlementClient: RestaurantSettlementClient,
  ) {}

  /**
   * Creates the order's payment.
   *
   * - One active payment per order is enforced by the database
   *   (`UQ_payments_active_order`), so concurrent requests cannot both succeed.
   * - With an `Idempotency-Key`, repeating the request returns the original
   *   payment (and finishes any side effects a previous attempt left undone)
   *   instead of failing.
   */
  async createPayment(
    customerId: string,
    dto: CreatePaymentDto,
    authHeader: string,
    idempotencyKey?: string,
  ): Promise<Payment> {
    // Replay check first: after the first attempt the order is PAYMENT_PENDING,
    // so the order-status check below would reject a legitimate retry.
    if (idempotencyKey) {
      const prior = await this.payments.findByIdempotencyKey(customerId, idempotencyKey);
      if (prior) return this.replayCreate(prior, dto);
    }

    const order = await this.orderClient.getOrder(dto.orderId, authHeader);

    if (order.customerId !== customerId) {
      throw new ForbiddenError('You do not own this order');
    }
    if (order.status !== OrderStatus.CREATED) {
      throw new ConflictError(`Order ${dto.orderId} is not awaiting payment (status ${order.status})`);
    }

    // Fast path for a clear error. Not a guarantee: the unique index below is.
    const existing = await this.payments.findLatestByOrder(dto.orderId);
    if (existing && ACTIVE_PAYMENT_STATUSES.includes(existing.status)) {
      throw new ConflictError(`Order ${dto.orderId} already has an active payment`);
    }

    let payment: Payment;
    try {
      payment = await this.payments.create({
        orderId: dto.orderId,
        customerId,
        amount: order.totalAmount,
        idempotencyKey: idempotencyKey ?? null,
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      // Lost a race. If it was a concurrent retry with the same key, return the winner.
      if (idempotencyKey) {
        const winner = await this.payments.findByIdempotencyKey(customerId, idempotencyKey);
        if (winner) return this.replayCreate(winner, dto);
      }
      if (isUniqueViolation(err, UQ_PAYMENTS_ACTIVE_ORDER) || !idempotencyKey) {
        throw new ConflictError(`Order ${dto.orderId} already has an active payment`);
      }
      throw new ConflictError('Idempotency-Key conflict, please retry');
    }

    return this.completeSideEffects(payment);
  }

  /**
   * Processes a payment. Safe to retry after a client timeout:
   * - PENDING → moves to PROCESSING via an atomic compare-and-set, so only one
   *   concurrent request settles the payment.
   * - PROCESSING → another request is settling it; 409 Conflict.
   * - COMPLETED / FAILED → returns the terminal result; only side effects that
   *   previously failed (Kafka publish, order update) are re-attempted.
   */
  async processPayment(paymentId: string, requesterId: string, dto: ProcessPaymentDto): Promise<Payment> {
    // #201: forcing an outcome is a test hook. Without it any client could make every payment succeed.
    if (dto.simulateFailure !== undefined && !this.config.paymentTestHooks) {
      throw new BadRequestError(SIMULATE_FAILURE_DISABLED);
    }
    const payment = await this.findOrThrow(paymentId);

    if (payment.customerId !== requesterId) {
      throw new ForbiddenError('You do not own this payment');
    }

    if (this.isSettled(payment.status)) {
      return this.completeSideEffects(payment);
    }

    // #18: each claim has its own token; only the current holder can settle the payment.
    const token = randomUUID();
    if (payment.status === PaymentStatus.PROCESSING) {
      // Another request holds the claim, unless it was abandoned (crashed or timed out): take it over.
      if (!(await this.payments.reclaimExpiredProcessing(paymentId, token, this.config.processingTimeoutMs))) {
        throw new ConflictError(`Payment ${paymentId} is already being processed`);
      }
      this.logger.warn(`Took over the abandoned processing claim of payment ${paymentId}`);
      return this.settle(paymentId, token, dto.simulateFailure);
    }

    this.assertTransition(payment.status, PaymentStatus.PROCESSING);

    // The order must be PAYMENT_PENDING before it can move to CONFIRMED/FAILED.
    // If creation's side effects failed earlier, finish them now; if another
    // request is finishing them, ask the client to retry rather than race it.
    const ready = await this.completeSideEffects(payment, 'conflict');
    if (this.hasOwedSideEffects(ready)) {
      throw new ConflictError(`Payment ${paymentId} is being finalized, please retry`);
    }

    const claimed = await this.payments.claimProcessing(paymentId, token);
    if (!claimed) {
      const current = await this.findOrThrow(paymentId);
      if (this.isSettled(current.status)) return this.completeSideEffects(current);
      if (current.status === PaymentStatus.PROCESSING) {
        throw new ConflictError(`Payment ${paymentId} is already being processed`);
      }
      throw new InvalidStateTransitionError('Payment', current.status, PaymentStatus.PROCESSING);
    }

    return this.settle(paymentId, token, dto.simulateFailure);
  }

  /**
   * Decides the outcome and settles the payment as the holder of claim `token`. A request whose claim
   * was taken over in the meantime writes nothing and returns what the new holder settled.
   *
   * The outcome is simulated. A real gateway must look the charge up by its idempotency key here
   * instead of charging again, so a taken-over claim can never charge twice (docs/services/payment-service.md).
   */
  private async settle(paymentId: string, token: string, simulateFailure?: boolean): Promise<Payment> {
    // Faz 2 (#223): whoever moves money is behind the PaymentProvider port. A throw (network) leaves
    // the payment PROCESSING for a retry or takeover (#18); the outcome is the provider's answer.
    const payment = await this.findOrThrow(paymentId);
    const outcome = await this.provider.charge({
      paymentId,
      orderId: payment.orderId,
      customerId: payment.customerId,
      amount: payment.amount,
      currency: 'TRY',
      simulatedOutcome: simulateFailure === undefined ? undefined : simulateFailure ? 'fail' : 'succeed',
    });
    return this.settleByOutcome(paymentId, token, outcome);
  }

  /**
   * Faz 2.3 (#223): settles a claimed PROCESSING payment by a provider outcome — the common tail of
   * a direct charge and a 3DS completion. Fenced by the claim token; the loser of a race returns
   * what the winner settled. Reconciliation data (e.g. itemTransactions) is stored best-effort.
   */
  private async settleByOutcome(paymentId: string, token: string, outcome: ChargeResult): Promise<Payment> {
    const target = outcome.succeeded ? PaymentStatus.COMPLETED : PaymentStatus.FAILED;
    this.assertTransition(PaymentStatus.PROCESSING, target);

    const settled = await this.payments.settleProcessing(paymentId, token, target, outcome.succeeded ? undefined : outcome.refusalReason);
    if (!settled) {
      const current = await this.findOrThrow(paymentId);
      if (this.isSettled(current.status)) return this.completeSideEffects(current);
      if (current.status === PaymentStatus.PROCESSING) {
        throw new ConflictError(`Payment ${paymentId} is being processed by another request`);
      }
      throw new InvalidStateTransitionError('Payment', current.status, target);
    }
    if (outcome.providerData) {
      await this.payments.updateProviderData(paymentId, outcome.providerData).catch((err: Error) => {
        this.logger.warn(`Could not store provider data of payment ${paymentId}: ${err.message}`);
      });
    }

    return this.completeSideEffects(await this.findOrThrow(paymentId));
  }

  /**
   * #18: payments left in PROCESSING for longer than `olderThanMs` (their request crashed and the
   * customer never retried) are taken over and settled FAILED, "not charged". That is true for the
   * simulator, which charges nothing until it settles; with a real gateway this step must ask the
   * provider for the charge's outcome instead. Then the usual side effects run: payment.failed, the
   * order moves to FAILED and the customer is told. Returns how many were recovered.
   */
  async recoverAbandonedProcessing(olderThanMs: number, limit: number): Promise<number> {
    const abandoned = await this.payments.findAbandonedProcessing(olderThanMs, limit);
    let recovered = 0;
    for (const payment of abandoned) {
      const token = randomUUID();
      if (!(await this.payments.reclaimExpiredProcessing(payment.id, token, olderThanMs))) continue;
      if (!(await this.payments.settleProcessing(payment.id, token, PaymentStatus.FAILED, ABANDONED_PROCESSING_REASON))) continue;
      recovered++;
      this.logger.warn(`Payment ${payment.id} was abandoned in PROCESSING; settled FAILED (not charged)`);
      try {
        await this.completeSideEffects(await this.findOrThrow(payment.id));
      } catch (err) {
        // Owed, not lost: finishOwedSideEffects picks it up on a later tick.
        this.logger.warn(`Side effects of recovered payment ${payment.id} are still owed: ${(err as Error).message}`);
      }
    }
    return recovered;
  }

  async getStatus(paymentId: string, requesterId: string, requesterRole: UserRole): Promise<Payment> {
    const payment = await this.findOrThrow(paymentId);
    if (requesterRole !== UserRole.ADMIN && payment.customerId !== requesterId) {
      throw new ForbiddenError('You do not have access to this payment');
    }
    return payment;
  }

  /**
   * A support refund of a COMPLETED payment (ADMIN only). Customers never refund directly: their
   * refunds come from cancelling before preparation (#53/#56, refundCancelledOrder). Repeating it
   * returns the refunded payment.
   */
  async refund(paymentId: string, requesterId: string, requesterRole: UserRole, reason?: string): Promise<Payment> {
    if (requesterRole !== UserRole.ADMIN) {
      throw new ForbiddenError('Refunds can only be issued by support');
    }
    const payment = await this.findOrThrow(paymentId);
    return this.refundPayment(payment, {
      initiatedBy: RefundInitiator.SUPPORT,
      requestedBy: requesterId,
      reason: reason?.trim() || 'Refunded by support.',
      source: 'support',
    });
  }

  /** Faz 3.1 / Order 360: the order's latest payment, for the panel's payment card. */
  async findLatestByOrderForStaff(orderId: string): Promise<Payment> {
    const payment = await this.payments.findLatestByOrder(orderId);
    if (!payment) throw new NotFoundError(`Order ${orderId} has no payment`);
    return payment;
  }

  /** Faz 3.1 / Order 360: the payment's refund if any, PSP internals stripped. */
  async findRefundForStaff(paymentId: string): Promise<AdminPaymentRefundView | null> {
    const refund = await this.payments.findRefundByPayment(paymentId);
    if (!refund) return null;
    return {
      id: refund.id,
      amount: refund.amount,
      reason: refund.reason,
      initiatedBy: refund.initiatedBy,
      source: refund.source,
      createdAt: refund.createdAt,
    };
  }

  /**
   * #56: an order was cancelled. If its payment collected money, refund all of it (items + delivery
   * fee). A payment still PENDING/PROCESSING is refunded when it completes (completeSideEffects); no
   * payment or a FAILED one collected nothing. Idempotent: a redelivered event finds REFUNDED.
   */
  async refundCancelledOrder(cancelled: CancelledOrder): Promise<Payment | null> {
    const payment = await this.payments.findCollectedByOrder(cancelled.orderId);
    if (!payment) return null;
    return this.refundPayment(payment, {
      initiatedBy: REFUND_INITIATORS[cancelled.cancelledBy ?? ''] ?? RefundInitiator.SYSTEM,
      requestedBy: null,
      reason: (cancelled.cancellationReason?.trim() || 'The order was cancelled.').slice(0, 300),
      source: cancelled.source.slice(0, 120),
    });
  }

  /** The payment's refund record: for the paying customer and support only. */
  async getRefund(paymentId: string, requesterId: string, requesterRole: UserRole): Promise<Refund> {
    await this.getStatus(paymentId, requesterId, requesterRole);
    const refund = await this.payments.findRefundByPayment(paymentId);
    if (!refund) throw new NotFoundError(`Payment ${paymentId} has not been refunded`);
    return refund;
  }

  /**
   * Faz 2.3 (ADR-003): starts the customer's mandatory 3D Secure flow. Composes the PSP's buyer,
   * addresses and basket from the platform's own records, initializes with the provider, and
   * records the PSP's payment id on the (still PENDING) payment. The customer is shown
   * `threeDSHtmlContent`; their return posts to the callback URL, which completes the charge.
   */
  async initializeThreeDs(customerId: string, paymentId: string): Promise<{ payment: Payment; threeDSHtmlContent: string }> {
    const payment = await this.findOrThrow(paymentId);
    if (payment.customerId !== customerId) {
      throw new ForbiddenError('You do not own this payment');
    }
    if (this.isSettled(payment.status)) {
      throw new ConflictError(`Payment ${paymentId} is already settled (${payment.status})`);
    }
    if (payment.status !== PaymentStatus.PENDING) {
      throw new ConflictError(`Payment ${paymentId} is being processed`);
    }
    // The order must be PAYMENT_PENDING and have no owed side effects, exactly like processPayment.
    const ready = await this.completeSideEffects(payment, 'conflict');
    if (this.hasOwedSideEffects(ready)) {
      throw new ConflictError(`Payment ${paymentId} is being finalized, please retry`);
    }

    const order = await this.orderClient.getOrderAsSystem(payment.orderId);
    const [buyer, settlement, restaurantRate] = await Promise.all([
      this.userClient.getBuyer(customerId),
      // Bakım/devre dışı durumunda yerleşim yok sayılır: simülatör kabul eder, iyzipico aşağıda zorunlu kılar.
      this.settlementClient.getSettlement(order.restaurantId).catch(() => null),
      // Faz 5.4: the restaurant's own rate wins; null = the platform default. The effective
      // rate is snapshotted on the order so a later rate change never rewrites this payment's split.
      this.settlementClient.getCommissionRate(order.restaurantId).catch(() => null),
    ]);
    const effectiveRate = restaurantRate ?? this.config.commissionRate;
    // Faz 2.4: iyzipico is a marketplace — every basket item must settle somewhere. Without the
    // restaurant's ACTIVE registration the charge would stay on the platform account, which the
    // PSP refuses; the customer should not be the one discovering that.
    if (this.provider.name === 'iyzico' && (!settlement || !settlement.subMerchantKey)) {
      throw new BadRequestError('Restoranın ödeme altyapısı kaydı tamamlanmamış; şimdilik ödeme alamıyor.');
    }
    const composed = composeThreeDsBuyer(
      payment,
      order,
      buyer,
      this.provider.name,
      settlement?.subMerchantKey ? { subMerchantKey: settlement.subMerchantKey } : null,
      effectiveRate,
    );

    const result = await this.provider.initialize3ds({
      paymentId: payment.id,
      orderId: payment.orderId,
      amount: payment.amount,
      currency: 'TRY',
      callbackUrl: `${this.config.paymentPublicBaseUrl}/payments/iyzico/callback?paymentId=${payment.id}`,
      ...composed,
    });
    if (!result.succeeded || !result.threeDSHtmlContent) {
      throw new BadRequestError(result.refusalReason ?? '3D Secure initialization failed');
    }
    if (!(await this.payments.saveProviderInit(payment.id, this.provider.name, result.providerPaymentId!))) {
      throw new ConflictError(`Payment ${paymentId} is no longer awaiting 3D Secure initialization`);
    }
    // Faz 5.4: freeze the split this charge was priced with (idempotent: first write wins).
    await this.payments.saveCommissionSnapshot(
      payment.id,
      effectiveRate,
      composed.basketItems[0]?.subMerchantPrice ?? null,
    );
    this.logger.log(`3DS initialized: payment ${payment.id} of order ${payment.orderId} (${this.provider.name} ${result.providerPaymentId}; commission ${(effectiveRate * 100).toFixed(1)}%)`);
    return { payment: await this.findOrThrow(paymentId), threeDSHtmlContent: result.threeDSHtmlContent };
  }

  /**
   * Faz 2.3: the customer's browser returned from the bank page. The query parameter is ours (the
   * callback URL we composed); the bank's form fields are deliberately not trusted — the outcome
   * comes from the provider's completion call, which validates the real 3DS session. Idempotent:
   * a settled payment just returns its state.
   */
  async completeThreeDs(paymentId: string): Promise<Payment> {
    const payment = await this.findOrThrow(paymentId);
    if (this.isSettled(payment.status)) return this.completeSideEffects(payment);
    if (!payment.providerPaymentId) {
      throw new ConflictError(`Payment ${paymentId} has no 3D Secure session to complete`);
    }

    if (payment.status === PaymentStatus.PROCESSING) {
      const token = randomUUID();
      if (!(await this.payments.reclaimExpiredProcessing(paymentId, token, this.config.processingTimeoutMs))) {
        throw new ConflictError(`Payment ${paymentId} is already being processed`);
      }
      return this.settleThreeDs(paymentId, token);
    }

    const ready = await this.completeSideEffects(payment, 'conflict');
    if (this.hasOwedSideEffects(ready)) {
      throw new ConflictError(`Payment ${paymentId} is being finalized, please retry`);
    }
    const token = randomUUID();
    if (!(await this.payments.claimProcessing(paymentId, token))) {
      const current = await this.findOrThrow(paymentId);
      if (this.isSettled(current.status)) return this.completeSideEffects(current);
      throw new ConflictError(`Payment ${paymentId} is already being processed`);
    }
    return this.settleThreeDs(paymentId, token);
  }

  private async settleThreeDs(paymentId: string, token: string): Promise<Payment> {
    const payment = await this.findOrThrow(paymentId);
    const outcome = await this.provider.complete3ds({ paymentId, providerPaymentId: payment.providerPaymentId! });
    return this.settleByOutcome(paymentId, token, outcome);
  }

  /**
   * Faz 2.3 (ADR-003): a provider webhook. The signature is verified first; every verified event
   * is recorded exactly once (redeliveries are no-ops). The webhook is a trigger, not the source
   * of truth (docs.iyzico.com): a SUCCESS event only completes a charge whose claim was left
   * behind (the callback is the primary completion path); refunds stay platform-driven.
   */
  async processWebhook(payload: WebhookPayload, signature: string): Promise<{ firstTime: boolean; acted: boolean }> {
    if (!this.provider.verifyWebhook(payload, signature)) {
      throw new UnauthorizedError('Invalid webhook signature');
    }
    const recorded = await this.webhookEvents.record({
      provider: this.provider.name,
      eventType: payload.iyziEventType,
      providerPaymentId: payload.paymentId,
      paymentConversationId: payload.paymentConversationId,
      status: payload.status,
      signature,
      payload: { ...payload },
    });
    if (!recorded.event) return { firstTime: false, acted: false };

    let acted = false;
    try {
      const payment = await this.payments.findByProviderPaymentId(payload.paymentId);
      if (payment && payment.id === payload.paymentConversationId) {
        if (this.isSettled(payment.status)) {
          acted = true; // a terminal payment needs no action; the record is the audit trail
        } else if (payment.status === PaymentStatus.PROCESSING && payload.status.toUpperCase() === 'SUCCESS') {
          const token = randomUUID();
          if (await this.payments.reclaimExpiredProcessing(payment.id, token, this.config.processingTimeoutMs)) {
            this.logger.warn(`Webhook ${payload.iyziEventType} took over the stale claim of payment ${payment.id}`);
            await this.settleThreeDs(payment.id, token);
            acted = true;
          }
        } else {
          this.logger.log(`Webhook ${payload.iyziEventType} (${payload.status}) needs no action on payment ${payment.id} (${payment.status})`);
          acted = true;
        }
      } else {
        this.logger.warn(`Webhook ${payload.iyziEventType} for unknown paymentConversationId ${payload.paymentConversationId}`);
        acted = true;
      }
      await this.webhookEvents.markProcessed(recorded.event.id);
    } catch (err) {
      // The event stays recorded with processedAt null: the reconciliation sweep (Faz 3) retries it.
      this.logger.warn(`Webhook ${payload.iyziEventType} of payment ${payload.paymentConversationId} could not be acted on: ${(err as Error).message}`);
    }
    return { firstTime: true, acted };
  }

  /**
   * Finishes side effects that a failed or crashed request left owed (e.g. a refund whose event
   * could not be published while another request held the lease). Safe to run anywhere, any time:
   * each payment's side effects are leased and tracked per status.
   */
  async finishOwedSideEffects(idleMs: number, limit: number): Promise<number> {
    const owed = await this.payments.findWithOwedSideEffects(idleMs, limit);
    let finished = 0;
    for (const payment of owed) {
      try {
        await this.completeSideEffects(payment);
        finished++;
      } catch (err) {
        this.logger.warn(`Side effects of payment ${payment.id} (${payment.status}) are still owed: ${(err as Error).message}`);
      }
    }
    return finished;
  }

  /** Refunds the whole payment once, then publishes payment.refunded (also on a repeat, if still owed). */
  private async refundPayment(payment: Payment, details: RefundDetails): Promise<Payment> {
    if (payment.status === PaymentStatus.COMPLETED) {
      // Faz 2 (#223): the provider must actually refund, idempotently by payment id, before the
      // platform records it. A refusal keeps the payment COMPLETED and is reported to the caller.
      const refund = await this.provider.refund({
        paymentId: payment.id,
        orderId: payment.orderId,
        amount: payment.amount,
        currency: 'TRY',
        reason: details.reason,
        // Faz 2.3: kalem bazlı iade (önerilen biçim) için sağlayıcının kalemleri, işlemden saklanmışsa.
        transactions: (payment.providerData?.itemTransactions as { paymentTransactionId: string; price: string }[] | undefined) ?? undefined,
      });
      if (!refund.succeeded) {
        throw new BadRequestError(`The payment provider refused the refund: ${refund.refusalReason ?? 'unknown reason'}`);
      }
    }
    const outcome = await this.payments.refundOnce(payment.id, details);
    if (outcome === 'missing') throw new NotFoundError(`Payment ${payment.id} not found`);
    const current = await this.findOrThrow(payment.id);
    if (outcome === 'not-refundable') {
      throw new InvalidStateTransitionError('Payment', current.status, PaymentStatus.REFUNDED);
    }
    if (outcome === 'refunded') {
      this.logger.log(`Refunded payment ${payment.id} of order ${payment.orderId} (${details.initiatedBy}: ${details.source})`);
    }
    return this.completeSideEffects(current);
  }

  /** Validates that a replayed idempotency key is being reused for the same order. */
  private replayCreate(prior: Payment, dto: CreatePaymentDto): Promise<Payment> {
    if (prior.orderId !== dto.orderId) {
      throw new ConflictError('Idempotency-Key was already used for a different order');
    }
    return this.completeSideEffects(prior);
  }

  /**
   * Performs the Kafka publish and order update owed for the payment's current
   * status, each at most once per status (tracked by `publishedEventStatus` /
   * `orderSyncedStatus`), under a short lease so concurrent retries don't both
   * perform them. If a step fails the error propagates, the payment keeps its
   * state, and the next retry resumes from the step that failed.
   *
   * When another request holds the lease: `onBusy: 'return'` returns the payment
   * as-is (its status is already final); `'conflict'` throws a retryable 409.
   */
  private async completeSideEffects(payment: Payment, onBusy: OnBusy = 'return'): Promise<Payment> {
    if (!this.hasOwedSideEffects(payment)) return payment;

    const lease = await this.payments.acquireSideEffectsLease(payment.id, SIDE_EFFECTS_LEASE_MS);
    if (!lease) {
      if (onBusy === 'conflict') {
        throw new ConflictError(`Payment ${payment.id} is being finalized, please retry`);
      }
      return payment;
    }

    let cancelledOrder: OrderDto | null = null;
    try {
      // Re-read under the lease: a previous holder may have finished some steps.
      const current = await this.findOrThrow(payment.id);
      const effects = SIDE_EFFECTS[current.status];
      if (!effects) return current;

      if (current.publishedEventStatus !== current.status) {
        const refundId =
          current.status === PaymentStatus.REFUNDED ? (await this.payments.findRefundByPayment(current.id))?.id : undefined;
        const event: PaymentEvent = {
          eventId: paymentEventId(current.id, effects.eventType),
          eventType: effects.eventType,
          timestamp: new Date().toISOString(),
          correlationId: generateCorrelationId(),
          payload: {
            paymentId: current.id,
            orderId: current.orderId,
            customerId: current.customerId,
            amount: parseFloat(current.amount),
            status: current.status,
            ...(refundId ? { refundId } : {}),
            // Faz 5.4: carry the frozen split so order-service can snapshot it on the order.
            ...(current.commissionRate !== null && current.commissionRate !== undefined
              ? { commissionRate: current.commissionRate }
              : {}),
            ...(current.subMerchantPrice !== null && current.subMerchantPrice !== undefined
              ? { subMerchantPrice: parseFloat(current.subMerchantPrice) }
              : {}),
          },
        };
        await this.kafkaProducer.publish(TOPICS.PAYMENT_EVENTS, event);
        if (!(await this.payments.markEventPublished(current.id, current.status, lease))) {
          // #19: our lease expired and was taken over. The event is out (its eventId is deterministic,
          // so a re-publish is deduplicated); the new holder records it and does the rest.
          return this.leaseLost(payment.id, 'event marker');
        }
      }

      if (current.orderSyncedStatus !== current.status) {
        if (effects.orderStatus) cancelledOrder = await this.syncOrder(current, effects.orderStatus);
        if (!(await this.payments.markOrderSynced(current.id, current.status, lease))) {
          // The new holder repeats the order update (a same-status update is a no-op) and any refund.
          return this.leaseLost(payment.id, 'order sync marker');
        }
      }
    } finally {
      await this.payments.releaseSideEffectsLease(payment.id, lease);
    }

    if (cancelledOrder) {
      // #56 rule 5: the payment completed after its order was cancelled. Never keep that money.
      return this.refundPayment(payment, {
        initiatedBy: REFUND_INITIATORS[cancelledOrder.cancelledBy ?? ''] ?? RefundInitiator.SYSTEM,
        requestedBy: null,
        reason: 'The order was cancelled before the payment completed.',
        source: 'payment.completed-after-cancel',
      });
    }
    return this.findOrThrow(payment.id);
  }

  /** #19: a stale lease holder stops writing and returns the payment as the new holder leaves it. */
  private async leaseLost(paymentId: string, step: string): Promise<Payment> {
    this.logger.warn(`Side-effects lease of payment ${paymentId} was taken over; not writing the ${step}`);
    return this.findOrThrow(paymentId);
  }

  /**
   * Moves the order to the status this payment implies. order-service's payment.failed consumer
   * converges the order to the same FAILED status, and a same-status update is a no-op there, so
   * the two writers never disagree. Two legitimate conflicts are left, both because the customer
   * cancelled while the payment was still pending:
   * - the payment was then declined: the order is already closed, nothing to sync;
   * - the payment then completed: the order is returned so the caller refunds it (#56). Any other
   *   conflict for a COMPLETED payment is an error and stays visible.
   */
  private async syncOrder(payment: Payment, orderStatus: OrderStatus): Promise<OrderDto | null> {
    try {
      await this.orderClient.updateOrderStatus(payment.orderId, orderStatus);
      return null;
    } catch (err) {
      const settled = payment.status === PaymentStatus.FAILED || payment.status === PaymentStatus.COMPLETED;
      if (!(err instanceof ConflictError) || !settled) throw err;
      const order = await this.orderClient.getOrderAsSystem(payment.orderId);
      if (payment.status === PaymentStatus.COMPLETED) {
        if (order.status !== OrderStatus.CANCELLED) throw err;
        this.logger.warn(`Payment ${payment.id} completed after order ${payment.orderId} was cancelled; refunding it`);
        return order;
      }
      if (!TERMINAL_ORDER_STATUSES.includes(order.status)) throw err;
      this.logger.warn(
        `Payment ${payment.id} failed after order ${payment.orderId} was already ${order.status}; nothing to sync`,
      );
      return null;
    }
  }

  private hasOwedSideEffects(payment: Payment): boolean {
    if (!SIDE_EFFECTS[payment.status]) return false;
    return payment.publishedEventStatus !== payment.status || payment.orderSyncedStatus !== payment.status;
  }

  private isSettled(status: PaymentStatus): boolean {
    return status === PaymentStatus.COMPLETED || status === PaymentStatus.FAILED;
  }

  private assertTransition(from: PaymentStatus, to: PaymentStatus): void {
    if (!isTransitionAllowed(PAYMENT_TRANSITIONS, from, to)) {
      throw new InvalidStateTransitionError('Payment', from, to);
    }
  }


  private async findOrThrow(id: string): Promise<Payment> {
    const payment = await this.payments.findById(id);
    if (!payment) {
      throw new NotFoundError(`Payment ${id} not found`);
    }
    return payment;
  }
}
