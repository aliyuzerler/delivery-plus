import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryDeepPartialEntity, Repository } from 'typeorm';
import { RestaurantPayoutProfile } from '../entities/restaurant-payout-profile.entity';

/** What the owner submits for a payout registration (before any PSP answer). */
export interface PayoutProfileInput {
  iban: string;
  taxOffice: string;
  contactName: string;
  email: string;
  city: string;
  address: string;
}

/**
 * Faz 2.4: the restaurant's payout profile. One per restaurant; `upsertPending` writes the
 * owner's submission (a re-submit replaces the details and clears any earlier refusal), the
 * onboarding result then marks it ACTIVE with the key or REJECTED with the reason.
 */
@Injectable()
export class PayoutProfilesRepository {
  constructor(@InjectRepository(RestaurantPayoutProfile) private readonly repo: Repository<RestaurantPayoutProfile>) {}

  findByRestaurantId(restaurantId: string): Promise<RestaurantPayoutProfile | null> {
    return this.repo.findOne({ where: { restaurantId } });
  }

  async upsertPending(restaurantId: string, input: PayoutProfileInput): Promise<RestaurantPayoutProfile> {
    const changes = {
      iban: input.iban,
      taxOffice: input.taxOffice,
      contactName: input.contactName,
      email: input.email,
      city: input.city,
      address: input.address,
      subMerchantKey: null,
      subMerchantStatus: 'PENDING' as const,
      subMerchantRejectionReason: null,
    } as unknown as QueryDeepPartialEntity<RestaurantPayoutProfile>;
    const existing = await this.findByRestaurantId(restaurantId);
    if (existing) {
      await this.repo.update({ id: existing.id }, changes);
      return (await this.findByRestaurantId(restaurantId))!;
    }
    const created = this.repo.create({ id: crypto.randomUUID(), restaurantId, ...input, subMerchantStatus: 'PENDING' });
    return this.repo.save(created);
  }

  /** The PSP accepted: the key settles charges from now on. */
  async markActive(restaurantId: string, subMerchantKey: string): Promise<void> {
    await this.repo.update({ restaurantId }, { subMerchantKey, subMerchantStatus: 'ACTIVE', subMerchantRejectionReason: null });
  }

  /** The PSP refused: the owner sees the reason and may re-submit. */
  async markRejected(restaurantId: string, reason: string): Promise<void> {
    await this.repo.update({ restaurantId }, { subMerchantStatus: 'REJECTED', subMerchantRejectionReason: reason.slice(0, 300) });
  }
}
