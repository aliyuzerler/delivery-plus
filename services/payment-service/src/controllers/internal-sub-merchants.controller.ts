import { Body, Controller, ForbiddenException, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard, Roles, RolesGuard, UserRole } from '@food-delivery/shared';
import { PAYMENT_PROVIDER, PaymentProvider } from '../providers/payment-provider';
import { Inject } from '@nestjs/common';

/** The services allowed to onboard sub-merchants (Faz 2.4 / ADR-003). */
export const SUB_MERCHANT_ONBOARDING_CALLERS = ['system:restaurant-service'];

export class SubMerchantOnboardingDto {
  @IsString()
  @Length(1, 64)
  restaurantId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  legalName!: string;

  @IsString()
  @Length(3, 255)
  email!: string;

  /** Turkish mobile in E.164. */
  @IsString()
  @Matches(/^\+90\d{10}$/, { message: 'gsmNumber must be a Turkish mobile in E.164 (+905xxxxxxxxx)' })
  gsmNumber!: string;

  /** Normalized Turkish IBAN: TR + 24 digits, no spaces. */
  @IsString()
  @Matches(/^TR\d{24}$/, { message: 'iban must be a Turkish IBAN (TR + 24 digits, no spaces)' })
  iban!: string;

  /** The restaurant's VKN. */
  @IsString()
  @Matches(/^\d{10}$/, { message: 'taxNumber must be a 10-digit VKN' })
  taxNumber!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  taxOffice!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  address!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  city!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  contactName!: string;

  /** Present when re-submitting: the provider updates the existing registration. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  subMerchantKey?: string;
}

/**
 * Internal only (Faz 2.4): restaurant-service submits a restaurant's payout details and this
 * service registers it with the PSP as the marketplace's sub-merchant. The PSP's verdict —
 * including a decisive refusal with its reason — is data, so the caller stores it and can show it
 * to the owner; only transport failures throw.
 */
@ApiExcludeController()
@Controller('internal/payments')
export class InternalSubMerchantsController {
  constructor(@Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider) {}

  @Post('sub-merchants')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.SYSTEM)
  @HttpCode(HttpStatus.OK)
  async onboard(@Body() dto: SubMerchantOnboardingDto, @Req() request: { user?: { sub?: string } }) {
    if (!SUB_MERCHANT_ONBOARDING_CALLERS.includes(request.user?.sub ?? '')) {
      throw new ForbiddenException('Not allowed to onboard sub-merchants');
    }
    return this.provider.onboardSubMerchant(dto);
  }
}
