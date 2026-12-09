import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard, Roles, RolesGuard, UserRole, CurrentUser, JwtPayload } from '@food-delivery/shared';
import { PayoutProfilesService, SubmitPayoutProfileDto } from '../services/payout-profiles.service';

/**
 * Faz 2.4 (ADR-003): the payout registration of a restaurant. The owner submits the payout
 * details (`PUT`); the PSP's verdict is on the profile (`GET`). The settlement route is internal
 * only — payment-service asks for the part a charge needs (the ACTIVE sub-merchant key).
 */
@ApiExcludeController()
@Controller('restaurants')
export class PayoutProfilesController {
  constructor(private readonly payoutProfiles: PayoutProfilesService) {}

  @Put(':id/payout-profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESTAURANT_OWNER)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Submit/update the restaurant's payout details (owner only; registers it as the marketplace's sub-merchant)" })
  async submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtPayload, @Body() dto: SubmitPayoutProfileDto) {
    return this.payoutProfiles.submit(id, user.sub, dto);
  }

  @Get(':id/payout-profile')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.RESTAURANT_OWNER)
  @ApiBearerAuth()
  @ApiOperation({ summary: "The restaurant's payout registration (owner only; IBAN masked)" })
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtPayload) {
    return this.payoutProfiles.get(id, user.sub);
  }

}
