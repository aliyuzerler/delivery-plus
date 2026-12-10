import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  RestaurantStatus,
  ForbiddenError,
  INTERNAL_AUTH_HEADERS,
  NotFoundError,
  BadRequestError,
  assertValidUuidV4,
  signInternalRequest,
} from '@food-delivery/shared';
import { APP_CONFIG, AppConfig } from '../config/app-config';

export interface RestaurantDto {
  id: string;
  name: string;
  status: RestaurantStatus;
  latitude: number | null;
  longitude: number | null;
  deliveryRadiusKm: number;
  /** #208: always APPROVED from the public route; absent from a restaurant-service older than #208. */
  approvalStatus?: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  /**
   * Faz 5.1: the active zones this restaurant serves; empty (or absent from an older
   * restaurant-service) means the plain radius rule applies.
   */
  deliveryZones?: { id: string; name: string; deliveryFee: string; latitude: number; longitude: number; radiusKm: number }[];
  /** Faz 5.2: whether the weekly hours (Istanbul wall-clock) say open right now; absent from an older restaurant-service = the status flag decides alone. */
  isOpenNow?: boolean;
}

@Injectable()
export class RestaurantServiceClient {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async getRestaurant(restaurantId: string): Promise<RestaurantDto> {
    const safeRestaurantId = assertValidUuidV4(restaurantId, 'restaurantId');
    const response = await fetch(`${this.config.restaurantServiceUrl}/restaurants/${safeRestaurantId}`);

    if (response.status === 404) {
      throw new NotFoundError(`Restaurant ${safeRestaurantId} not found`);
    }
    if (!response.ok) {
      throw new BadRequestError(`Failed to fetch restaurant ${safeRestaurantId}`);
    }

    return (await response.json()) as RestaurantDto;
  }

  /**
   * Faz 5.2: asks restaurant-service whether the restaurant takes new orders right now —
   * the status flag (#286) and the weekly hours (Istanbul wall-clock) both apply, the same
   * rule the public list shows. Returns null from an older restaurant-service (absent route):
   * the caller then keeps the status-flag-only check.
   */
  async isOpenNowInternal(restaurantId: string): Promise<boolean | null> {
    const path = `/internal/restaurants/${encodeURIComponent(restaurantId)}/open`;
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
    if (response.status === 404) return null; // older restaurant-service: no route, keep the status-flag rule
    if (!response.ok) {
      throw new BadRequestError(`Failed to check whether restaurant ${restaurantId} is open`);
    }
    const body = (await response.json()) as { open: boolean };
    return body.open;
  }

  /**
   * Faz 5.1: asks restaurant-service which zone the delivery point falls in — the same rule
   * the public list applies, so quote, order and listing always agree. The internal route
   * is HMAC-signed like the ownership check. Returns null when no zone covers the point
   * (the flat platform fee applies) — that is a normal state, not an error.
   */
  async zoneAtPoint(
    lat: number,
    lng: number,
  ): Promise<{ id: string; name: string; deliveryFee: string; latitude: number; longitude: number; radiusKm: number } | null> {
    const path = `/internal/zones/at-point?lat=${lat}&lng=${lng}`;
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
    if (!response.ok) {
      throw new BadRequestError(`Failed to resolve the delivery zone of (${lat}, ${lng})`);
    }
    const body = (await response.json()) as {
      zone: { id: string; name: string; deliveryFee: string; latitude: number; longitude: number; radiusKm: number } | null;
    };
    return body.zone;
  }

  /**
   * Faz 5.1: asks restaurant-service which zone the delivery point falls in — the same rule
   * the public list applies, so quote, order and listing always agree. The internal route
   * is HMAC-signed like the ownership check. Returns null when no zone covers the point
   * (the flat platform fee applies) — that is a normal state, not an error.
   */

  async assertOwnership(restaurantId: string, requesterId: string): Promise<void> {
    const safeRestaurantId = assertValidUuidV4(restaurantId, 'restaurantId');
    const safeRequesterId = assertValidUuidV4(requesterId, 'requesterId');
    const url = `${this.config.restaurantServiceUrl}/restaurants/${safeRestaurantId}/ownership/${safeRequesterId}`;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = randomUUID();
    const signature = signInternalRequest({
      method: 'GET',
      path: `/restaurants/${safeRestaurantId}/ownership/${safeRequesterId}`,
      timestamp,
      nonce,
      body: {},
      service: this.config.internalAuthService,
      secret: this.config.internalAuthSecret,
    });

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        [INTERNAL_AUTH_HEADERS.service]: this.config.internalAuthService,
        [INTERNAL_AUTH_HEADERS.timestamp]: timestamp,
        [INTERNAL_AUTH_HEADERS.nonce]: nonce,
        [INTERNAL_AUTH_HEADERS.signature]: signature,
      },
    });

    if (response.status === 404) {
      throw new NotFoundError(`Restaurant ${safeRestaurantId} not found`);
    }
    if (response.status === 403) {
      throw new ForbiddenError('You do not own this restaurant');
    }
    if (!response.ok) {
      throw new Error(`restaurant-service ownership check failed (status ${response.status})`);
    }
  }
}
