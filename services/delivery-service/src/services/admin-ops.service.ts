import { DeliveryStatus } from '@food-delivery/shared';
import { Injectable, Logger } from '@nestjs/common';
import { Delivery } from '../entities/delivery.entity';
import { DeliveriesRepository } from '../repositories/deliveries.repository';
import { DriverServiceClient } from '../common/driver-service.client';
import { OrderServiceClient } from '../common/order-service.client';
import { RestaurantServiceClient } from '../common/restaurant-service.client';
import { TrackingServiceClient, DriverPosition } from '../common/tracking-service.client';

/** A delivery nobody has claimed yet, aging in the dispatch queue. */
export interface WaitingDispatchView {
  deliveryId: string;
  orderId: string;
  restaurantId: string;
  restaurantName: string | null;
  waitingMinutes: number;
  stuck: boolean;
}

/** A delivery on the road right now (orderId joins it to the Order 360 screen). */
export interface ActiveDeliveryView {
  deliveryId: string;
  orderId: string;
  status: DeliveryStatus;
  driverId: string | null;
  assignedMinutes: number | null;
  stuck: boolean;
}

/** An order the kitchen has held past the board's threshold. */
export interface KitchenStuckView {
  orderId: string;
  restaurantId: string;
  restaurantName: string | null;
  status: string;
  stuckMinutes: number;
}

/** A driver on the road; `activeDeliveryId` joins them to their delivery on the board. */
export interface OnlineDriverView {
  driverId: string;
  userId: string;
  status: string;
  activeDeliveryId: string | null;
}

/** What the operations board shows in one call (#218), assembled by delivery-service. */
export interface OpsBoard {
  generatedAt: string;
  thresholds: { waitingDispatchStuckMinutes: number; assignedNotPickedStuckMinutes: number; kitchenStuckMinutes: number };
  counts: { waitingDispatch: number; onTheRoad: number; kitchenStuck: number; onlineDrivers: number };
  waitingDispatch: WaitingDispatchView[];
  onTheRoad: ActiveDeliveryView[];
  kitchenStuck: KitchenStuckView[];
  onlineDrivers: OnlineDriverView[];
  positions: DriverPosition[];
}

/** The attention thresholds (minutes); conservative defaults, tunable per environment. */
export interface OpsThresholds {
  waitingDispatchStuckMinutes: number;
  assignedNotPickedStuckMinutes: number;
  kitchenStuckMinutes: number;
}

export const DEFAULT_OPS_THRESHOLDS: OpsThresholds = {
  waitingDispatchStuckMinutes: 10,
  assignedNotPickedStuckMinutes: 15,
  kitchenStuckMinutes: 30,
};

/**
 * Faz 3.2 / #218: the live operations board. One read-only call assembles the whole picture from
 * the services that own each part — the dispatch queue and the road (this service), the online
 * couriers (driver-service), the stuck kitchen orders (order-service), the live positions
 * (tracking-service) and the restaurant names (restaurant-service). Degradation is honest: if a
 * part fails to answer, the board still renders the rest and logs why — never a guess, never blank.
 */
@Injectable()
export class AdminOpsService {
  private readonly logger = new Logger(AdminOpsService.name);

  constructor(
    private readonly deliveries: DeliveriesRepository,
    private readonly driverClient: DriverServiceClient,
    private readonly orderClient: OrderServiceClient,
    private readonly restaurantClient: RestaurantServiceClient,
    private readonly trackingClient: TrackingServiceClient,
  ) {}

  /** Tests override these; production keeps the conservative defaults. */
  thresholds: OpsThresholds = { ...DEFAULT_OPS_THRESHOLDS };

