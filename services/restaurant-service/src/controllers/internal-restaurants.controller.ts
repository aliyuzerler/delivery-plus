import { BadRequestException, Controller, ForbiddenException, Get, HttpCode, HttpStatus, NotFoundException, Param, ParseUUIDPipe, Query, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { JwtAuthGuard, Roles, RolesGuard, UserRole } from '@food-delivery/shared';
import { RestaurantsRepository } from '../repositories/restaurants.repository';
import { ZonesRepository } from '../repositories/zones.repository';
import { WorkingHoursRepository } from '../repositories/working-hours.repository';
import { isOpenNow } from '@food-delivery/shared';
import { InternalAuthGuard } from '../guards/internal-auth.guard';
import { PayoutProfilesRepository } from '../repositories/payout-profiles.repository';

/** The services allowed to read a restaurant's settlement state (Faz 2.4). */
export const SETTLEMENT_CALLERS = ['system:payment-service'];

/**
 * Internal only (`/internal/...` is never reached through the gateway). The person page of the staff
 * directory (#214) links a RESTAURANT_OWNER account to the restaurant it owns.
 */
@ApiExcludeController()
@Controller('internal/restaurants')
export class InternalRestaurantsController {
  constructor(
    private readonly restaurants: RestaurantsRepository,
    private readonly profiles: PayoutProfilesRepository,
    private readonly zonesRepo: ZonesRepository,
    private readonly workingHours: WorkingHoursRepository,
  ) {}

  /**
   * Faz 5.1: which active zone covers this point, nearest zone first. HMAC-signed internal
   * request (the ownership-check pattern), so order-service can price and gate checkout by
   * the same rule the public list applies. `{ zone: null }` is a normal answer: no zone
   * covers the point, so the flat platform fee applies.
   */
  @Get('zones/at-point')
  @UseGuards(InternalAuthGuard)
  @HttpCode(HttpStatus.OK)
  async zoneAtPoint(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
  ): Promise<{ zone: { id: string; name: string; deliveryFee: string; latitude: number; longitude: number; radiusKm: number } | null }> {
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new BadRequestException('lat and lng must be numbers');
    }
    const [zone] = await this.zonesRepo.zonesAtPoint(latitude, longitude);
    return {
      zone: zone
        ? { id: zone.id, name: zone.name, deliveryFee: zone.deliveryFee, latitude: zone.latitude, longitude: zone.longitude, radiusKm: Number(zone.radiusKm) }
        : null,
    };
  }

  /**
   * Faz 5.2: is the restaurant open to new orders right now? The status flag (#286) and the
   * weekly hours (Istanbul wall-clock) both apply; hours win only when a week is configured.
   * HMAC-signed internal request (the ownership-check pattern) so order-service can gate
   * checkout by the same rule the public list shows.
   */
  @Get(':id/open')
  @UseGuards(InternalAuthGuard)
  @HttpCode(HttpStatus.OK)
  async isOpenNow(@Param('id', new ParseUUIDPipe()) id: string): Promise<{ open: boolean; status: string; workingHoursConfigured: boolean }> {
    const restaurant = await this.restaurants.findById(id);
    if (!restaurant) throw new NotFoundException(`Restaurant ${id} not found`);
    const week = await this.workingHours.ofRestaurant(id);
    return {
      open: week.length ? isOpenNow(week) : restaurant.status === 'OPEN',
      status: restaurant.status,
      workingHoursConfigured: week.length > 0,
    };
  }

  @Get('by-owner/:ownerId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async byOwner(@Param('ownerId', new ParseUUIDPipe()) ownerId: string, @Req() request: { user?: { sub?: string } }): Promise<{ ids: string[] }> {
    if (request.user?.sub !== 'system:user-service') throw new ForbiddenException('Only user-service links people to restaurants');
    return { ids: (await this.restaurants.findByOwner(ownerId)).map((restaurant) => restaurant.id) };
  }

  /**
   * Faz 2.4: what a charge needs to know about a restaurant's payout registration — the ACTIVE
   * sub-merchant key or why there is none. Payment-service only; 404 when the owner has not
   * submitted a payout profile yet (a normal state, not an error).
   */
  /**
   * Faz 5.4: the restaurant's effective marketplace commission rate — its own override, or
   * null when it is on the platform default (payment-service then uses PAYMENT_COMMISSION_RATE).
   * HMAC-signed internal request (the settlement pattern), so payment-service prices the
   * sub-merchant split at checkout with the same rate the admin panel manages.
   */
  /**
   * Faz 5.5 (#229): the userId of the restaurant's owner, so notification-service can push
   * the "new order" notification to the owner's devices. HMAC-signed internal request (the
   * settlement pattern). 404 when the restaurant is unknown; the caller then skips the push
   * (an event must never notify the wrong user).
   */
  @Get(':id/owner')
  @UseGuards(InternalAuthGuard)
  @HttpCode(HttpStatus.OK)
  async owner(@Param('id', new ParseUUIDPipe()) id: string): Promise<{ ownerId: string }> {
    const restaurant = await this.restaurants.findById(id);
    if (!restaurant) throw new NotFoundException(`Restaurant ${id} not found`);
    return { ownerId: restaurant.ownerId };
  }

  @Get(':id/commission-rate')
  @UseGuards(InternalAuthGuard)
  @HttpCode(HttpStatus.OK)
  async commissionRate(@Param('id', new ParseUUIDPipe()) id: string): Promise<{ commissionRate: number | null }> {
    const restaurant = await this.restaurants.findById(id);
    if (!restaurant) throw new NotFoundException(`Restaurant ${id} not found`);
    return { commissionRate: restaurant.commissionRate ?? null };
  }

  @Get(':id/settlement')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  @HttpCode(HttpStatus.OK)
  async settlement(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: { user?: { sub?: string } },
  ): Promise<{ subMerchantKey: string | null; subMerchantStatus: string }> {
    if (!SETTLEMENT_CALLERS.includes(request.user?.sub ?? '')) {
      throw new ForbiddenException('Not allowed to read settlement state');
    }
    const profile = await this.profiles.findByRestaurantId(id);
    if (!profile) throw new NotFoundException(`Restaurant ${id} has no payout profile`);
    // Only an ACTIVE registration settles charges; the key never leaves for anything less.
    return {
      subMerchantKey: profile.subMerchantStatus === 'ACTIVE' ? profile.subMerchantKey ?? null : null,
      subMerchantStatus: profile.subMerchantStatus,
    };
  }
}
