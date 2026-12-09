import { Reflector } from '@nestjs/core';
import { AdminAudit, PERMISSIONS_KEY } from '@food-delivery/shared';
import { DataSource } from 'typeorm';
import { AdminPaymentsController } from './admin-payments.controller';
import { PaymentsService } from '../services/payments.service';

describe('AdminPaymentsController (#219 Order 360)', () => {
  let paymentsService: { findLatestByOrderForStaff: jest.Mock; findRefundForStaff: jest.Mock; refund: jest.Mock };
  let controller: AdminPaymentsController;

  beforeEach(() => {
    paymentsService = {
      findLatestByOrderForStaff: jest.fn(),
      findRefundForStaff: jest.fn().mockResolvedValue(null),
      refund: jest.fn().mockResolvedValue({ id: 'pay-1', orderId: 'order-1', status: 'REFUNDED' }),
    };
    AdminAudit.record = jest.fn().mockResolvedValue({ eventId: 'audit-1' });
    controller = new AdminPaymentsController(
      paymentsService as unknown as PaymentsService,
      { transaction: jest.fn() } as unknown as DataSource,
    );
  });

  const required = (route: 'byOrder' | 'refund') => new Reflector().get(PERMISSIONS_KEY, AdminPaymentsController.prototype[route]);

  it('the payment view needs support.read; the refund needs support.act', () => {
    expect(required('byOrder')).toEqual(['support.read']);
    expect(required('refund')).toEqual(['support.act']);
  });

  it('byOrder returns the payment and its refund as the panel card', async () => {
    paymentsService.findLatestByOrderForStaff.mockResolvedValue({
      id: 'pay-1', orderId: 'order-1', customerId: 'c1', amount: '99.90', status: 'COMPLETED', createdAt: new Date('2026-12-09T10:00:00Z'),
    });
    paymentsService.findRefundForStaff.mockResolvedValue({ id: 'ref-1', amount: '99.90', reason: 'yanlış sipariş', initiatedBy: 'SUPPORT', source: 'support', createdAt: new Date() });

    await expect(controller.byOrder('order-1')).resolves.toMatchObject({
      payment: { id: 'pay-1', status: 'COMPLETED' },
      refund: { id: 'ref-1', initiatedBy: 'SUPPORT' },
    });
  });

  it('the staff refund goes through the money path and is audited once per payment (deterministic id)', async () => {
    const user = { sub: 'staff-1', email: 's@example.com', role: 'ADMIN' } as never;
    await expect(controller.refund('pay-1', user, { reason: 'müşteriye iade kararı' })).resolves.toMatchObject({ status: 'REFUNDED' });
    expect(paymentsService.refund).toHaveBeenCalledWith('pay-1', 'staff-1', 'ADMIN', 'müşteriye iade kararı');
    expect(AdminAudit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'payment.refund', targetId: 'pay-1', reason: 'müşteriye iade kararı', eventId: 'support-refund:pay-1' }),
    );
  });

  it('a failed audit write never rolls back the money that moved: the refund result still returns', async () => {
    AdminAudit.record = jest.fn().mockRejectedValue(new Error('outbox down'));
    const user = { sub: 'staff-1', email: 's@example.com', role: 'ADMIN' } as never;
    await expect(controller.refund('pay-1', user, { reason: 'x' })).resolves.toMatchObject({ status: 'REFUNDED' });
  });
});
