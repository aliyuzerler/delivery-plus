import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '@food-delivery/shared';
import { AdminOpsController } from './admin-ops.controller';
import { AdminOpsService } from '../services/admin-ops.service';

describe('AdminOpsController (#218)', () => {
  const ops = { board: jest.fn() };
  const controller = new AdminOpsController(ops as unknown as AdminOpsService);

  it('the board needs ops.read', () => {
    expect(new Reflector().get(PERMISSIONS_KEY, AdminOpsController.prototype.board)).toEqual(['ops.read']);
  });

  it('routes the read through the service, unfiltered', async () => {
    ops.board.mockResolvedValueOnce({ counts: { waitingDispatch: 0, onTheRoad: 0, kitchenStuck: 0, onlineDrivers: 0 } });
    await controller.board();
    expect(ops.board).toHaveBeenCalledTimes(1);
  });
});
