import { BadRequestError } from '@food-delivery/shared';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SystemTokenService } from './system-token.service';

/** One dot on the ops board's map (#218). */
export interface DriverPosition {
  userId: string;
  latitude: number;
  longitude: number;
  updatedAt: string;
}

/**
 * Faz 3.2 (#218): delivery-service → tracking-service. Reads the current positions of the drivers
 * on the board's active deliveries: each driver's latest report, keyed by their user id (the one
 * they post under). A driver with no report is simply absent — a silent courier is board reality.
 */
@Injectable()
export class TrackingServiceClient {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly systemToken: SystemTokenService,
  ) {}

  async positions(userIds: string[]): Promise<DriverPosition[]> {
    if (userIds.length === 0) return [];
    const response = await fetch(`${this.config.trackingServiceUrl}/internal/tracking/positions`, {
      method: 'POST',
      headers: { Authorization: await this.systemToken.mint(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: [...new Set(userIds)] }),
    });
    if (!response.ok) throw new BadRequestError('Failed to read the courier positions');
    return ((await response.json()) as { positions: DriverPosition[] }).positions;
  }
}
