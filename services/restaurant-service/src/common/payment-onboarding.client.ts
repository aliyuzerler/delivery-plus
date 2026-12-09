import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SystemTokenService } from './system-token.service';

/** payment-service's verdict on a sub-merchant registration. */
export interface SubMerchantOnboardingResult {
  succeeded: boolean;
  subMerchantKey?: string;
  refusalReason?: string;
}

/** The payout fields payment-service needs to register the restaurant with the PSP. */
export interface SubMerchantOnboardingRequest {
  restaurantId: string;
  legalName: string;
  email: string;
  gsmNumber: string;
  iban: string;
  taxNumber: string;
  taxOffice: string;
  address: string;
  city: string;
  contactName: string;
  subMerchantKey?: string;
}

/**
 * Faz 2.4 (ADR-003): restaurant-service → payment-service, the only path to the PSP. SYSTEM
 * token, internal route, caller allowlist on the other side. A decisive PSP refusal comes back
 * as data; only transport failures throw (the profile stays PENDING and the owner can retry).
 */
@Injectable()
export class PaymentOnboardingClient {
  private readonly logger = new Logger(PaymentOnboardingClient.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly systemToken: SystemTokenService,
  ) {}

  async onboard(request: SubMerchantOnboardingRequest): Promise<SubMerchantOnboardingResult> {
    const response = await fetch(`${this.config.paymentServiceUrl}/internal/payments/sub-merchants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: await this.systemToken.mint() },
      body: JSON.stringify(request),
    });
    if (!response.ok) {
      this.logger.warn(`payment-service onboarding answered HTTP ${response.status} for restaurant ${request.restaurantId}`);
      throw new Error(`Sub-merchant onboarding failed (HTTP ${response.status})`);
    }
    return (await response.json()) as SubMerchantOnboardingResult;
  }
}
