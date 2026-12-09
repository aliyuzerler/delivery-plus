import { BadRequestError, ForbiddenError, NotFoundError } from '@food-delivery/shared';
import { Injectable, Logger } from '@nestjs/common';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PayoutProfilesRepository, PayoutProfileInput } from '../repositories/payout-profiles.repository';
import { PaymentOnboardingClient } from '../common/payment-onboarding.client';
import { RestaurantsRepository } from '../repositories/restaurants.repository';

/** What the owner submits; `legalName`, `taxNumber` and `gsmNumber` come from the restaurant. */
export class SubmitPayoutProfileDto {
  /** Turkish IBAN, with or without spaces ("TR.. ...."); stored normalized. */
  @IsString()
  @Matches(/^TR[\d ]{24,34}$/i, { message: 'iban must be a Turkish IBAN (TR + 24 digits, spaces allowed)' })
  iban!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  taxOffice!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  contactName!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  city!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  address!: string;
}

/** The owner's view: the IBAN is masked — the full value is payout data, not profile trivia. */
export interface PayoutProfileView {
  ibanMasked: string;
  taxOffice: string;
  contactName: string;
  email: string;
  city: string;
  address: string;
  subMerchantStatus: 'PENDING' | 'ACTIVE' | 'REJECTED';
  subMerchantRejectionReason?: string | null;
  updatedAt: Date;
}

/**
 * Faz 2.4 (ADR-003): the payout registration of an approved restaurant. The owner submits the
 * payout details; the service composes the PSP's onboarding request from the restaurant's legal
 * data (VKN, legal name, contact phone) plus what the owner added (IBAN, vergi dairesi, …), and
 * payment-service registers it. The verdict lands on the profile: ACTIVE with the settlement
 * key, or REJECTED with the PSP's reason for the owner to fix and re-submit.
 */
@Injectable()
export class PayoutProfilesService {
  private readonly logger = new Logger(PayoutProfilesService.name);

  constructor(
    private readonly profiles: PayoutProfilesRepository,
    private readonly restaurants: RestaurantsRepository,
    private readonly onboarding: PaymentOnboardingClient,
  ) {}

  async submit(restaurantId: string, requesterId: string, dto: SubmitPayoutProfileDto): Promise<PayoutProfileView> {
    const restaurant = await this.restaurants.findById(restaurantId);
    if (!restaurant) throw new NotFoundError(`Restaurant ${restaurantId} not found`);
    if (restaurant.ownerId !== requesterId) throw new ForbiddenError('You do not own this restaurant');
    // Only an approved restaurant can be paid: onboarding before approval would register a
    // business that may never open.
    if (restaurant.approvalStatus !== 'APPROVED') {
      throw new BadRequestError('Ödeme kaydı yalnız onaylı restoranlar için açılabilir.');
    }

    const input = normalizePayoutInput(dto);
    const existing = await this.profiles.findByRestaurantId(restaurantId);

    const profile = await this.profiles.upsertPending(restaurantId, input);
    const result = await this.onboarding.onboard({
      restaurantId,
      legalName: restaurant.legalName ?? restaurant.name,
      email: input.email,
      gsmNumber: restaurant.contactPhone ?? '',
      iban: input.iban,
      taxNumber: restaurant.vkn ?? '',
      taxOffice: input.taxOffice,
      address: input.address,
      city: input.city,
      contactName: input.contactName,
      // A re-submit of an already accepted registration updates it, never duplicates it.
      subMerchantKey: existing?.subMerchantKey ?? undefined,
    });
    if (result.succeeded && result.subMerchantKey) {
      await this.profiles.markActive(restaurantId, result.subMerchantKey);
      this.logger.log(`Payout profile of restaurant ${restaurantId} is ACTIVE (${result.subMerchantKey})`);
    } else {
      await this.profiles.markRejected(restaurantId, result.refusalReason ?? 'Sağlayıcı kaydı kabul etmedi');
    }
    const stored = await this.profiles.findByRestaurantId(restaurantId);
    if (!stored) throw new NotFoundError(`Payout profile of restaurant ${restaurantId} disappeared`);
    return this.view(stored);
  }

  async get(restaurantId: string, requesterId: string): Promise<PayoutProfileView> {
    const restaurant = await this.restaurants.findById(restaurantId);
    if (!restaurant) throw new NotFoundError(`Restaurant ${restaurantId} not found`);
    if (restaurant.ownerId !== requesterId) throw new ForbiddenError('You do not own this restaurant');
    const profile = await this.profiles.findByRestaurantId(restaurantId);
    if (!profile) throw new NotFoundError(`Restaurant ${restaurantId} has no payout profile`);
    return this.view(profile);
  }

  private view(profile: NonNullable<Awaited<ReturnType<PayoutProfilesRepository['findByRestaurantId']>>>): PayoutProfileView {
    return {
      ibanMasked: maskIban(profile.iban),
      taxOffice: profile.taxOffice,
      contactName: profile.contactName,
      email: profile.email,
      city: profile.city,
      address: profile.address,
      subMerchantStatus: profile.subMerchantStatus,
      subMerchantRejectionReason: profile.subMerchantRejectionReason ?? null,
      updatedAt: profile.updatedAt,
    };
  }
}

/** Normalizes and validates the submission: IBAN (format + mod-97) and the PSP's required fields. */
export function normalizePayoutInput(dto: SubmitPayoutProfileDto): PayoutProfileInput {
  const iban = (dto.iban ?? '').replace(/\s+/g, '').toUpperCase();
  if (!/^TR\d{24}$/.test(iban)) {
    throw new BadRequestError('IBAN TR ile başlamalı ve 26 karakter olmalı (TR + 24 hane).');
  }
  if (!isValidIbanChecksum(iban)) {
    throw new BadRequestError('IBAN sağlama (mod-97) tutmuyor; numarayı kontrol edin.');
  }
  const taxOffice = dto.taxOffice?.trim() ?? '';
  if (taxOffice.length < 2) throw new BadRequestError('Vergi dairesi zorunludur.');
  const contactName = dto.contactName?.trim() ?? '';
  if (contactName.length < 2) throw new BadRequestError('Yetkili adı zorunludur.');
  const email = dto.email?.trim() ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestError('Geçerli bir e-posta zorunludur.');
  const city = dto.city?.trim() ?? '';
  if (city.length < 2) throw new BadRequestError('Şehir zorunludur.');
  const address = dto.address?.trim() ?? '';
  if (address.length < 5) throw new BadRequestError('Adres zorunludur.');
  return { iban, taxOffice, contactName, email, city, address };
}

/** ISO 13616 mod-97: move the first 4 chars to the end, interpret A=10..Z=35, remainder must be 1. */
export function isValidIbanChecksum(iban: string): boolean {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const digits = [...rearranged].map((ch) => (ch >= '0' && ch <= '9' ? ch : String(ch.charCodeAt(0) - 55))).join('');
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

/** "TR33 0011 … 1234" → "TR••••••••••••••••1234": enough to recognize, never to copy. */
export function maskIban(iban: string): string {
  return `${iban.slice(0, 2)}${'•'.repeat(iban.length - 6)}${iban.slice(-4)}`;
}
