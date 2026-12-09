import { Reflector } from '@nestjs/core';
import { ROLES_KEY, UserRole } from '@food-delivery/shared';
import { DRIVER_SUMMARY_CALLER, InternalDriversController } from './internal-drivers.controller';

describe('InternalDriversController (#214)', () => {
  const earnings = { totalsForStaff: jest.fn().mockResolvedValue({ currency: 'TRY', pending: '12.50', available: '100.00', balance: '112.50' }) };
  const ratings = { summaryForStaff: jest.fn().mockResolvedValue({ average: 4.6, count: 12 }) };
  const ledger = { findPayoutsDaily: jest.fn().mockResolvedValue([{ date: '2026-12-08', payoutTotal: '150.00', entryCount: 3 }]) };
  const controller = new InternalDriversController(
    earnings as never,
    ratings as never,
    { requeueByOrder: jest.fn() } as never,
    ledger as never,
  );

  it('is SYSTEM-only', () => {
    expect(new Reflector().get(ROLES_KEY, InternalDriversController.prototype.summary)).toEqual([UserRole.SYSTEM]);
  });

  it('gives driver-service the balance and the rating', async () => {
    await expect(controller.summary('d1', { user: { sub: DRIVER_SUMMARY_CALLER } })).resolves.toEqual({
      earnings: { currency: 'TRY', pending: '12.50', available: '100.00', balance: '112.50' },
      rating: { average: 4.6, count: 12 },
    });
    expect(earnings.totalsForStaff).toHaveBeenCalledWith('d1');
  });

  it('refuses any other service', async () => {
    await expect(controller.summary('d1', { user: { sub: 'system:order-service' } })).rejects.toThrow('Only driver-service');
  });

  it('gives payment-service the daily payouts (#220), and only it', async () => {
    await expect(controller.payoutsDaily('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z', { user: { sub: 'system:payment-service' } })).resolves.toEqual({
      days: [{ date: '2026-12-08', payoutTotal: '150.00', entryCount: 3 }],
    });
    expect(ledger.findPayoutsDaily).toHaveBeenCalledWith('2026-12-01T00:00:00.000Z', '2026-12-08T00:00:00.000Z');
    await expect(
      controller.payoutsDaily('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z', { user: { sub: 'system:order-service' } }),
    ).rejects.toThrow('Only payment-service');
  });

  it('rejects a payouts range that is not at most 31 days', async () => {
    await expect(
      controller.payoutsDaily('2026-01-01T00:00:00Z', '2026-12-08T00:00:00Z', { user: { sub: 'system:payment-service' } }),
    ).rejects.toThrow('at most 31 days');
  });
});
