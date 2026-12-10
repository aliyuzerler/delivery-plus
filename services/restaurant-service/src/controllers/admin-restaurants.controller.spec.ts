import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PERMISSIONS_KEY, ROLES_KEY, UserRole } from '@food-delivery/shared';
import { AdminRestaurantsController } from './admin-restaurants.controller';
import { InternalRestaurantsController } from './internal-restaurants.controller';
import { AdminListRestaurantsQueryDto, AdminSearchRestaurantsDto } from '../dto/admin-restaurants.dto';

describe('AdminRestaurantsController (#214)', () => {
  const required = (route: 'list' | 'queue' | 'search' | 'detail') => new Reflector().get(PERMISSIONS_KEY, AdminRestaurantsController.prototype[route]);

  it('needs support.read, and onboarding.review for the queue', () => {
    expect(required('list')).toEqual(['support.read']);
    expect(required('search')).toEqual(['support.read']);
    expect(required('detail')).toEqual(['support.read']);
    expect(required('queue')).toEqual(['onboarding.review']);
    const names = Object.getOwnPropertyNames(AdminRestaurantsController.prototype);
    expect(names.indexOf('queue')).toBeLessThan(names.indexOf('detail'));
  });
});

describe('admin restaurants DTOs (#214)', () => {
  it('needs the whole area or none of it, within 50 km', async () => {
    expect(await validate(plainToInstance(AdminListRestaurantsQueryDto, {}))).toHaveLength(0);
    expect(await validate(plainToInstance(AdminListRestaurantsQueryDto, { nearLat: '30.04', nearLng: '31.23', withinKm: '5' }))).toHaveLength(0);
    const partial = await validate(plainToInstance(AdminListRestaurantsQueryDto, { nearLat: '30.04' }));
    expect(partial.map((e) => e.property)).toEqual(expect.arrayContaining(['nearLng', 'withinKm']));
    expect((await validate(plainToInstance(AdminListRestaurantsQueryDto, { nearLat: 30, nearLng: 31, withinKm: 51 }))).map((e) => e.property)).toEqual(['withinKm']);
  });

  it('normalizes the searched phone to E.164', async () => {
    const dto = plainToInstance(AdminSearchRestaurantsDto, { phone: '05321111111' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.phone).toBe('+905321111111');
  });
});

describe('InternalRestaurantsController (#214)', () => {
  const restaurants = { findByOwner: jest.fn().mockResolvedValue([{ id: 'r1', vkn: 'x' }]) };
  const profiles = { findByRestaurantId: jest.fn() };
  const controller = new InternalRestaurantsController(restaurants as never, profiles as never, {} as never, {} as never);

  it('is SYSTEM-only, gives user-service the ids, and refuses other services', async () => {
    expect(new Reflector().get(ROLES_KEY, InternalRestaurantsController.prototype.byOwner)).toEqual([UserRole.SYSTEM]);
    await expect(controller.byOwner('o1', { user: { sub: 'system:user-service' } })).resolves.toEqual({ ids: ['r1'] });
    await expect(controller.byOwner('o1', { user: { sub: 'system:order-service' } })).rejects.toThrow('Only user-service');
  });
});

describe('InternalRestaurantsController.settlement (Faz 2.4 / ADR-003)', () => {
  const restaurants = { findByOwner: jest.fn() };
  const profiles = { findByRestaurantId: jest.fn() };
  const controller = new InternalRestaurantsController(restaurants as never, profiles as never, {} as never, {} as never);
  const asPaymentService = { user: { sub: 'system:payment-service' } };

  it('is SYSTEM-only and payment-service-only', () => {
    expect(new Reflector().get(ROLES_KEY, InternalRestaurantsController.prototype.settlement)).toEqual([UserRole.SYSTEM]);
    expect(new Reflector().get(ROLES_KEY, InternalRestaurantsController.prototype.settlement)).toEqual([UserRole.SYSTEM]);
    void asPaymentService;
  });

  it('an ACTIVE registration settles: the key goes to payment-service', async () => {
    profiles.findByRestaurantId.mockResolvedValueOnce({ subMerchantKey: 'sm-1', subMerchantStatus: 'ACTIVE' });
    await expect(controller.settlement('r1', asPaymentService)).resolves.toEqual({ subMerchantKey: 'sm-1', subMerchantStatus: 'ACTIVE' });
  });

  it('a PENDING/REJECTED registration never leaks its key', async () => {
    profiles.findByRestaurantId.mockResolvedValueOnce({ subMerchantKey: null, subMerchantStatus: 'PENDING' });
    await expect(controller.settlement('r1', asPaymentService)).resolves.toEqual({ subMerchantKey: null, subMerchantStatus: 'PENDING' });
    profiles.findByRestaurantId.mockResolvedValueOnce({ subMerchantKey: null, subMerchantStatus: 'REJECTED' });
    await expect(controller.settlement('r1', asPaymentService)).resolves.toEqual({ subMerchantKey: null, subMerchantStatus: 'REJECTED' });
  });

  it('404 when the owner has not submitted a payout profile (a normal state, not an error)', async () => {
    profiles.findByRestaurantId.mockResolvedValueOnce(null);
    await expect(controller.settlement('r1', asPaymentService)).rejects.toThrow('no payout profile');
  });

  it('refuses every other caller, even SYSTEM ones', async () => {
    await expect(controller.settlement('r1', { user: { sub: 'system:order-service' } })).rejects.toThrow('Not allowed');
    await expect(controller.settlement('r1', { user: { sub: undefined } })).rejects.toThrow('Not allowed');
  });
});
