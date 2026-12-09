import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, PermissionsGuard, RateLimitGuard, RequirePermissions } from '@food-delivery/shared';
import { AdminOpsService, OpsBoard } from '../services/admin-ops.service';

/**
 * Faz 3.2 / #218: the live operations board, published as /api/admin/deliveries/ops/board. One call,
 * the whole picture: the dispatch queue, the road, the kitchen, the couriers and their positions.
 * Read-only — acting on what it shows happens through the support actions (Order 360, #219) and the
 * driver tools, each audited where the money and the dispatch move.
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard, RateLimitGuard)
@Controller('admin/deliveries')
export class AdminOpsController {
  constructor(private readonly ops: AdminOpsService) {}

  @Get('ops/board')
  @RequirePermissions('ops.read')
  @ApiOperation({
    summary: 'The live operations board in one call (ops.read)',
    description:
      'The dispatch queue with ages (stuck past the threshold flagged), deliveries on the road, the kitchen orders that aged out, the online couriers and the live positions of the drivers on active deliveries. A part that fails degrades to empty, never to a failed board.',
  })
  board(): Promise<OpsBoard> {
    return this.ops.board();
  }
}
