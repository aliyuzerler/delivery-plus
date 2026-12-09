import { ConflictError } from '@food-delivery/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SystemTokenService } from './system-token.service';

/**
 * #219 (support re-dispatch): order-service → delivery-service. Asks delivery-service to put a
 * stuck delivery back in the dispatch queue: the assigned driver (who never picked up) is released,
 * the delivery returns to CREATED, and the order.ready event re-enters auto-dispatch. Transport
 * failures throw (the support action fails and can be retried); a 409 from delivery-service means
 * the delivery moved on — the caller reports it, never guesses.
 */
@Injectable()
export class DeliveryServiceClient {
  private readonly logger = new Logger(DeliveryServiceClient.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly systemToken: SystemTokenService,
  ) {}

  async requeueDelivery(orderId: string, reason: string): Promise<{ requeued: boolean; deliveryId: string } | null> {
    const response = await fetch(`${this.config.deliveryServiceUrl}/internal/deliveries/by-order/${orderId}/requeue`, {
      method: 'POST',
      headers: { Authorization: await this.systemToken.mint(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    if (response.status === 404) return null;
    if (response.status === 409) {
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      throw new ConflictError(body.message ?? 'Teslimat yeniden kuyruğa alınamadı');
    }
    if (!response.ok) {
      this.logger.warn(`delivery requeue answered HTTP ${response.status} for order ${orderId}`);
      throw new Error(`Delivery requeue for order ${orderId} failed (HTTP ${response.status})`);
    }
    return (await response.json()) as { requeued: boolean; deliveryId: string };
  }
}
