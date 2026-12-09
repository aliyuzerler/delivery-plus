import { Body, Controller, ForbiddenException, HttpCode, HttpStatus, NotFoundException, Post, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { JwtAuthGuard, Roles, RolesGuard, UserRole } from '@food-delivery/shared';
import { ProfilesRepository } from '../repositories/profiles.repository';

/** The services allowed to compose a PSP buyer record (#223 / Faz 2.3). */
export const BUYER_LOOKUP_CALLERS = ['system:payment-service'];

export class BuyerLookupDto {
  @IsUUID()
  id!: string;
}

/**
 * Internal only: the buyer's contact fields for a payment (iyzipico requires id, name, email,
 * gsmNumber, registrationAddress, city on every charge). Mirrors internal-names (#214), but
 * exposes what the PSP needs and nothing else: no roles, no notes, no phone-verification state.
 * TCKN is deliberately not looked up: collecting it is a separate KVKK decision (ADR-003).
 */
@ApiExcludeController()
@Controller('internal/users')
export class InternalBuyerController {
  constructor(private readonly profiles: ProfilesRepository) {}

  @Post('buyer')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  @HttpCode(HttpStatus.OK)
  async buyer(@Body() dto: BuyerLookupDto, @Req() request: { user?: { sub?: string } }): Promise<{
    item: { id: string; fullName: string; email: string; phone: string | null; address: string | null; city: string | null };
  }> {
    if (!BUYER_LOOKUP_CALLERS.includes(request.user?.sub ?? '')) throw new ForbiddenException('Not allowed to look up buyers');
    const profile = await this.profiles.findByIds([dto.id]).then((items) => items[0]);
    if (!profile) throw new NotFoundException(`User ${dto.id} not found`);
    return {
      item: {
        id: profile.id,
        fullName: profile.fullName,
        email: profile.email,
        phone: profile.phone ?? null,
        address: profile.address ?? null,
        city: profile.city ?? null,
      },
    };
  }
}
