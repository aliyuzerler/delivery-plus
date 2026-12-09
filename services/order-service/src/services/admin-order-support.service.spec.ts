import { ConflictError, NotFoundError, OrderStatus, UserRole } from '@food-delivery/shared';
import { AdminOrderSupportService } from './admin-order-support.service';
import { OrdersRepository } from '../repositories/orders.repository';
import { OrderStatusHistoryRepository } from '../repositories/order-status-history.repository';
import { DeliveryServiceClient } from '../common/delivery-service.client';
import { Order } from '../entities/order.entity';
import { AdminAudit } from '@food-delivery/shared';

const actor = { id: 'staff-1', email: 'support@example.com' };

const orderAt = (status: OrderStatus, overrides: Partial<Order> = {}): Order =>
  ({ id: 'order-1', customerId: 'c1', restaurantId: 'r1', status, totalAmount: '99.90', ...overrides }) as Order;

describe('AdminOrderSupportService (#217/#219 Order 360)', () => {
  let service: AdminOrderSupportService;
  let orders: { findById: jest.Mock; updateStatus: jest.Mock; appendNote: jest.Mock };
  let history: { findByOrderId: jest.Mock };
  let deliveries: { requeueDelivery: jest.Mock };

  beforeEach(() => {
    orders = { findById: jest.fn(), updateStatus: jest.fn(), appendNote: jest.fn() };
    history = { findByOrderId: jest.fn().mockResolvedValue([]) };
    deliveries = { requeueDelivery: jest.fn() };
    service = new AdminOrderSupportService(
      orders as unknown as OrdersRepository,
      history as unknown as OrderStatusHistoryRepository,
      deliveries as unknown as DeliveryServiceClient,
    );
    AdminAudit.record = jest.fn().mockResolvedValue({ eventId: 'audit-1' });
  });

  describe('detail / timeline', () => {
    it('404 for an unknown order, never an empty detail or timeline', async () => {
      orders.findById.mockResolvedValue(null);
      await expect(service.detail('order-1')).rejects.toThrow(NotFoundError);
      await expect(service.timeline('order-1')).rejects.toThrow(NotFoundError);
      expect(history.findByOrderId).not.toHaveBeenCalled();
    });

    it('timeline is the history read, oldest first', async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.CONFIRMED));
      history.findByOrderId.mockResolvedValue([{ id: 'h1', kind: 'STATUS' }]);
      await expect(service.timeline('order-1')).resolves.toEqual([{ id: 'h1', kind: 'STATUS' }]);
    });
  });

  describe('cancel', () => {
    it('cancels as the platform: audited, timeline row carries the staff actor, refund reason on the event', async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.PREPARING));
      orders.updateStatus.mockImplementation(async (_id, _from, _to, event, outcome, actor, inTransaction) => {
        if (inTransaction) await inTransaction({}, orderAt(OrderStatus.CANCELLED));
        return orderAt(OrderStatus.CANCELLED);
      });

      const result = await service.cancel(actor, 'order-1', 'müşteri telefonla iptal istedi');

      expect(result).toEqual({ orderId: 'order-1', status: OrderStatus.CANCELLED, acted: true });
      const [, , , , outcome, timelineActor] = orders.updateStatus.mock.calls[0];
      // Sipariş kaydı enum-tipli kalır (#143): platform iptali + müşteriye tam cümle; personel kimliği denetimde.
      expect(outcome).toMatchObject({ cancelledBy: 'SYSTEM', cancellationReason: 'Delivery Plus cancelled this order: müşteri telefonla iptal istedi' });
      expect(timelineActor).toEqual({ id: 'staff-1', role: UserRole.ADMIN });
      expect(AdminAudit.record).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'order.cancel', targetType: 'ORDER', targetId: 'order-1', reason: 'müşteri telefonla iptal istedi' }),
      );
    });

    it('already cancelled is a no-op, never a second audit', async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.CANCELLED));
      await expect(service.cancel(actor, 'order-1', 'tekrar')).resolves.toMatchObject({ acted: false });
      expect(orders.updateStatus).not.toHaveBeenCalled();
    });

    it('DELIVERED refuses: refund instead; FAILED is already closed', async () => {
      orders.findById.mockResolvedValueOnce(orderAt(OrderStatus.DELIVERED));
      await expect(service.cancel(actor, 'order-1', 'x')).rejects.toThrow(ConflictError);
      orders.findById.mockResolvedValueOnce(orderAt(OrderStatus.FAILED));
      await expect(service.cancel(actor, 'order-1', 'x')).rejects.toThrow(ConflictError);
      expect(orders.updateStatus).not.toHaveBeenCalled();
    });

    it('a lost race is reported, never hidden', async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.PREPARING));
      orders.updateStatus.mockResolvedValue(null);
      await expect(service.cancel(actor, 'order-1', 'x')).rejects.toThrow(ConflictError);
    });
  });

  describe('redeliver', () => {
    it('requeues the delivery first, then steps the order back to READY_FOR_PICKUP, audited', async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.DRIVER_ASSIGNED));
      deliveries.requeueDelivery.mockResolvedValue({ requeued: true, deliveryId: 'd1' });
      orders.updateStatus.mockImplementation(async (_id, from, to, _event, _outcome, _actor, inTransaction) => {
        expect(from).toBe(OrderStatus.DRIVER_ASSIGNED);
        expect(to).toBe(OrderStatus.READY_FOR_PICKUP);
        if (inTransaction) await inTransaction({}, orderAt(OrderStatus.READY_FOR_PICKUP));
        return orderAt(OrderStatus.READY_FOR_PICKUP);
      });

      const result = await service.redeliver(actor, 'order-1', 'kurye 40 dakikadır yolda değil');

      expect(result).toEqual({ orderId: 'order-1', status: OrderStatus.READY_FOR_PICKUP, acted: true });
      expect(deliveries.requeueDelivery).toHaveBeenCalledWith('order-1', 'kurye 40 dakikadır yolda değil');
      expect(AdminAudit.record).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'order.redeliver' }),
      );
    });

    it('only a DRIVER_ASSIGNED order can be re-dispatched', async () => {
      for (const status of [OrderStatus.PREPARING, OrderStatus.PICKED_UP, OrderStatus.DELIVERED]) {
        orders.findById.mockResolvedValueOnce(orderAt(status));
        await expect(service.redeliver(actor, 'order-1', 'x')).rejects.toThrow(ConflictError);
      }
      expect(deliveries.requeueDelivery).not.toHaveBeenCalled();
    });

    it('no active delivery is a conflict: nothing was touched', async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.DRIVER_ASSIGNED));
      deliveries.requeueDelivery.mockResolvedValue(null);
      await expect(service.redeliver(actor, 'order-1', 'x')).rejects.toThrow(ConflictError);
      expect(orders.updateStatus).not.toHaveBeenCalled();
    });

    it("delivery-service's refusal (past pickup) surfaces as the conflict it is", async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.DRIVER_ASSIGNED));
      deliveries.requeueDelivery.mockRejectedValue(new ConflictError('Teslimat sürücüde'));
      await expect(service.redeliver(actor, 'order-1', 'x')).rejects.toThrow(ConflictError);
      expect(orders.updateStatus).not.toHaveBeenCalled();
    });
  });

  describe('note', () => {
    it('appends a timeline NOTE row with the staff actor', async () => {
      orders.findById.mockResolvedValue(orderAt(OrderStatus.CONFIRMED));
      const result = await service.note(actor, 'order-1', 'müşteri 20:00 sonrası aramak istiyor');
      expect(result).toEqual({ orderId: 'order-1', status: OrderStatus.CONFIRMED, acted: true });
      expect(orders.appendNote).toHaveBeenCalledWith('order-1', 'müşteri 20:00 sonrası aramak istiyor', { id: 'staff-1', role: UserRole.ADMIN });
    });
  });
});
