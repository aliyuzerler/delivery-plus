import { Inject, Injectable } from '@nestjs/common';
import { BadRequestError, NotFoundError } from '@food-delivery/shared';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SystemTokenService } from './system-token.service';

/** The buyer's contact fields, as user-service's internal /internal/users/buyer returns them. */
export interface BuyerProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  address: string | null;
  city: string | null;
}

/**
 * Faz 2.3 (ADR-003): reads a customer's contact fields to compose a PSP buyer record. Mirrors
 * OrderServiceClient: SYSTEM token, internal route, service owns nothing about users.
 */
@Injectable()
export class UserServiceClient {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly systemToken: SystemTokenService,
  ) {}

  async getBuyer(customerId: string): Promise<BuyerProfile> {
    const response = await fetch(`${this.config.userServiceUrl}/internal/users/buyer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: await this.systemToken.mint() },
      body: JSON.stringify({ id: customerId }),
    });

    if (response.status === 404) throw new NotFoundError(`Customer ${customerId} not found`);
    if (!response.ok) throw new BadRequestError(`Failed to fetch buyer profile of customer ${customerId}`);

    const body = (await response.json()) as { item: BuyerProfile };
    return body.item;
  }
}
