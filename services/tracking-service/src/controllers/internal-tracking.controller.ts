import { Body, Controller, ForbiddenException, Post, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, IsUUID } from 'class-validator';
import { JwtAuthGuard, Roles, RolesGuard, UserRole } from '@food-delivery/shared';
import { LocationRepository } from '../repositories/location.repository';
import { DriverLocation } from '../entities/location.model';

export class PositionsQueryDto {
  /** The driver app identities locations are reported under (their JWT `sub`), not Driver ids. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @IsUUID('4', { each: true })
  userIds!: string[];
}

/** One dot on the ops board's map (#218): who, where, when. */
export type DriverPositionView = Pick<DriverLocation, 'userId' | 'latitude' | 'longitude' | 'updatedAt'>;

/**
 * Internal only (`/internal/...` is never reached through the gateway): delivery-service's live
 * operations board (#218) reads the current positions of the drivers on its active deliveries.
 * Read-only, no history: each driver's latest report, or nothing for a silent driver.
 */
@ApiExcludeController()
@Controller('internal/tracking')
export class InternalTrackingController {
  constructor(private readonly locations: LocationRepository) {}

  @Post('positions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  async positions(
    @Body() dto: PositionsQueryDto,
    @Req() request: { user?: { sub?: string } },
  ): Promise<{ positions: DriverPositionView[] }> {
    if (request.user?.sub !== 'system:delivery-service') throw new ForbiddenException('Only delivery-service reads the ops positions');
    const found = await this.locations.findMany(dto.userIds);
    return {
      positions: found.map((location) => ({
        userId: location.userId,
        latitude: location.latitude,
        longitude: location.longitude,
        updatedAt: location.updatedAt,
      })),
    };
  }
}
