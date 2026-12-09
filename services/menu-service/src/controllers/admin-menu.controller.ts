import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, JwtAuthGuard, JwtPayload, PermissionsGuard, RequirePermissions } from '@food-delivery/shared';
import { MenuService } from '../services/menu.service';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

/** #307: staff flips availability with a reason — ADR 002 applies to every admin mutation. */
export class AdminUpdateAvailabilityDto {
  @IsBoolean()
  available!: boolean;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/**
 * Faz 3.3 / #307: the admin menu browser. Read is the restaurant's own menu through the same
 * cached read the customers get; the only mutation is the availability lever, for operations when
 * the restaurant itself cannot answer (sold out, closed kitchen, app down). Audited; the owner is
 * not notified in-app yet (needs a notification message key — see the ROADMAP).
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('admin/menu')
export class AdminMenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get('restaurants/:restaurantId/menu')
  @RequirePermissions('support.read')
  @ApiOperation({
    summary: "A restaurant's menu for the staff menu browser (support.read)",
    description: 'Categories and on-menu items with prices and availability — the same cached read the customers get.',
  })
  getMenu(@Param('restaurantId', ParseUUIDPipe) restaurantId: string) {
    return this.menuService.getMenu(restaurantId);
  }

  @Patch('menu-items/:id/availability')
  @RequirePermissions('ops.act')
  @ApiOperation({
    summary: 'Flip a menu item availability as staff (ops.act, reason required)',
    description: 'The operations lever when a restaurant cannot answer. Audited with the staff actor and reason; the item stays on the menu.',
  })
  async updateAvailability(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AdminUpdateAvailabilityDto,
  ) {
    return this.menuService.updateAvailabilityForStaff({ id: user.sub, email: user.email }, id, dto);
  }
}
