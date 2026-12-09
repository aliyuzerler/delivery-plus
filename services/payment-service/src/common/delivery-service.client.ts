import { BadRequestError } from '@food-delivery/shared';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SystemTokenService } from './system-token.service';

/**
 * Faz 3.3 (#220): payment-service → delivery-service. The finance views read the courier payout
 * total per Istanbul day; the ledger itself is delivery-service's data.
 */
@Injectable()
export class DeliveryServiceClient {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly systemToken: SystemTokenService,
  ) {}

  async payoutsDaily(fromIso: string, toIso: string): Promise<{ date: string; payoutTotal: string; entryCount: number }[]> {
    const response = await fetch(
      `${this.config.deliveryServiceUrl}/internal/deliveries/finance/payouts-daily?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
      { headers: { Authorization: await this.systemToken.mint() } },
    );
    if (!response.ok) throw new BadRequestError(`Failed to read the courier payouts (status ${response.status})`);
    return ((await response.json()) as { days: { date: string; payoutTotal: string; entryCount: number }[] }).days;
  }
}
