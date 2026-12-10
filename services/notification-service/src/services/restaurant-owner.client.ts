import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { INTERNAL_AUTH_HEADERS, signInternalRequest } from '@food-delivery/shared';
import { APP_CONFIG, AppConfig } from '../config/app-config';

/**
 * Faz 5.5 (#229): who owns a restaurant — notification-service asks, so the "new order" push
 * reaches the owner's devices without the order event carrying the owner's userId (it never
 * did; the restaurant owns that mapping). HMAC-signed internal request (the settlement
 * pattern). 404 (unknown restaurant, or a restaurant-service older than Faz 5.5) is a normal
 * answer: the caller skips the push rather than notify a guessed user.
 */
@Injectable()
export class RestaurantOwnerClient {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async findOwner(restaurantId: string): Promise<string | null> {
    const path = `/internal/restaurants/${encodeURIComponent(restaurantId)}/owner`;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = randomUUID();
    const signature = signInternalRequest({
      method: 'GET',
      path,
      timestamp,
      nonce,
      body: {},
      service: this.config.internalAuthService,
      secret: this.config.internalAuthSecret,
    });
    const response = await fetch(`${this.config.restaurantServiceUrl}${path}`, {
      method: 'GET',
      headers: {
        [INTERNAL_AUTH_HEADERS.service]: this.config.internalAuthService,
        [INTERNAL_AUTH_HEADERS.timestamp]: timestamp,
        [INTERNAL_AUTH_HEADERS.nonce]: nonce,
        [INTERNAL_AUTH_HEADERS.signature]: signature,
      },
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      // Fail silent: a push is best-effort; the owner's board still shows the order.
      return null;
    }
    const body = (await response.json()) as { ownerId: string };
    return body.ownerId;
  }
}
