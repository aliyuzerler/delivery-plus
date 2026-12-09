import { Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { JwtAuthGuard, Roles, RolesGuard, UserRole } from '@food-delivery/shared';
import { DriversRepository } from '../repositories/drivers.repository';

/**
 * Internal only (`/internal/...` is never reached through the gateway). The person page of the staff
 * directory (#214) links a DRIVER account to its driver record.
 */
@ApiExcludeController()
@Controller('internal/drivers')
export class InternalDriversController {
  constructor(private readonly drivers: DriversRepository) {}

  /**
   * Faz 3.2 (#218): delivery-service's live operations board reads who is on the road right now.
   * Lean on purpose: identities stay out (the board shows short ids); status says the rest.
   */
  @Get('online')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async online(@Req() request: { user?: { sub?: string } }): Promise<{ drivers: { id: string; userId: string; status: string }[] }> {
    if (request.user?.sub !== 'system:delivery-service') throw new ForbiddenException('Only delivery-service reads the online drivers');
    const drivers = await this.drivers.findOnline();
    return { drivers: drivers.map((driver) => ({ id: driver.id, userId: driver.userId, status: driver.status })) };
  }

  @Get('by-user/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async byUser(@Param('userId', new ParseUUIDPipe()) userId: string, @Req() request: { user?: { sub?: string } }): Promise<{ id: string }> {
    if (request.user?.sub !== 'system:user-service') throw new ForbiddenException('Only user-service links people to drivers');
    const driver = await this.drivers.findByUserId(userId);
    if (!driver) throw new NotFoundException('No driver for this user');
    return { id: driver.id };
  }
}
