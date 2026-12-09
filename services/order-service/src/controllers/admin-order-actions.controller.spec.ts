import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '@food-delivery/shared';
import { AdminOrderActionsController } from './admin-order-actions.controller';
import { AdminOrderSupportService } from '../services/admin-order-support.service';

/** Faz 3.1 / Order 360: the panel's routes are permission-guarded, reads and actions apart. */
describe('AdminOrderActionsController (#217/#219)', () => {
  const support = {
    detail: jest.fn(),
    timeline: jest.fn(),
    cancel: jest.fn(),
    redeliver: jest.fn(),
    note: jest.fn(),
  };
  const controller = new AdminOrderActionsController(support as unknown as AdminOrderSupportService);
  const required = (route: 'detail' | 'timeline' | 'cancel' | 'redeliver' | 'note') =>
    new Reflector().get(PERMISSIONS_KEY, AdminOrderActionsController.prototype[route]);

  it('reads need support.read', () => {
    expect(required('detail')).toEqual(['support.read']);
    expect(required('timeline')).toEqual(['support.read']);
  });

  it('every action needs support.act', () => {
    expect(required('cancel')).toEqual(['support.act']);
    expect(required('redeliver')).toEqual(['support.act']);
    expect(required('note')).toEqual(['support.act']);
  });

  it('routes pass the staff actor and the reason; notes carry the note itself', async () => {
    const user = { sub: 'staff-1', email: 's@example.com', role: 'ADMIN' } as never;
    await controller.cancel('00000000-0000-4000-8000-000000000001', user, { reason: 'müşteri istedi' });
    expect(support.cancel).toHaveBeenCalledWith({ id: 'staff-1', email: 's@example.com' }, '00000000-0000-4000-8000-000000000001', 'müşteri istedi');

    await controller.note('00000000-0000-4000-8000-000000000001', user, { note: 'saat 20:00 sonra ara' });
    expect(support.note).toHaveBeenCalledWith({ id: 'staff-1', email: 's@example.com' }, '00000000-0000-4000-8000-000000000001', 'saat 20:00 sonra ara');
  });
});
