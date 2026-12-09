import { Reflector } from '@nestjs/core';
import { ROLES_KEY, UserRole } from '@food-delivery/shared';
import { InternalBuyerController } from './internal-buyer.controller';

describe('InternalBuyerController (Faz 2.3 / #223)', () => {
  const profile = {
    id: 'u1',
    fullName: 'Ayşe Yılmaz',
    email: 'ayse@example.com',
    phone: '+905321234567',
    address: 'Adres 1',
    city: 'İstanbul',
  };
  const profiles = { findByIds: jest.fn().mockResolvedValue([profile]) };
  const controller = new InternalBuyerController(profiles as never);

  it('is SYSTEM-only', () => {
    expect(new Reflector().get(ROLES_KEY, InternalBuyerController.prototype.buyer)).toEqual([UserRole.SYSTEM]);
  });

  it('returns exactly the contact fields a PSP buyer record needs, nothing more', async () => {
    const result = await controller.buyer({ id: 'u1' }, { user: { sub: 'system:payment-service' } });
    expect(result).toEqual({ item: { id: 'u1', fullName: 'Ayşe Yılmaz', email: 'ayse@example.com', phone: '+905321234567', address: 'Adres 1', city: 'İstanbul' } });
  });

  it('nulls the optional fields a profile may lack (phone/address/city), without inventing them', async () => {
    profiles.findByIds.mockResolvedValueOnce([{ id: 'u2', fullName: 'Ali Veli', email: 'ali@example.com' }]);
    const result = await controller.buyer({ id: 'u2' }, { user: { sub: 'system:payment-service' } });
    expect(result.item).toMatchObject({ phone: null, address: null, city: null });
  });

  it('refuses other callers, even SYSTEM ones', async () => {
    await expect(controller.buyer({ id: 'u1' }, { user: { sub: 'system:order-service' } })).rejects.toThrow('Not allowed');
    await expect(controller.buyer({ id: 'u1' }, { user: { sub: undefined } })).rejects.toThrow('Not allowed');
  });

  it('404s for an unknown user', async () => {
    profiles.findByIds.mockResolvedValueOnce([]);
    await expect(controller.buyer({ id: 'u3' }, { user: { sub: 'system:payment-service' } })).rejects.toThrow('not found');
  });
});