  async board(now = new Date()): Promise<OpsBoard> {
    // Each part is independent: one failing read never blanks the whole board.
    const [waiting, active, onlineDrivers, kitchenStuck] = await Promise.all([
      this.settle(this.deliveries.findWaitingForDriver(100), []),
      this.settle(this.deliveries.findAllActive(), []),
      this.settle(this.driverClient.onlineDrivers(), []),
      this.settle(this.orderClient.stuckKitchenOrders(this.thresholds.kitchenStuckMinutes), []),
    ]);

    const minutesSince = (from: Date | string | null | undefined): number | null =>
      from ? Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 60_000)) : null;

    // The dispatch queue is the small, slow list: read each order once (its restaurant decides the
    // claim radius, so ops needs to know WHERE the food waits) and its restaurant's name.
    const waitingOrders = await Promise.all(
      waiting.map((delivery) => this.settle(this.orderClient.getOrder(delivery.orderId), null)),
    );
    // Restaurant names once per restaurant on the board, whichever queue shows it.
    const nameOf = await this.nameResolver([
      ...new Set([...waitingOrders.map((order) => order?.restaurantId ?? ''), ...kitchenStuck.map((order) => order.restaurantId)]),
    ]);

    const waitingDispatch: WaitingDispatchView[] = waiting.map((delivery, index) => {
      const restaurantId = waitingOrders[index]?.restaurantId ?? '';
      const waitingMinutes = minutesSince(delivery.createdAt) ?? 0;
      return {
        deliveryId: delivery.id,
        orderId: delivery.orderId,
        restaurantId,
        restaurantName: restaurantId ? (nameOf(restaurantId) ?? null) : null,
        waitingMinutes,
        stuck: waitingMinutes >= this.thresholds.waitingDispatchStuckMinutes,
      };
    });

    const onTheRoad: ActiveDeliveryView[] = active.map((delivery) => {
      const assignedMinutes = minutesSince(delivery.assignedAt ?? null);
      return {
        deliveryId: delivery.id,
        orderId: delivery.orderId,
        status: delivery.status,
        driverId: delivery.driverId ?? null,
        assignedMinutes,
        // A courier who claimed it but never picked it up is the board's loudest stuck signal.
        stuck:
          delivery.status === DeliveryStatus.DRIVER_ASSIGNED &&
          (assignedMinutes ?? 0) >= this.thresholds.assignedNotPickedStuckMinutes,
      };
    });

    const activeByDriver = new Map(onTheRoad.filter((d) => d.driverId).map((d) => [d.driverId as string, d.deliveryId]));
    const online: OnlineDriverView[] = onlineDrivers.map((driver) => ({
      driverId: driver.id,
      userId: driver.userId,
      status: driver.status,
      activeDeliveryId: activeByDriver.get(driver.id) ?? null,
    }));

    const kitchen: KitchenStuckView[] = kitchenStuck.map((order) => ({
      orderId: order.id,
      restaurantId: order.restaurantId,
      restaurantName: nameOf(order.restaurantId) ?? null,
      status: order.status,
      stuckMinutes: minutesSince(order.updatedAt) ?? 0,
    }));

    // Live positions of the couriers on the board's active deliveries (tracking keys by user id).
    const userIdByDriver = new Map(online.map((driver) => [driver.driverId, driver.userId]));
    const positionUserIds = onTheRoad
      .map((delivery) => delivery.driverId)
      .filter((id): id is string => Boolean(id))
      .map((driverId) => userIdByDriver.get(driverId))
      .filter((id): id is string => Boolean(id));
    const positions = await this.settle(this.trackingClient.positions(positionUserIds), []);

    return {
      generatedAt: now.toISOString(),
      thresholds: this.thresholds,
      counts: {
        waitingDispatch: waitingDispatch.length,
        onTheRoad: onTheRoad.length,
        kitchenStuck: kitchen.length,
        onlineDrivers: online.length,
      },
      waitingDispatch,
      onTheRoad,
      kitchenStuck: kitchen,
      onlineDrivers: online,
      positions,
    };
  }

  /** Names once per restaurant on the board; a failed read is just a null, never a failed board. */
  private async nameResolver(restaurantIds: string[]): Promise<(restaurantId: string) => string | null> {
    const names = new Map<string, string>();
    await Promise.all(
      restaurantIds.map(async (restaurantId) => {
        try {
          names.set(restaurantId, (await this.restaurantClient.getRestaurant(restaurantId)).name);
        } catch (error) {
          this.logger.warn(`Ops board: no name for restaurant ${restaurantId} (${String(error)})`);
        }
      }),
    );
    return (restaurantId) => names.get(restaurantId) ?? null;
  }

  /** A part of the board that fails to answer degrades to its fallback, loudly. */
  private async settle<T>(read: Promise<T>, fallback: T): Promise<T> {
    try {
      return await read;
    } catch (error) {
      this.logger.error(`Ops board part failed (${String(error)}); serving the rest`);
      return fallback;
    }
  }
}
