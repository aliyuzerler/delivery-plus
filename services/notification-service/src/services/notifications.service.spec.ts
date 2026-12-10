import { ADMIN_ACTION_EVENT_TYPE, buildAdminActionEvent } from '@food-delivery/shared';
import { NotificationsService } from './notifications.service';
import { DeviceTokensRepository } from '../repositories/device-tokens.repository';
import { PushDispatchService } from './push-dispatch.service';
import { RestaurantOwnerClient } from './restaurant-owner.client';
import { NotificationsRepository } from '../repositories/notifications.repository';
import {
  DeliveryEventType,
  KafkaConsumerService,
  NotFoundError,
  OrderEventType,
  OrderStatus,
  PaymentEventType,
  TOPICS,
} from '@food-delivery/shared';
import { Notification, NotificationType } from '../entities/notification.entity';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let tokens: DeviceTokensRepository;
  let push: PushDispatchService;
  let ownerClient: RestaurantOwnerClient;
  let repository: jest.Mocked<NotificationsRepository>;
  let kafkaConsumer: jest.Mocked<KafkaConsumerService>;

  beforeEach(() => {
    repository = {
      create: jest.fn(),
      findByUserId: jest.fn(),
      markAsReadForUser: jest.fn(),
      markAllAsRead: jest.fn(),
    } as unknown as jest.Mocked<NotificationsRepository>;

    kafkaConsumer = {
      subscribe: jest.fn().mockResolvedValue(undefined),
      start: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<KafkaConsumerService>;

    // Faz 5.5: push alayları — dispatch başarısız olsa da bildirim kaydı yazılır.
    tokens = { register: jest.fn(), findByUserId: jest.fn().mockResolvedValue([]), deleteByToken: jest.fn(), deleteByTokenOnly: jest.fn() } as unknown as DeviceTokensRepository;
    push = { dispatch: jest.fn().mockResolvedValue(0) } as unknown as PushDispatchService;
    ownerClient = { findOwner: jest.fn().mockResolvedValue(null) } as unknown as RestaurantOwnerClient;

    service = new NotificationsService(repository, tokens, push, ownerClient, kafkaConsumer);
  });

  describe('onModuleInit', () => {
    it('subscribes to the order, payment, and delivery events and starts the consumer', async () => {
      await service.onModuleInit();

      // Faz 5.5: order.created (owner push) joined the subscriptions.
    expect(kafkaConsumer.subscribe).toHaveBeenCalledTimes(10);
      expect(kafkaConsumer.subscribe).toHaveBeenNthCalledWith(
        1,
        TOPICS.ORDER_EVENTS,
        OrderEventType.CREATED, // Faz 5.5: the owner's "new order" push comes first.
        expect.any(Function),
      );
      expect(kafkaConsumer.subscribe).toHaveBeenNthCalledWith(
        2,
        TOPICS.ORDER_EVENTS,
        OrderEventType.CONFIRMED,
        expect.any(Function),
      );
      expect(kafkaConsumer.subscribe).toHaveBeenNthCalledWith(
        3,
        TOPICS.PAYMENT_EVENTS,
        PaymentEventType.COMPLETED,
        expect.any(Function),
      );
      // Faz 5.5: order.created sits first; the rest shifted by one, so slice from 3.
      expect(kafkaConsumer.subscribe.mock.calls.slice(3).map(([topic, type]) => [topic, type])).toEqual([
        [TOPICS.DELIVERY_EVENTS, DeliveryEventType.DRIVER_ASSIGNED],
        [TOPICS.DELIVERY_EVENTS, DeliveryEventType.PICKED_UP],
        [TOPICS.DELIVERY_EVENTS, DeliveryEventType.COMPLETED],
        [TOPICS.ORDER_EVENTS, OrderEventType.CANCELLED],
        [TOPICS.PAYMENT_EVENTS, PaymentEventType.FAILED],
        [TOPICS.PAYMENT_EVENTS, PaymentEventType.REFUNDED],
        [TOPICS.ADMIN_ACTIONS, ADMIN_ACTION_EVENT_TYPE],
      ]);
      expect(kafkaConsumer.start).toHaveBeenCalledTimes(1);
    });

    it('creates an order-confirmed notification when the subscribed event fires', async () => {
      const createdNotification = {
        id: 'notification-1',
        userId: 'customer-1',
        type: NotificationType.ORDER_CONFIRMED,
        title: 'Sipariş Onaylandı',
        message: 'order-42 numaralı siparişiniz onaylandı.',
        isRead: false,
        createdAt: new Date(),
      } as Notification;

      repository.create.mockResolvedValue(createdNotification);

      await service.onModuleInit();

      // Faz 5.5: order.created (owner push) is calls[0]; the confirmed handler follows.
      const orderConfirmedHandler = kafkaConsumer.subscribe.mock.calls[1][2];
      await orderConfirmedHandler({
        eventId: 'event-1',
        eventType: OrderEventType.CONFIRMED,
        correlationId: 'corr-1',
        timestamp: new Date().toISOString(),
        payload: {
          orderId: 'order-42',
          customerId: 'customer-1',
          restaurantId: 'restaurant-9',
          total: 24.5,
          status: OrderStatus.CONFIRMED,
        },
      });

      expect(repository.create).toHaveBeenCalledWith(
        'customer-1',
        NotificationType.ORDER_CONFIRMED,
        'Sipariş Onaylandı',
        'order-42 numaralı siparişiniz onaylandı.',
        { messageKey: 'order.confirmed', params: { orderId: 'order-42' } },
      );
    });
  });

  describe('payment and delivery notifications (#5)', () => {
    const handlerFor = (eventType: string) => {
      const call = kafkaConsumer.subscribe.mock.calls.find(([, type]) => type === eventType);
      if (!call) throw new Error(`no handler for ${eventType}`);
      return call[2] as (event: unknown) => Promise<void>;
    };
    const event = (eventType: string, payload: Record<string, unknown>) => ({
      eventId: `event-${eventType}`,
      eventType,
      correlationId: 'corr-1',
      timestamp: new Date().toISOString(),
      payload,
    });

    beforeEach(async () => {
      repository.create.mockResolvedValue({} as Notification);
      await service.onModuleInit();
    });

    it('tells the customer when the restaurant cancels, with its reason (#154)', async () => {
      await handlerFor(OrderEventType.CANCELLED)(
        event(OrderEventType.CANCELLED, {
          orderId: 'order-42',
          customerId: 'customer-1',
          status: 'CANCELLED',
          cancelledBy: 'RESTAURANT',
          cancellationReason: 'The restaurant cancelled this order: Out of falafel',
          cancellationNote: 'Out of falafel',
        }),
      );

      expect(repository.create).toHaveBeenCalledWith(
        'customer-1',
        NotificationType.ORDER_CANCELLED,
        'Sipariş iptal edildi',
        'The restaurant cancelled this order: Out of falafel',
        // #151: the apps render it in the reader's language from the key and params.
        { messageKey: 'order.cancelled', params: { orderId: 'order-42', cancelledBy: 'RESTAURANT', note: 'Out of falafel' } },
      );
    });

    it("doesn't notify the customer about their own cancellation", async () => {
      await handlerFor(OrderEventType.CANCELLED)(
        event(OrderEventType.CANCELLED, { orderId: 'order-42', customerId: 'customer-1', status: 'CANCELLED', cancelledBy: 'CUSTOMER' }),
      );
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('notifies the paying customer when the payment completes', async () => {
      await handlerFor(PaymentEventType.COMPLETED)(
        event(PaymentEventType.COMPLETED, { paymentId: 'p1', orderId: 'order-42', customerId: 'customer-1', amount: 24.5, status: 'COMPLETED' }),
      );

      expect(repository.create).toHaveBeenCalledWith(
        'customer-1',
        NotificationType.PAYMENT_COMPLETED,
        'Ödeme Alındı',
        'order-42 numaralı siparişinizin ödemesi alındı.',
        { messageKey: 'payment.completed', params: { orderId: 'order-42' } },
      );
    });

    it.each([
      [DeliveryEventType.DRIVER_ASSIGNED, NotificationType.DRIVER_ASSIGNED, 'Kurye Atandı', 'order-42 numaralı siparişinizi almak için kurye yolda.', 'delivery.driver_assigned'],
      [DeliveryEventType.PICKED_UP, NotificationType.PICKED_UP, 'Sipariş Alındı', 'order-42 numaralı siparişiniz alındı ve yolda.', 'delivery.picked_up'],
      [DeliveryEventType.COMPLETED, NotificationType.DELIVERED, 'Sipariş Teslim Edildi', 'order-42 numaralı siparişiniz teslim edildi. Afiyet olsun!', 'delivery.delivered'],
    ])('notifies the customer on %s', async (eventType, type, title, message, messageKey) => {
      await handlerFor(eventType)(event(eventType, { deliveryId: 'd1', orderId: 'order-42', customerId: 'customer-1', status: 'X' }));

      expect(repository.create).toHaveBeenCalledWith('customer-1', type, title, message, { messageKey, params: { orderId: 'order-42' } });
    });

    it('tells the customer a declined payment means the order was not placed', async () => {
      await handlerFor(PaymentEventType.FAILED)(
        event(PaymentEventType.FAILED, { paymentId: 'p1', orderId: 'order-42', customerId: 'customer-1', amount: 24.5, status: 'FAILED' }),
      );

      expect(repository.create).toHaveBeenCalledWith(
        'customer-1',
        NotificationType.PAYMENT_FAILED,
        'Ödeme reddedildi',
        'order-42 numaralı siparişinizin ödemesi reddedildiği için sipariş oluşturulmadı.',
        { messageKey: 'payment.failed', params: { orderId: 'order-42' } },
      );
    });

    it('tells the customer their refund was issued, with the amount (#56)', async () => {
      await handlerFor(PaymentEventType.REFUNDED)(
        event(PaymentEventType.REFUNDED, { paymentId: 'p1', orderId: 'order-42', customerId: 'customer-1', amount: 225, status: 'REFUNDED', refundId: 'r1' }),
      );

      expect(repository.create).toHaveBeenCalledWith(
        'customer-1',
        NotificationType.PAYMENT_REFUNDED,
        'İade yapıldı',
        'order-42 numaralı siparişiniz için 225.00 TRY iade edildi.',
        { messageKey: 'payment.refunded', params: { orderId: 'order-42', amount: '225.00', currency: 'TRY' } },
      );
    });

    it.each([PaymentEventType.COMPLETED, PaymentEventType.FAILED, PaymentEventType.REFUNDED, DeliveryEventType.DRIVER_ASSIGNED, DeliveryEventType.PICKED_UP, DeliveryEventType.COMPLETED])(
      'skips %s without a customerId instead of notifying anyone (older events)',
      async (eventType) => {
        await handlerFor(eventType)(event(eventType, { orderId: 'order-42', status: 'X' }));

        expect(repository.create).not.toHaveBeenCalled();
      },
    );

    it('does not notify on delivery.created or delivery.in_transit', () => {
      const subscribed = kafkaConsumer.subscribe.mock.calls.map(([, type]) => type);
      expect(subscribed).not.toContain(DeliveryEventType.CREATED);
      expect(subscribed).not.toContain(DeliveryEventType.IN_TRANSIT);
    });
  });

  describe('createNotification', () => {
    it('persists the notification record with the given user and message', async () => {
      const createdNotification = {
        id: 'notification-2',
        userId: 'customer-2',
        type: NotificationType.DELIVERED,
        title: 'Delivered',
        message: 'Your order is here.',
        isRead: false,
        createdAt: new Date(),
      } as Notification;

      repository.create.mockResolvedValue(createdNotification);

      const result = await service.createNotification(
        'customer-2',
        NotificationType.DELIVERED,
        'Delivered',
        'Your order is here.',
      );

      expect(repository.create).toHaveBeenCalledWith(
        'customer-2',
        NotificationType.DELIVERED,
        'Delivered',
        'Your order is here.',
        {},
      );
      expect(result).toBe(createdNotification);
    });
  });

  describe('listForUser', () => {
    it('applies pagination and computes total pages from the repository result', async () => {
      repository.findByUserId.mockResolvedValue([
        [
          { id: 'n1' },
          { id: 'n2' },
          { id: 'n3' },
        ] as Notification[],
        25,
      ]);

      const result = await service.listForUser('customer-3', 2, 10);

      expect(repository.findByUserId).toHaveBeenCalledWith('customer-3', 10, 10);
      expect(result).toEqual({
        items: [{ id: 'n1' }, { id: 'n2' }, { id: 'n3' }],
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      });
    });
  });

  describe('markAsRead and markAllAsRead', () => {
    it("marks the caller's own notification as read", async () => {
      repository.markAsReadForUser.mockResolvedValue(true);
      await service.markAsRead('notification-9', 'customer-4');
      expect(repository.markAsReadForUser).toHaveBeenCalledWith('notification-9', 'customer-4');
    });

    it("404s for another user's notification (and nothing is updated for them)", async () => {
      repository.markAsReadForUser.mockResolvedValue(false);
      await expect(service.markAsRead('notification-9', 'intruder')).rejects.toThrow(NotFoundError);
    });

    it('marks all unread notifications for a user as read', async () => {
      await service.markAllAsRead('customer-4');
      expect(repository.markAllAsRead).toHaveBeenCalledWith('customer-4');
    });
  });

  describe('staff decisions (#215)', () => {
    const adminEvent = (notify?: { userId: string; messageKey: string; params?: Record<string, string> }) =>
      buildAdminActionEvent({
        actor: { id: 'staff-1' },
        permission: 'onboarding.review',
        action: 'driver.reject',
        targetType: 'DRIVER',
        targetId: 'driver-1',
        reason: 'Blurry licence photo',
        service: 'driver-service',
        notify,
      });

    it('subscribes to admin.actions', async () => {
      await service.onModuleInit();
      expect(kafkaConsumer.subscribe).toHaveBeenCalledWith(TOPICS.ADMIN_ACTIONS, ADMIN_ACTION_EVENT_TYPE, expect.any(Function));
    });

    it("tells the person, with the reviewer's note but never the internal reason", async () => {
      await service.notifyAdminAction(adminEvent({ userId: 'user-7', messageKey: 'driver.application_rejected', params: { note: 'Retake the licence photo' } }));
      expect(repository.create).toHaveBeenCalledWith(
        'user-7',
        'ACCOUNT_UPDATE',
        'Başvuruda düzeltme gerekli',
        expect.stringContaining('İnceleyenin notu: Retake the licence photo'),
        { messageKey: 'driver.application_rejected', params: { note: 'Retake the licence photo' } },
      );
      expect(JSON.stringify(repository.create.mock.calls)).not.toContain('Blurry licence photo');
    });

    it('skips actions without a notice, and unknown message keys', async () => {
      await service.notifyAdminAction(adminEvent());
      await service.notifyAdminAction(adminEvent({ userId: 'user-7', messageKey: 'driver.made_up' }));
      expect(repository.create).not.toHaveBeenCalled();
    });
  });


  describe('push devices and the new-order push (Faz 5.5)', () => {
    it('registers a device token idempotently for the asking user', async () => {
      await service.registerDevice('owner-1', { token: 'ExponentPushToken[abc123def456]' } as never);
      expect(tokens.register).toHaveBeenCalledWith('owner-1', 'ExponentPushToken[abc123def456]', null);
    });

    it('unregisters only the asking user\'s token; someone else\'s is a quiet no', async () => {
      (tokens.deleteByToken as unknown as jest.Mock).mockResolvedValueOnce(false);
      await expect(service.unregisterDevice('owner-1', { token: 'ExponentPushToken[abc123def456]' } as never)).resolves.toEqual({ removed: false });
      expect(tokens.deleteByToken).toHaveBeenCalledWith('ExponentPushToken[abc123def456]', 'owner-1');
    });

    it('pushes the stored notification to the user\'s devices (best-effort)', async () => {
      repository.create = jest.fn().mockResolvedValue({ id: 'n-1', userId: 'customer-1', title: 'T', message: 'M' }) as never;
      await service.createNotification('customer-1', NotificationType.ORDER_CONFIRMED, 'T', 'M', {});
      expect(push.dispatch).toHaveBeenCalledWith({ id: 'n-1', userId: 'customer-1', title: 'T', message: 'M' });
    });

    it('does not fail the notification when the push dispatch throws', async () => {
      repository.create = jest.fn().mockResolvedValue({ id: 'n-2', userId: 'customer-1', title: 'T', message: 'M' }) as never;
      (push as unknown as { dispatch: jest.Mock }).dispatch.mockRejectedValueOnce(new Error('Expo down'));
      const stored = await service.createNotification('customer-1', NotificationType.ORDER_CONFIRMED, 'T', 'M', {});
      expect(stored.id).toBe('n-2');
    });

    it('notifies the restaurant owner on order.created, with no guess when the owner lookup fails', async () => {
      await service.onModuleInit();
      const createdHandler = kafkaConsumer.subscribe.mock.calls[0][2] as (event: unknown) => Promise<void>;
      (ownerClient as unknown as { findOwner: jest.Mock }).findOwner.mockResolvedValueOnce('owner-9');
      repository.create = jest.fn().mockResolvedValue({ id: 'n-3', userId: 'owner-9', title: 'Yeni Sipariş', message: '' }) as never;

      await createdHandler({ payload: { orderId: 'order-42', customerId: 'customer-1', restaurantId: 'restaurant-9' } });
      expect(repository.create).toHaveBeenCalledWith('owner-9', NotificationType.NEW_ORDER, 'Yeni Sipariş', expect.any(String), {
        messageKey: 'order.new_order',
        params: { orderId: 'order-42' },
      });

      (ownerClient as unknown as { findOwner: jest.Mock }).findOwner.mockResolvedValueOnce(null);
      await createdHandler({ payload: { orderId: 'order-43', restaurantId: 'restaurant-x' } });
      expect(repository.create).toHaveBeenCalledTimes(1);
    });
  });
});
