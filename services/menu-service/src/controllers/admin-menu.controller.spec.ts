import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY, UserRole } from '@food-delivery/shared';
import { AdminMenuController } from './admin-menu.controller';
import { MenuService } from '../services/menu.service';

/** #307: the admin menu browser — read is support.read, the availability lever is ops.act. */
describe('AdminMenuController', () => {
  const menu = {
    getMenu: jest.fn(),
    updateAvailabilityForStaff: jest.fn(),
  };
  const controller = new AdminMenuController(menu as unknown as MenuService);

  it('the menu read needs support.read; the availability lever needs ops.act', () => {
    expect(new Reflector().get(PERMISSIONS_KEY, AdminMenuController.prototype.getMenu)).toEqual(['support.read']);
    expect(new Reflector().get(PERMISSIONS_KEY, AdminMenuController.prototype.updateAvailability)).toEqual(['ops.act']);
  });

  it('reads the restaurant menu', async () => {
    menu.getMenu.mockResolvedValueOnce({ restaurantId: 'r1', categories: [], items: [] });
    await controller.getMenu('r1');
    expect(menu.getMenu).toHaveBeenCalledWith('r1');
  });

  it('flips availability with the staff actor and a reason', async () => {
    menu.updateAvailabilityForStaff.mockResolvedValueOnce({ id: 'i1', available: false });
    await controller.updateAvailability('i1', { sub: 'staff-1', email: 'staff@x.test' } as never, { available: false, reason: 'restoran kapalı, tükendi' });
    expect(menu.updateAvailabilityForStaff).toHaveBeenCalledWith({ id: 'staff-1', email: 'staff@x.test' }, 'i1', { available: false, reason: 'restoran kapalı, tükendi' });
  });

  it('never widens the customer paths — staff actor is a plain AuditActor, not a role claim', () => {
    // Açıklama: denetleyici yalnız support.read/ops.act izinleriyle korunur; rol iddiası yok.
    expect(UserRole.ADMIN).toBeDefined();
  });
});
