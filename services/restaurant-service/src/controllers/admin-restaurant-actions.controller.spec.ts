import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PERMISSIONS_KEY } from '@food-delivery/shared';
import { AdminRestaurantActionsController } from './admin-restaurant-actions.controller';
import { AdminRestaurantReasonDto } from '../dto/admin-restaurant-actions.dto';
import { AdminRestaurantActionsService } from '../services/admin-restaurant-actions.service';

describe('AdminRestaurantActionsController (#215)', () => {
  it('needs onboarding.review to review and ops.act to suspend or reactivate, with a reason', async () => {
    const required = (route: 'review' | 'suspend' | 'reactivate' | 'setDeliveryRadius') => new Reflector().get(PERMISSIONS_KEY, AdminRestaurantActionsController.prototype[route]);
    expect(required('review')).toEqual(['onboarding.review']);
    expect(required('suspend')).toEqual(['ops.act']);
    expect(required('setDeliveryRadius')).toEqual(['ops.act']); // #307
    expect(required('reactivate')).toEqual(['ops.act']);
    expect((await validate(plainToInstance(AdminRestaurantReasonDto, {}))).map((e) => e.property)).toEqual(['reason']);
  });
});

describe('AdminRestaurantActionsService (#215)', () => {
  const manager = { query: jest.fn().mockResolvedValue([]), update: jest.fn() };
  const restaurants = {
    findById: jest.fn().mockResolvedValue({ id: 'r1', ownerId: 'owner-1', name: 'Zooba', status: 'SUSPENDED' }),
    transaction: jest.fn((work: (m: unknown) => unknown) => work(manager)),
    suspend: jest.fn(),
  };
  const restaurantsService = { forget: jest.fn(), review: jest.fn() };
  const outbox = { kick: jest.fn() };
  const service = new AdminRestaurantActionsService(restaurants as never, restaurantsService as never, outbox as never);

  it('suspends with one audit event telling the owner, drops the cache, and a repeat records nothing', async () => {
    restaurants.suspend.mockResolvedValueOnce({ before: { status: 'OPEN' }, after: { status: 'SUSPENDED' } });
    await expect(service.suspend({ id: 'staff-1' }, 'r1', 'Food safety complaint')).resolves.toEqual({ restaurant: { id: 'r1', status: 'SUSPENDED' }, changed: true });
    const staged = manager.query.mock.calls.map(([, params]) => JSON.parse(params[2]).payload);
    expect(staged).toEqual([
      expect.objectContaining({ action: 'restaurant.suspend', notify: { userId: 'owner-1', messageKey: 'restaurant.suspended', params: { restaurantName: 'Zooba' } } }),
    ]);
    expect(restaurantsService.forget).toHaveBeenCalledWith('r1');

    restaurants.suspend.mockResolvedValueOnce(null);
    await expect(service.suspend({ id: 'staff-1' }, 'r1', 'Again')).resolves.toMatchObject({ changed: false });
    expect(manager.query).toHaveBeenCalledTimes(1);
  });
});

describe('AdminRestaurantActionsService delivery radius (#307)', () => {
  const manager = { query: jest.fn().mockResolvedValue([]), update: jest.fn() };
  const restaurants = {
    findById: jest.fn(),
    transaction: jest.fn((work: (m: unknown) => unknown) => work(manager)),
  };
  const restaurantsService = { forget: jest.fn() };
  const outbox = { kick: jest.fn() };
  const service = new AdminRestaurantActionsService(restaurants as never, restaurantsService as never, outbox as never);

  beforeEach(() => {
    jest.clearAllMocks();
    manager.query.mockResolvedValue([]);
  });

  it('sets the radius: update + audit in one transaction, cache dropped, no notify key', async () => {
    restaurants.findById.mockResolvedValueOnce({ id: 'r1', ownerId: 'owner-1', name: 'Zooba', deliveryRadiusKm: '10.00' });
    await expect(service.setDeliveryRadiusForStaff({ id: 'staff-1' }, 'r1', 4.5, 'şikâyetler üzerine daraltıldı')).resolves.toEqual({
      restaurantId: 'r1',
      deliveryRadiusKm: 4.5,
    });
    expect(manager.update).toHaveBeenCalledTimes(1);
    expect(manager.query).toHaveBeenCalledTimes(1); // yalnız audit INSERT'i
    expect(restaurantsService.forget).toHaveBeenCalledWith('r1');
    expect(outbox.kick).toHaveBeenCalledTimes(1);
  });

  it('clears the radius with null', async () => {
    restaurants.findById.mockResolvedValueOnce({ id: 'r1', ownerId: 'owner-1', name: 'Zooba', deliveryRadiusKm: '10.00' });
    await expect(service.setDeliveryRadiusForStaff({ id: 'staff-1' }, 'r1', null, 'platform varsayılanına dönsün')).resolves.toEqual({
      restaurantId: 'r1',
      deliveryRadiusKm: null,
    });
  });

  it('refuses an unknown restaurant', async () => {
    restaurants.findById.mockResolvedValueOnce(null);
    await expect(service.setDeliveryRadiusForStaff({ id: 'staff-1' }, 'r404', 5, 'neden')).rejects.toThrow('not found');
  });
});
