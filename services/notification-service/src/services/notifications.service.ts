import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { NotificationsRepository } from '../repositories/notifications.repository';
import { ADMIN_ACTION_EVENT_TYPE, AdminActionEvent, AdminActionPayload, NotFoundError, PaginatedResult, KafkaConsumerService, TOPICS, OrderEventType, OrderEvent, PaymentEventType, PaymentEvent, DeliveryEventType, DeliveryEvent, CURRENCY } from '@food-delivery/shared';
import { ADMIN_NOTICES } from './admin-notices';
import { DeviceTokensRepository } from '../repositories/device-tokens.repository';
import { PushDispatchService } from './push-dispatch.service';
import { RestaurantOwnerClient } from './restaurant-owner.client';
import { RegisterDeviceDto, UnregisterDeviceDto } from '../dto/register-device.dto';
import { Notification, NotificationParams, NotificationType } from '../entities/notification.entity';

/**
 * Delivery stages that notify the customer: (event, notification type, message key, Turkish title, message).
 * The key and params let the apps show the notification in the reader's language (#151); the stored
 * title/message is the Turkey-launch fallback.
 */
const DELIVERY_NOTIFICATIONS: Array<[DeliveryEventType, NotificationType, string, string, (orderId: string) => string]> = [
  [DeliveryEventType.DRIVER_ASSIGNED, NotificationType.DRIVER_ASSIGNED, 'delivery.driver_assigned', 'Kurye Atandı', (id) => `${id} numaralı siparişinizi almak için kurye yolda.`],
  [DeliveryEventType.PICKED_UP, NotificationType.PICKED_UP, 'delivery.picked_up', 'Sipariş Alındı', (id) => `${id} numaralı siparişiniz alındı ve yolda.`],
  [DeliveryEventType.COMPLETED, NotificationType.DELIVERED, 'delivery.delivered', 'Sipariş Teslim Edildi', (id) => `${id} numaralı siparişiniz teslim edildi. Afiyet olsun!`],
];

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly tokens: DeviceTokensRepository,
    private readonly push: PushDispatchService,
    private readonly ownerClient: RestaurantOwnerClient,
    private readonly kafkaConsumer: KafkaConsumerService,
  ) {}

  async onModuleInit() {
    // Faz 5.5 (#229): a new order — the one push a marketplace restaurant cannot miss. The owner
    // (not the customer) is notified: the event's restaurantId names the owner via
    // restaurant-service's internal route; no owner found (or an older restaurant-service)
    // means no push, never a guess.
    await this.kafkaConsumer.subscribe<OrderEvent['payload']>(
      TOPICS.ORDER_EVENTS,
      OrderEventType.CREATED,
      async (event) => {
        const ownerId = await this.ownerClient.findOwner(event.payload.restaurantId);
        if (!ownerId) {
          this.logger.warn(`No owner push for order ${event.payload.orderId}: restaurant ${event.payload.restaurantId} has no owner answer`);
          return;
        }
        await this.createNotification(
          ownerId,
          NotificationType.NEW_ORDER,
          'Yeni Sipariş',
          `${event.payload.orderId} numaralı yeni siparişiniz hazırda bekliyor.`,
          { messageKey: 'order.new_order', params: { orderId: event.payload.orderId } },
        );
      },
    );

    await this.kafkaConsumer.subscribe<OrderEvent['payload']>(
      TOPICS.ORDER_EVENTS,
      OrderEventType.CONFIRMED,
      async (event) => {
        await this.createNotification(
          event.payload.customerId,
          NotificationType.ORDER_CONFIRMED,
          'Sipariş Onaylandı',
          `${event.payload.orderId} numaralı siparişiniz onaylandı.`,
          { messageKey: 'order.confirmed', params: { orderId: event.payload.orderId } },
        );
      },
    );

    await this.kafkaConsumer.subscribe<PaymentEvent['payload']>(
      TOPICS.PAYMENT_EVENTS,
      PaymentEventType.COMPLETED,
      async (event) => {
        await this.notifyCustomer(event.payload.customerId, event, NotificationType.PAYMENT_COMPLETED, 'Ödeme Alındı',
          `${event.payload.orderId} numaralı siparişinizin ödemesi alındı.`, { messageKey: 'payment.completed', params: { orderId: event.payload.orderId } });
      },
    );

    // Delivery events: one notification per stage the customer sees. delivery.created (a driver is being
    // found) and delivery.in_transit (no matching notification type) are not notified.
    for (const [eventType, type, messageKey, title, message] of DELIVERY_NOTIFICATIONS) {
      await this.kafkaConsumer.subscribe<DeliveryEvent['payload']>(TOPICS.DELIVERY_EVENTS, eventType, async (event) => {
        await this.notifyCustomer(event.payload.customerId, event, type, title, message(event.payload.orderId), {
          messageKey,
          params: { orderId: event.payload.orderId },
        });
      });
    }

    // #154: the restaurant (or the platform) cancelled: say so, with the reason it recorded. A
    // customer's own cancellation needs no notification.
    await this.kafkaConsumer.subscribe<OrderEvent['payload']>(TOPICS.ORDER_EVENTS, OrderEventType.CANCELLED, async (event) => {
      if (event.payload.cancelledBy === 'CUSTOMER') return;
      await this.notifyCustomer(
        event.payload.customerId,
        event,
        NotificationType.ORDER_CANCELLED,
        'Sipariş iptal edildi',
        event.payload.cancellationReason ?? `${event.payload.orderId} numaralı siparişiniz iptal edildi.`,
        {
          messageKey: 'order.cancelled',
          params: {
            orderId: event.payload.orderId,
            ...(event.payload.cancelledBy ? { cancelledBy: event.payload.cancelledBy } : {}),
            ...(event.payload.cancellationNote ? { note: event.payload.cancellationNote } : {}),
          },
        },
      );
    });

    // A declined payment: the order was not placed (#53 follow-up; the order screen already shows FAILED).
    await this.kafkaConsumer.subscribe<PaymentEvent['payload']>(TOPICS.PAYMENT_EVENTS, PaymentEventType.FAILED, async (event) => {
      await this.notifyCustomer(event.payload.customerId, event, NotificationType.PAYMENT_FAILED, 'Ödeme reddedildi',
        `${event.payload.orderId} numaralı siparişinizin ödemesi reddedildiği için sipariş oluşturulmadı.`,
        { messageKey: 'payment.failed', params: { orderId: event.payload.orderId } });
    });

    // #56: a cancelled order's payment was refunded in full (items + delivery fee).
    await this.kafkaConsumer.subscribe<PaymentEvent['payload']>(TOPICS.PAYMENT_EVENTS, PaymentEventType.REFUNDED, async (event) => {
      const amount = Number(event.payload.amount ?? 0).toFixed(2);
      await this.notifyCustomer(event.payload.customerId, event, NotificationType.PAYMENT_REFUNDED, 'İade yapıldı',
        `${event.payload.orderId} numaralı siparişiniz için ${amount} TRY iade edildi.`,
        { messageKey: 'payment.refunded', params: { orderId: event.payload.orderId, amount, currency: CURRENCY } });
    });

    // #215: staff decisions that tell the affected person. The same event is the audit record.
    await this.kafkaConsumer.subscribe<AdminActionPayload>(TOPICS.ADMIN_ACTIONS, ADMIN_ACTION_EVENT_TYPE, (event) => this.notifyAdminAction(event));

    await this.kafkaConsumer.start();
  }

  /** One notification per staff action that names a person; unknown keys are skipped, never guessed. */
  async notifyAdminAction(event: AdminActionEvent): Promise<void> {
    const notice = event.payload.notify;
    if (!notice) return;
    const text = ADMIN_NOTICES[notice.messageKey];
    if (!text) {
      this.logger.warn(`Not notifying for admin action ${event.eventId}: unknown message key ${notice.messageKey}`);
      return;
    }
    const params = notice.params ?? {};
    await this.createNotification(notice.userId, NotificationType.ACCOUNT_UPDATE, text.title, text.message(params), {
      messageKey: notice.messageKey,
      params,
    });
  }

  /**
   * Notifies the customer named in the event. Events without a customerId (published before payment and
   * delivery events carried one) are skipped with a warning rather than guessed: a notification must
   * never reach the wrong user. Redelivered events are dropped earlier by durable idempotency (eventId).
   */
  private async notifyCustomer(
    customerId: string | undefined,
    event: { eventId: string; eventType: string },
    type: NotificationType,
    title: string,
    message: string,
    localized: { messageKey: string; params: NotificationParams },
  ): Promise<void> {
    if (!customerId) {
      this.logger.warn(`Not notifying for ${event.eventType} ${event.eventId}: the event has no customerId`);
      return;
    }
    await this.createNotification(customerId, type, title, message, localized);
  }

  async createNotification(
    userId: string,
    type: NotificationType,
    title: string,
    message: string,
    localized: { messageKey?: string | null; params?: NotificationParams | null } = {},
  ): Promise<Notification> {
    const notification = await this.notifications.create(userId, type, title, message, localized);
    // Faz 5.5: push what was just stored — best-effort; the stored row is the record. A push
    // failure (or a user with no registered device) must never fail the event that notified.
    try {
      await this.push.dispatch(notification);
    } catch (error) {
      this.logger.warn(`Push dispatch failed for notification ${notification.id}: ${String(error)}`);
    }
    return notification;
  }

  /** Faz 5.5 (#229): registers (idempotently upserts) the install's Expo push token. */
  async registerDevice(userId: string, dto: RegisterDeviceDto): Promise<{ registered: true }> {
    await this.tokens.register(userId, dto.token, dto.platform ?? null);
    return { registered: true };
  }

  /** Faz 5.5: the device logged out; unknown tokens answer 404 (privacy), known ones disappear. */
  async unregisterDevice(userId: string, dto: UnregisterDeviceDto): Promise<{ removed: boolean }> {
    return { removed: await this.tokens.deleteByToken(dto.token, userId) };
  }

  async listForUser(userId: string, page: number, limit: number): Promise<PaginatedResult<Notification>> {
    const offset = (page - 1) * limit;
    const [items, total] = await this.notifications.findByUserId(userId, limit, offset);
    return { items, page, limit, total, totalPages: Math.ceil(total / limit) || 1 };
  }

  /** 404 (not 403) for someone else's notification, so ids can't be probed for existence. */
  async markAsRead(id: string, userId: string): Promise<void> {
    const updated = await this.notifications.markAsReadForUser(id, userId);
    if (!updated) {
      throw new NotFoundError(`Notification ${id} not found`);
    }
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.notifications.markAllAsRead(userId);
  }
}
