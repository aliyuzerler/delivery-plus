import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, FindOptionsWhere } from 'typeorm';
import { BaseEvent, OrderStatus, TOPICS, stageEvent } from '@food-delivery/shared';
import { OrderStatusHistory } from '../entities/order-status-history.entity';
import { Order } from '../entities/order.entity';
import { OrderItem } from '../entities/order-item.entity';
import { PricingSnapshot } from '../common/pricing';

/** Drop-off address snapshot stored on a new order. */
export interface DeliveryAddress {
  address: string;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** Builds the event describing the change from the order as written (staged in the same transaction). */
export type OrderEventBuilder = (order: Order) => BaseEvent<unknown>;

export interface NewOrderItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
}

@Injectable()
export class OrdersRepository {
  constructor(
    @InjectRepository(Order)
    private readonly repo: Repository<Order>,
  ) {}

  findById(id: string): Promise<Order | null> {
    return this.repo.findOne({ where: { id } });
  }

  async create(
    customerId: string,
    restaurantId: string,
    items: NewOrderItem[],
    pricing: PricingSnapshot,
    idempotencyKey: string | undefined,
    delivery: DeliveryAddress,
    event: OrderEventBuilder,
    customerFirstName: string | null = null,
    deliveryZone: { deliveryZoneId: string; deliveryZoneName: string; deliveryZoneFee: string } | null = null,
  ): Promise<Order> {
    const order = this.repo.create({
      customerFirstName,
      customerId,
      restaurantId,
      status: OrderStatus.CREATED,
      totalAmount: pricing.totalAmount,
      subtotalAmount: pricing.subtotalAmount,
      deliveryZoneId: deliveryZone?.deliveryZoneId ?? null,
      deliveryZoneName: deliveryZone?.deliveryZoneName ?? null,
      deliveryZoneFee: deliveryZone?.deliveryZoneFee ?? null,
      deliveryFee: pricing.deliveryFee,
      driverFeeShare: pricing.driverFeeShare,
      platformFeeShare: pricing.platformFeeShare,
      driverCancelFeeShare: pricing.driverCancelFeeShare,
      idempotencyKey: idempotencyKey ?? null,
      deliveryAddress: delivery.address,
      deliveryNotes: delivery.notes,
      deliveryLatitude: delivery.latitude,
      deliveryLongitude: delivery.longitude,
      items: items.map(
        (item) =>
          ({
            menuItemId: item.menuItemId,
            name: item.name,
            price: item.price.toFixed(2),
            quantity: item.quantity,
          }) as OrderItem,
      ),
    });
    // The order, its order.created event and the first timeline row commit together (#98, #217).
    return this.repo.manager.transaction(async (manager) => {
      const saved = await manager.getRepository(Order).save(order);
      await stageEvent(manager, TOPICS.ORDER_EVENTS, event(saved));
      await recordHistory(manager, saved.id, { kind: 'STATUS', toStatus: OrderStatus.CREATED, actorId: order.customerId, actorRole: 'CUSTOMER' });
      return saved;
    });
  }

  /**
   * Faz 3.3 / #307): one restaurant's per-Istanbul-day counts for the staff stats view. Revenue is
   * the DELIVERED orders' total amounts on the ORDER's day (order-day based, labeled as such).
   */
  async findRestaurantDailyStats(restaurantId: string, fromIso: string): Promise<{ date: string; orders: number; delivered: number; cancelled: number; revenue: string }[]> {
    return (await this.repo.query(
      `SELECT to_char(("o"."createdAt" AT TIME ZONE 'Europe/Istanbul')::date, 'YYYY-MM-DD') AS "date",
              count(*)::int AS "orders",
              count(*) FILTER (WHERE "o"."status" = 'DELIVERED')::int AS "delivered",
              count(*) FILTER (WHERE "o"."status" = 'CANCELLED')::int AS "cancelled",
              COALESCE(sum("o"."totalAmount") FILTER (WHERE "o"."status" = 'DELIVERED'), 0)::text AS "revenue"
        FROM "orders" "o"
        WHERE "o"."restaurantId" = $1 AND "o"."createdAt" >= $2::timestamptz
        GROUP BY 1 ORDER BY 1`,
      [restaurantId, fromIso],
    )) as { date: string; orders: number; delivered: number; cancelled: number; revenue: string }[];
  }

