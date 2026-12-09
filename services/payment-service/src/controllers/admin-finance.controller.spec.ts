import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '@food-delivery/shared';
import { AdminFinanceController } from './admin-finance.controller';
import { AdminFinanceService } from '../services/admin-finance.service';

describe('AdminFinanceController (#220)', () => {
  const finance = { daily: jest.fn(), refunds: jest.fn(), dailyCsv: jest.fn() };
  const controller = new AdminFinanceController(finance as unknown as AdminFinanceService);

  it('every finance view needs finance.read', () => {
    expect(new Reflector().get(PERMISSIONS_KEY, AdminFinanceController.prototype.daily)).toEqual(['finance.read']);
    expect(new Reflector().get(PERMISSIONS_KEY, AdminFinanceController.prototype.refunds)).toEqual(['finance.read']);
    expect(new Reflector().get(PERMISSIONS_KEY, AdminFinanceController.prototype.dailyCsv)).toEqual(['finance.read']);
  });

  it('defaults the range to the last week when no dates are given', async () => {
    finance.daily.mockResolvedValueOnce({ days: [] });
    await controller.daily(undefined as never, undefined as never);
    const [fromIso, toIso] = finance.daily.mock.calls[0] as [string, string];
    expect(new Date(toIso).getTime() - new Date(fromIso).getTime()).toBeGreaterThan(6 * 24 * 3600_000);
  });

  it('refuses a range longer than 31 days', async () => {
    await expect(controller.daily('2026-01-01T00:00:00Z', '2026-12-08T00:00:00Z')).rejects.toThrow('at most 31 days');
  });
});
