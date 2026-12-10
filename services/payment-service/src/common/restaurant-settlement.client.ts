import { Inject, Injectable, Logger } from '@nestjs/common';
import { assertValidUuidV4 } from '@food-delivery/shared';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SystemTokenService } from './system-token.service';

/** What a charge needs to know about a restaurant's payout registration. */
export interface RestaurantSettlement {
  /** Null until the PSP accepted the registration (status ACTIVE). */
  subMerchantKey: string | null;
  subMerchantStatus: 'PENDING' | 'ACTIVE' | 'REJECTED';
}

/**
 * Faz 2.4 (ADR-003): reads a restaurant's sub-merchant registration from restaurant-service —
 * the payout profile is the restaurant domain's data; this service only asks for the part a
 * charge needs. SYSTEM token, internal route. 404 (no profile yet) is a normal answer, not an
 * error: charges without settlement stay on the platform account, which the simulator accepts
 * and iyzipico refuses (the restaurant is told to finish its payout registration).
 */
@Injectable()
export class RestaurantSettlementClient {
  private readonly logger = new Logger(RestaurantSettlementClient.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly systemToken: SystemTokenService,
  ) {}

  /**
   * Faz 5.4: the restaurant's own marketplace commission rate (null = the platform default).
   * SYSTEM token, internal route — the settlement pattern. Fail closed like getSettlement:
   * a charge must not split money on stale knowledge.
   */
  async getCommissionRate(restaurantId: string): Promise<number | null> {
    const safeRestaurantId = assertValidUuidV4(restaurantId, 'restaurantId');
    const response = await fetch(`${this.config.restaurantServiceUrl}/internal/restaurants/${safeRestaurantId}/commission-rate`, {
      headers: { Authorization: await this.systemToken.mint() },
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      this.logger.warn(`restaurant-service commission-rate lookup failed (HTTP ${response.status})`);
      throw new Error(`Commission-rate lookup for restaurant ${safeRestaurantId} failed (HTTP ${response.status})`);
    }
    const body = (await response.json()) as { commissionRate: number | null };
    return body.commissionRate;
  }

  async getSettlement(restaurantId: string): Promise<RestaurantSettlement | null> {
    const safeRestaurantId = assertValidUuidV4(restaurantId, 'restaurantId');
    const response = await fetch(`${this.config.restaurantServiceUrl}/internal/restaurants/${safeRestaurantId}/settlement`, {
      headers: { Authorization: await this.systemToken.mint() },
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      // Fail closed: a charge must not split money on stale knowledge.
      this.logger.warn(`restaurant-service settlement lookup failed (HTTP ${response.status})`);
      throw new Error(`Settlement lookup for restaurant ${safeRestaurantId} failed (HTTP ${response.status})`);
    }
    return (await response.json()) as RestaurantSettlement;
  }
}