  /** #307: average CONFIRMED → READY_FOR_PICKUP seconds over the window, from the status timeline (#217). */
  async findRestaurantAvgPrepSeconds(restaurantId: string, fromIso: string): Promise<number | null> {
    const [row] = (await this.repo.query(
      `SELECT AVG(EXTRACT(EPOCH FROM (ready."createdAt" - confirmed."createdAt")))::float AS "avgSeconds"
        FROM "order_status_history" ready
        JOIN "order_status_history" confirmed
          ON confirmed."orderId" = ready."orderId" AND confirmed."toStatus" = 'CONFIRMED'
        JOIN "orders" "o" ON "o"."id" = ready."orderId"
        WHERE ready."toStatus" = 'READY_FOR_PICKUP'
          AND "o"."restaurantId" = $1
          AND ready."createdAt" >= $2::timestamptz`,
      [restaurantId, fromIso],
    )) as { avgSeconds: number | null }[];
    return row?.avgSeconds ?? null;
  }

  /**
   * Faz 3.2 (#218): orders sitting in the kitchen — PREPARING or READY_FOR_PICKUP — whose last
   * change is older than `olderThan`. The ops board's "stuck in the kitchen" queue: the restaurant
   * may be slow, or the food is ready and no courier has claimed it yet.
   */
  async findStuckInKitchen(olderThan: Date, limit = 50): Promise<Order[]> {
    return this.repo
      .createQueryBuilder('o')
      .where('o.status IN (:...statuses)', { statuses: [OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP] })
      .andWhere('o.updatedAt < :olderThan', { olderThan })
      .orderBy('o.updatedAt', 'ASC')
      .take(limit)
      .getMany();
  }

  /**
   * #219: a support note on the order's timeline. Its own transaction: a note changes nothing but
   * the timeline, so there is no change to commit with.
   */
  async appendNote(orderId: string, note: string, actor: { id: string; role: string }): Promise<void> {
    await recordHistory(this.repo.manager, orderId, { kind: 'NOTE', note, actorId: actor.id, actorRole: actor.role });
  }

  findByCustomerAndIdempotencyKey(customerId: string, idempotencyKey: string): Promise<Order | null> {
    return this.repo.findOne({
      where: { customerId, idempotencyKey },
    });
  }

