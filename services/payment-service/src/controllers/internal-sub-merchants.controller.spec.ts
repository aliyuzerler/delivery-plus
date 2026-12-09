import { Reflector } from '@nestjs/core';
import { ROLES_KEY, UserRole } from '@food-delivery/shared';
import { InternalSubMerchantsController } from './internal-sub-merchants.controller';
import { PaymentProvider } from '../providers/payment-provider';

describe('InternalSubMerchantsController (Faz 2.4 / ADR-003)', () => {
  const provider = { onboardSubMerchant: jest.fn() } as unknown as PaymentProvider;
  const controller = new InternalSubMerchantsController(provider);
  const dto = {
    restaurantId: 'r1',
    legalName: 'Test Kebap Ltd.',
    email: 'owner@example.com',
    gsmNumber: '+905321234567',
    iban: 'TR330006100519786457841326',
    taxNumber: '1234567890',
    taxOffice: 'Kadıköy',
    address: 'Test Cad. 1',
    city: 'İstanbul',
    contactName: 'Ayşe Yılmaz',
  };

  it('is SYSTEM-only', () => {
    expect(new Reflector().get(ROLES_KEY, InternalSubMerchantsController.prototype.onboard)).toEqual([UserRole.SYSTEM]);
  });

  it('forwards the registration to the provider and returns its verdict as data', async () => {
    (provider.onboardSubMerchant as jest.Mock).mockResolvedValueOnce({ succeeded: true, subMerchantKey: 'sm-1' });
    await expect(controller.onboard(dto, { user: { sub: 'system:restaurant-service' } })).resolves.toEqual({ succeeded: true, subMerchantKey: 'sm-1' });
    expect(provider.onboardSubMerchant).toHaveBeenCalledWith(dto);
  });

  it('refuses every other caller, even SYSTEM ones', async () => {
    await expect(controller.onboard(dto, { user: { sub: 'system:order-service' } })).rejects.toThrow('Not allowed');
    await expect(controller.onboard(dto, { user: { sub: undefined } })).rejects.toThrow('Not allowed');
  });
});
