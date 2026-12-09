import {
  AdminAudit,
  AuditActor,
  ConflictError,
  NotFoundError,
  OrderStatus,
  UserRole,
} from '@food-delivery/shared';
import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { DeliveryServiceClient } from '../common/delivery-service.client';
import { Order } from '../entities/order.entity';
import { OrderStatusHistoryRepository } from '../repositories/order-status-history.repository';
import { OrdersRepository } from '../repositories/orders.repository';
import { ORDER_STATUS_EVENTS, orderEvent } from './orders.service';
import { outcomeFor } from '../common/order-outcome';

const SERVICE = 'order-service';

/** The order detail the panel shows: the order as stored, with its items. */
export type AdminOrderDetail = Order;

/** What a support action's answer carries: the order's status after the action. */
export interface SupportActionResult {
  orderId: string;
  status: OrderStatus;
  acted: boolean;
}

/**
 * Faz 3.1 / Order 360 (#217 + #219): what the panel's order detail screen needs — the order, its
 * timeline, and the support actions. Every action is permission-guarded at the route
 * (`support.act`), audited in the same transaction as the change (ADR 002: no reason, no action),
 * and leaves a timeline row.
 */
@Injectable()
export class AdminOrderSupportService {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly history: OrderStatusHistoryRepository,
    private readonly deliveries: DeliveryServiceClient,
  ) {}

  /** The order with its items; the list view's single-row counterpart. */
  async detail(id: string): Promise<AdminOrderDetail> {
    const order = await this.orders.findById(id);
    if (!order) throw new NotFoundError(`Order ${id} not found`);
    return order;
  }

  /** The actor-aware timeline: status changes and support notes, oldest first. */
  async timeline(id: string) {
    await this.detail(id); // 404 for unknown orders, never an empty timeline for one
    return this.history.findByOrderId(id);
  }

  /**
   * #219: support cancels the order. Deliberately NOT the generic route's window rules — this is
   * the platform deciding, with a reason that is audited. The order.cancelled event does the rest
   * exactly as for any other cancellation: payment-service refunds what was collected, and
   * delivery-service releases (and past pickup, compensates) the driver.
   */
  async cancel(actor: AuditActor, id: string, reason: string): Promise<SupportActionResult> {
    const order = await this.detail(id);
    if (order.status === OrderStatus.CANCELLED) {
      return { orderId: id, status: order.status, acted: false };
    }
    if (order.status === OrderStatus.DELIVERED) {
      throw new ConflictError('Teslim edilmiş sipariş iptal edilmez; gerekiyorsa iade verin.');
    }
    if (order.status === OrderStatus.FAILED) {
      throw new ConflictError('Başarısız (ödeme alınamayan) sipariş zaten kapandı.');
    }
    // cancelledBy is the platform (SYSTEM): the order's own record stays enum-typed (#143); the
    // staff identity behind the decision lives on the audit event and the timeline row.
    const outcome = outcomeFor(OrderStatus.CANCELLED, UserRole.ADMIN, reason)!;
    const updated = await this.orders.updateStatus(
      id,
      order.status,
      OrderStatus.CANCELLED,
      (changed) => orderEvent(changed, ORDER_STATUS_EVENTS[OrderStatus.CANCELLED]!),
      outcome,
      { id: actor.id, role: UserRole.ADMIN },
      (manager) =>
        this.audit(manager, actor, id, 'order.cancel', reason, {
          before: { status: order.status },
          after: { status: OrderStatus.CANCELLED },
        }),
    );
    if (!updated) throw new ConflictError('Sipariş durumu değişti; sayfayı yenileyip yeniden deneyin.');
    return { orderId: id, status: OrderStatus.CANCELLED, acted: true };
  }

  /**
   * #219: support re-dispatches an order whose assigned driver never picked it up. delivery-service
   * releases the driver and requeues the delivery; the order then moves back to READY_FOR_PICKUP so
   * auto-dispatch (order.ready) can assign a new one. The order-side step back is deliberately
   * outside ORDER_TRANSITIONS — only this audited path may move a DRIVER_ASSIGNED order back.
   */
  async redeliver(actor: AuditActor, id: string, reason: string): Promise<SupportActionResult> {
    const order = await this.detail(id);
    if (order.status !== OrderStatus.DRIVER_ASSIGNED) {
      throw new ConflictError('Yeniden dağıtım yalnız kurye atanmış (henür alınmamış) siparişlerde mümkündür.');
    }
    // Delivery first: if it cannot be requeued (past pickup, already cancelled), the order stays untouched.
    const requeued = await this.deliveries.requeueDelivery(id, reason);
    if (requeued === null) {
      throw new ConflictError('Siparişin aktif teslimatı yok; siparişi iptal edin veya bekleyin.');
    }
    const updated = await this.orders.updateStatus(
      id,
      OrderStatus.DRIVER_ASSIGNED,
      OrderStatus.READY_FOR_PICKUP,
      (changed) => orderEvent(changed, ORDER_STATUS_EVENTS[OrderStatus.READY_FOR_PICKUP]!),
      {},
      { id: actor.id, role: UserRole.ADMIN },
      (manager) =>
        this.audit(manager, actor, id, 'order.redeliver', reason, {
          before: { status: OrderStatus.DRIVER_ASSIGNED },
          after: { status: OrderStatus.READY_FOR_PICKUP },
        }),
    );
    if (!updated) {
      // The delivery is back in the queue but the order moved on (a writer raced us). auto-dispatch
      // still picks the delivery up when the order is ready again; report the race, never hide it.
      throw new ConflictError('Sipariş durumu değişti; teslimat kuyrukta, siparişi yeniden kontrol edin.');
    }
    return { orderId: id, status: OrderStatus.READY_FOR_PICKUP, acted: true };
  }

  /** #219: support leaves an internal note on the order — a timeline row, nothing else changes. */
  async note(actor: AuditActor, id: string, note: string): Promise<SupportActionResult> {
    const order = await this.detail(id);
    await this.orders.appendNote(id, note, { id: actor.id, role: UserRole.ADMIN });
    return { orderId: id, status: order.status, acted: true };
  }

  /** ADR 002: every staff mutation is audited, with its reason, in the change's transaction. */
  private audit(
    manager: EntityManager,
    actor: AuditActor,
    orderId: string,
    action: string,
    reason: string,
    diff: { before: Record<string, unknown>; after: Record<string, unknown> },
  ): Promise<void> {
    return AdminAudit.record(manager, {
      actor,
      permission: 'support.act',
      action,
      targetType: 'ORDER',
      targetId: orderId,
      reason,
      before: diff.before,
      after: diff.after,
      service: SERVICE,
    }).then(() => undefined);
  }
}