  /**
   * Compare-and-set: moves the order from `from` to `to` only if it is still in `from`, and stages the
   * event for the change in the same transaction (only the writer that wins stages it). Returns the
   * updated order, or null when another writer changed it first.
   */
  async updateStatus(
    id: string,
    from: OrderStatus,
    to: OrderStatus,
    event: OrderEventBuilder,
    outcome: Partial<Pick<Order, 'cancelledBy' | 'cancellationReason' | 'cancellationNote'>> = {},
    /** Who moved it (#217); kept on the timeline row that commits with the change. */
    actor: { id: string; role: string } | null = null,
    /** #219: extra writes that must commit with the change (e.g. the staff audit event). */
    inTransaction?: (manager: import('typeorm').EntityManager, updated: Order) => Promise<void>,
  ): Promise<Order | null> {
    return this.repo.manager.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const result = await orders.update({ id, status: from }, { status: to, ...outcome });
      if (!result.affected) return null;
      const updated = await orders.findOne({ where: { id } });
      if (!updated) return null;
      await stageEvent(manager, TOPICS.ORDER_EVENTS, event(updated));
      await recordHistory(manager, id, { kind: 'STATUS', fromStatus: from, toStatus: to, actorId: actor?.id ?? null, actorRole: actor?.role ?? null, reason: (outcome.cancellationReason ?? null) as string | null });
      if (inTransaction) await inTransaction(manager, updated);
      return updated;
    });
  }

  /**
   * Records the payment status learnt from a payment event (#143). Never moves backwards: PENDING only
   * fills an unknown status, and an outcome (COMPLETED / FAILED) only replaces unknown or PENDING, so
   * redelivered or out-of-order events can't undo what is known. Independent of the order status, so
   * a payment that completes after the order was cancelled is still recorded.
   */
  async recordPaymentStatus(id: string, status: string, commission?: { rate: number; amount: string }): Promise<void> {
    // Statuses only move forward: PENDING → COMPLETED/FAILED → REFUNDED (#56). REFUNDED is final, and a
    // refund can arrive without its completion ever being recorded (the order was cancelled first).
    const replaceable =
      status === 'PENDING'
        ? '"paymentStatus" IS NULL'
        : status === 'REFUNDED'
          ? '("paymentStatus" IS NULL OR "paymentStatus" <> \'REFUNDED\')'
          : '("paymentStatus" IS NULL OR "paymentStatus" = \'PENDING\')';
    // Faz 5.4: the COMPLETED event freezes the charge's commission split on the order, first
    // write wins — a replayed event never re-prices a completed order.
    const snapshot = commission
      ? ', "commissionRate" = COALESCE("commissionRate", $3), "commissionAmount" = COALESCE("commissionAmount", $4)'
      : '';
    const params: unknown[] = commission ? [status, id, commission.rate, commission.amount] : [status, id];
    await this.repo.query(`UPDATE "orders" SET "paymentStatus" = $1${snapshot} WHERE "id" = $2 AND ${replaceable}`, params);
  }

  /** The internal fee split of an order (#145); null for an unknown order. */
  findFeeSplit(
    id: string,
  ): Promise<Pick<Order, 'id' | 'deliveryFee' | 'driverFeeShare' | 'platformFeeShare' | 'driverCancelFeeShare' | 'commissionRate' | 'commissionAmount'> | null> {
    return this.repo
      .createQueryBuilder('o')
      .select(['o.id', 'o.deliveryFee'])
      .addSelect(['o.driverFeeShare', 'o.platformFeeShare', 'o.driverCancelFeeShare'])
      // Faz 5.4: the marketplace commission snapshot rides along for the 360 views.
      .addSelect(['o.commissionRate', 'o.commissionAmount'])
      .where('o.id = :id', { id })
      .getOne();
  }

  /**
   * Today's numbers for a restaurant (#154), "today" being the calendar day in Istanbul. Revenue is the
   * items' subtotal of orders that weren't cancelled or failed; the delivery fee isn't the restaurant's.
   */
  async todaySummary(restaurantId: string): Promise<{ orders: number; active: number; delivered: number; cancelled: number; revenue: string; commission: string; netRevenue: string }> {
    // "createdAt" is timestamptz: AT TIME ZONE 'Europe/Istanbul' gives its Istanbul wall-clock time directly.
    // (Converting through UTC first read that UTC time as Istanbul time, so orders placed 00:00–03:00 UTC,
    // 03:00–06:00 in Istanbul, counted as yesterday's.)
    const [row] = (await this.repo.query(
      `SELECT COUNT(*)::int AS "orders",
              COUNT(*) FILTER (WHERE "status" NOT IN ('DELIVERED', 'CANCELLED', 'FAILED'))::int AS "active",
              COUNT(*) FILTER (WHERE "status" = 'DELIVERED')::int AS "delivered",
              COUNT(*) FILTER (WHERE "status" IN ('CANCELLED', 'FAILED'))::int AS "cancelled",
              COALESCE(SUM(COALESCE("subtotalAmount", "totalAmount")) FILTER (WHERE "status" NOT IN ('CANCELLED', 'FAILED')), 0)::numeric(12,2)::text AS "revenue",
              COALESCE(SUM("commissionAmount") FILTER (WHERE "status" NOT IN ('CANCELLED', 'FAILED')), 0)::numeric(12,2)::text AS "commission",
              COALESCE(SUM(COALESCE("subtotalAmount", "totalAmount") - COALESCE("commissionAmount", 0)) FILTER (WHERE "status" NOT IN ('CANCELLED', 'FAILED')), 0)::numeric(12,2)::text AS "netRevenue"
         FROM "orders"
        WHERE "restaurantId" = $1
          AND ("createdAt" AT TIME ZONE 'Europe/Istanbul')::date = (now() AT TIME ZONE 'Europe/Istanbul')::date`,
      [restaurantId],
    )) as { orders: number; active: number; delivered: number; cancelled: number; revenue: string; commission: string; netRevenue: string }[];
    return row ?? { orders: 0, active: 0, delivered: 0, cancelled: 0, revenue: '0.00' };
  }

  async findByCustomer(
    customerId: string,
    page: number,
    limit: number,
    statuses: OrderStatus[] | null = null,
  ): Promise<[Order[], number]> {
    return this.repo.findAndCount({
      where: statuses ? { customerId, status: In(statuses) } : { customerId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  async findByRestaurant(restaurantId: string, page: number, limit: number): Promise<[Order[], number]> {
    return this.repo.findAndCount({
      where: { restaurantId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  /**
   * #212: staff list of every order. Explicit filters only (ids, status group), plus
   * a free-text `q` over the order and customer ids. No cross-service joins.
   */
  async findForAdmin(
    page: number,
    limit: number,
    options: {
      statuses?: OrderStatus[] | null;
      q?: string;
      id?: string;
      customerId?: string;
      restaurantId?: string;
      sort?: 'ASC' | 'DESC';
    } = {},
  ): Promise<[Order[], number]> {
    const where: FindOptionsWhere<Order> = {};
    if (options.statuses) where.status = In(options.statuses);
    if (options.id) where.id = options.id;
    if (options.customerId) where.customerId = options.customerId;
    if (options.restaurantId) where.restaurantId = options.restaurantId;

    // q is a free-text probe, never a leak: it only matches full ids typed by staff.
    const trimmed = options.q?.trim();
    if (trimmed) {
      const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
      if (uuidLike && !where.id) where.id = trimmed;
      else if (!uuidLike) return [[], 0];
    }

    return this.repo.findAndCount({
      where,
      order: { createdAt: options.sort === 'ASC' ? 'ASC' : 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  /**
   * #214: orders a restaurant received today, by the Istanbul calendar day (the platform's day,
   * whatever the server's time zone). Cancelled and failed orders count: staff see the demand.
   */
  /**
   * Faz 3.3 (#220), Faz 5.4: the platform's commission per Istanbul day, for payment-service's
   * finance views. `commissionAmount` (the marketplace cut of the charge, frozen at payment)
   * wins; a NULL (pre-5.4 order) falls back to the delivery-fee platform share. Grouped by the
   * ORDER's creation day (the fee split is fixed at checkout; payment-day joins live in another
   * service) — the panel labels it as order-day based.
   */
  async findCommissionDaily(fromIso: string, toIso: string): Promise<{ date: string; commissionTotal: string; orderCount: number }[]> {
    return (await this.repo.query(
      `SELECT to_char(("createdAt" AT TIME ZONE 'Europe/Istanbul')::date, 'YYYY-MM-DD') AS "date",
              COALESCE(sum(COALESCE("commissionAmount", "platformFeeShare")), 0)::text AS "commissionTotal",
              count(*)::int AS "orderCount"
        FROM "orders"
        WHERE "platformFeeShare" IS NOT NULL OR "commissionAmount" IS NOT NULL
          AND "createdAt" >= (date_trunc('day', $1::timestamptz AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul')
          AND "createdAt" <  (date_trunc('day', $2::timestamptz AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul') + interval '1 day'
        GROUP BY 1 ORDER BY 1`,
      [fromIso, toIso],
    )) as { date: string; commissionTotal: string; orderCount: number }[];
  }

  async countTodayForRestaurant(restaurantId: string, now = new Date()): Promise<number> {
    const [row] = (await this.repo.query(
      `SELECT count(*)::int AS "count" FROM "orders"
        WHERE "restaurantId" = $1
          AND "createdAt" >= (date_trunc('day', $2::timestamptz AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul')
          AND "createdAt" <  (date_trunc('day', $2::timestamptz AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul') + interval '1 day'`,
      [restaurantId, now.toISOString()],
    )) as { count: number }[];
    return row?.count ?? 0;
  }
}



/** One timeline row, in the caller's transaction (#217): commits or rolls back with the change. */
async function recordHistory(
  manager: import('typeorm').EntityManager,
  orderId: string,
  entry: { kind: 'STATUS' | 'NOTE'; fromStatus?: string | null; toStatus?: string | null; actorId?: string | null; actorRole?: string | null; reason?: string | null; note?: string | null },
): Promise<void> {
  await manager.getRepository(OrderStatusHistory).insert({
    id: crypto.randomUUID(),
    orderId,
    kind: entry.kind,
    fromStatus: entry.fromStatus ?? null,
    toStatus: entry.toStatus ?? null,
    actorId: entry.actorId ?? null,
    actorRole: entry.actorRole ?? null,
    reason: entry.reason ?? null,
    note: entry.note ?? null,
  });
}
