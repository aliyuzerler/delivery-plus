import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, JwtAuthGuard, JwtPayload, PermissionsGuard, RateLimitGuard, RequirePermissions } from '@food-delivery/shared';
import { AdminZonesService } from '../services/admin-zones.service';
import { CreateDeliveryZoneDto, DeleteDeliveryZoneDto, SetRestaurantZonesDto, UpdateDeliveryZoneDto } from '../dto/delivery-zone.dto';

const actorOf = (user: JwtPayload) => ({ id: user.sub, email: user.email ?? null });

/** The public shape of a zone row, both for the list and for create/update responses. */
const toZoneRow = (zone: {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusKm: string;
  deliveryFee: string;
  isActive: boolean;
  createdAt: Date;
}, restaurantCount: number) => ({
  id: zone.id,
  name: zone.name,
  latitude: zone.latitude,
  longitude: zone.longitude,
  radiusKm: Number(zone.radiusKm),
  deliveryFee: zone.deliveryFee,
  isActive: zone.isActive,
  restaurantCount,
  createdAt: zone.createdAt,
});

/**
 * Faz 5.1: staff-defined delivery zones, published as /api/admin/zones. Every mutation
 * carries a reason and lands in the audit log, like the other staff actions (ADR 002).
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard, RateLimitGuard)
@Controller('admin/zones')
export class AdminZonesController {
  constructor(private readonly zones: AdminZonesService) {}

  @Get()
  @RequirePermissions('ops.read')
  @ApiOperation({ summary: 'List delivery zones with their restaurant counts (ops.read)' })
  list() {
    return this.zones.list();
  }

  @Post()
  @RequirePermissions('ops.act')
  @ApiOperation({ summary: 'Create a delivery zone: centre, radius and its own delivery fee (ops.act, reason required)' })
  async create(@Body() dto: CreateDeliveryZoneDto, @CurrentUser() user: JwtPayload) {
    const zone = await this.zones.create(actorOf(user), dto);
    return toZoneRow(zone, 0);
  }

  @Patch(':id')
  @RequirePermissions('ops.act')
  @ApiOperation({ summary: 'Update a zone: name, centre, radius, fee or active state (ops.act, reason required)' })
  async update(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateDeliveryZoneDto, @CurrentUser() user: JwtPayload) {
    const zone = await this.zones.update(actorOf(user), id, dto);
    return toZoneRow(zone, await this.zones.countAssignmentsOf(id));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ops.act')
  @ApiOperation({ summary: 'Delete a zone; refused while restaurants are still assigned to it (ops.act, reason required)' })
  remove(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: DeleteDeliveryZoneDto, @CurrentUser() user: JwtPayload) {
    return this.zones.delete(actorOf(user), id, dto.reason);
  }

  /** Declared before /restaurant/:restaurantId so nothing is parsed as an id. */
  @Get('restaurant/:restaurantId')
  @RequirePermissions('support.read')
  @ApiOperation({ summary: 'The zones a restaurant serves, name-ordered (support.read)' })
  async zonesOf(@Param('restaurantId', new ParseUUIDPipe()) restaurantId: string) {
    return (await this.zones.zonesOfRestaurant(restaurantId)).map((zone) => toZoneRow(zone, 0));
  }
}

/**
 * Faz 5.1: a restaurant's zone assignments live under its own admin path, like the other
 * per-restaurant staff actions.
 */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard, RateLimitGuard)
@Controller('admin/restaurants')
export class AdminRestaurantZonesController {
  constructor(private readonly zones: AdminZonesService) {}

  @Get(':id/zones')
  @RequirePermissions('support.read')
  @ApiOperation({ summary: 'List the zones this restaurant serves (support.read)' })
  async listForRestaurant(@Param('id', new ParseUUIDPipe()) id: string) {
    return (await this.zones.zonesOfRestaurant(id)).map((zone) => toZoneRow(zone, 0));
  }

  @Put(':id/zones')
  @RequirePermissions('ops.act')
  @ApiOperation({ summary: "Replace the zones a restaurant serves; an empty list returns it to the radius rule (ops.act, reason required)" })
  setZones(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: SetRestaurantZonesDto, @CurrentUser() user: JwtPayload) {
    return this.zones.setRestaurantZones(actorOf(user), id, dto);
  }
}
