import { DeliveryStatus } from '@food-delivery/shared';
import { AdminOpsService } from './admin-ops.service';
import { DeliveriesRepository } from '../repositories/deliveries.repository';
import { DriverServiceClient } from '../common/driver-service.client';
import { OrderServiceClient } from '../common/order-service.client';
import { RestaurantServiceClient } from '../common/restaurant-service.client';
import { TrackingServiceClient } from '../common/tracking-service.client';
import { Delivery } from '../entities/delivery.entity';

const NOW = new Date('2026-12-09T12:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const waiting = (id: string, orderId: string, waitedMinutes: number): Partial<Delivery> => ({
  id,
  orderId,
  status: DeliveryStatus.CREATED,
  createdAt: minutesAgo(waitedMinutes),
});

const onRoad = (id: string, orderId: string, status: DeliveryStatus, driverId: string | undefined, assignedMinutes: number | null): Partial<Delivery> => ({
  id,
  orderId,
  status,
  driverId,
  createdAt: minutesAgo(60),
  ...(assignedMinutes !== null ? { assignedAt: minutesAgo(assignedMinutes) } : {}),
});

describe('AdminOpsService (#218 live operations board)', () => {
  let deliveries: { findWaitingForDriver: jest.Mock; findAllActive: jest.Mock };
  let driverClient: { onlineDrivers: jest.Mock };
  let orderClient: { stuckKitchenOrders: jest.Mock; getOrder: jest.Mock };
  let restaurantClient: { getRestaurant: jest.Mock };
  let trackingClient: { positions: jest.Mock };
  let service: AdminOpsService;

  beforeEach(() => {
    deliveries = { findWaitingForDriver: jest.fn().mockResolvedValue([]), findAllActive: jest.fn().mockResolvedValue([]) };
    driverClient = { onlineDrivers: jest.fn().mockResolvedValue([]) };
    orderClient = { stuckKitchenOrders: jest.fn().mockResolvedValue([]), getOrder: jest.fn() };
    restaurantClient = { getRestaurant: jest.fn() };
    trackingClient = { positions: jest.fn().mockResolvedValue([]) };
    service = new AdminOpsService(
      deliveries as unknown as DeliveriesRepository,
      driverClient as unknown as DriverServiceClient,
      orderClient as unknown as OrderServiceClient,
      restaurantClient as unknown as RestaurantServiceClient,
      trackingClient as unknown as TrackingServiceClient,
    );
  });

  it('assembles the whole picture in one call, oldest attention signals first', async () => {
    deliveries.findWaitingForDriver.mockResolvedValue([waiting('d1', 'o1', 4), waiting('d2', 'o2', 12)]);
    deliveries.findAllActive.mockResolvedValue([
      onRoad('d3', 'o3', DeliveryStatus.DRIVER_ASSIGNED, 'kurye-1' as string | undefined, 20),
      onRoad('d4', 'o4', DeliveryStatus.IN_TRANSIT, 'kurye-2' as string | undefined, 9),
    ]);
    driverClient.onlineDrivers.mockResolvedValue([
      { id: 'kurye-1', userId: 'u1', status: 'BUSY' },
      { id: 'kurye-2', userId: 'u2', status: 'BUSY' },
      { id: 'kurye-3', userId: 'u3', status: 'AVAILABLE' },
    ]);
    orderClient.stuckKitchenOrders.mockResolvedValue([
      { id: 'o9', restaurantId: 'r9', customerId: 'c9', status: 'PREPARING', updatedAt: minutesAgo(47).toISOString() },
    ]);
    orderClient.getOrder.mockImplementation(async (orderId: string) => ({ id: orderId, restaurantId: `r-${orderId}`, customerId: 'c1' }));
    restaurantClient.getRestaurant.mockImplementation(async (restaurantId: string) => ({ id: restaurantId, name: `Restoran ${restaurantId}` }));
    trackingClient.positions.mockResolvedValue([
      { userId: 'u1', latitude: 41.01, longitude: 28.97, updatedAt: NOW.toISOString() },
    ]);

    const board = await service.board(NOW);

    expect(board.counts).toEqual({ waitingDispatch: 2, onTheRoad: 2, kitchenStuck: 1, onlineDrivers: 3 });
    // Dağıtım kuyruğu: yaş + eşik bayrağı + restoran adı (siparişten çözülür)
    expect(board.waitingDispatch).toEqual([
      { deliveryId: 'd1', orderId: 'o1', restaurantId: 'r-o1', restaurantName: 'Restoran r-o1', waitingMinutes: 4, stuck: false },
      { deliveryId: 'd2', orderId: 'o2', restaurantId: 'r-o2', restaurantName: 'Restoran r-o2', waitingMinutes: 12, stuck: true },
    ]);
    // Yolda: DRIVER_ASSIGNED 20dk > 15dk eşiği → takıldı; IN_TRANSIT asla takılmaz
    expect(board.onTheRoad[0]).toMatchObject({ deliveryId: 'd3', status: DeliveryStatus.DRIVER_ASSIGNED, driverId: 'kurye-1', assignedMinutes: 20, stuck: true });
    expect(board.onTheRoad[1]).toMatchObject({ deliveryId: 'd4', status: DeliveryStatus.IN_TRANSIT, stuck: false });
    // Mutfak: 47dk takılma + ad
    expect(board.kitchenStuck[0]).toMatchObject({ orderId: 'o9', restaurantName: 'Restoran r9', stuckMinutes: 47, status: 'PREPARING' });
    // Kuryeler: aktif teslimatıyla eşleşir
    expect(board.onlineDrivers).toContainEqual({ driverId: 'kurye-1', userId: 'u1', status: 'BUSY', activeDeliveryId: 'd3' });
    expect(board.onlineDrivers).toContainEqual({ driverId: 'kurye-3', userId: 'u3', status: 'AVAILABLE', activeDeliveryId: null });
    // Konumlar yalnız aktif teslimatın sürücüsünden (u1); sessiz kurye yoktur
    expect(trackingClient.positions).toHaveBeenCalledWith(['u1', 'u2']);
    expect(board.positions).toEqual([{ userId: 'u1', latitude: 41.01, longitude: 28.97, updatedAt: NOW.toISOString() }]);
    // Eşikler cevapla gelir: panel neye göre bayrakladığını bilir
    expect(board.thresholds).toEqual({ waitingDispatchStuckMinutes: 10, assignedNotPickedStuckMinutes: 15, kitchenStuckMinutes: 30 });
  });

  it('degrades honestly: a failed part is empty, the rest of the board still answers', async () => {
    deliveries.findWaitingForDriver.mockResolvedValue([waiting('d1', 'o1', 3)]);
    orderClient.getOrder.mockRejectedValue(new Error('order down'));
    driverClient.onlineDrivers.mockRejectedValue(new Error('driver down'));
    trackingClient.positions.mockRejectedValue(new Error('tracking down'));
    orderClient.stuckKitchenOrders.mockRejectedValue(new Error('kitchen down'));

    const board = await service.board(NOW);

    expect(board.counts).toEqual({ waitingDispatch: 1, onTheRoad: 0, kitchenStuck: 0, onlineDrivers: 0 });
    expect(board.waitingDispatch[0]).toMatchObject({ deliveryId: 'd1', waitingMinutes: 3, stuck: false, restaurantName: null });
    expect(board.positions).toEqual([]);
  });

  it('custom thresholds drive the flags, not the defaults', async () => {
    service.thresholds = { waitingDispatchStuckMinutes: 2, assignedNotPickedStuckMinutes: 5, kitchenStuckMinutes: 10 };
    deliveries.findWaitingForDriver.mockResolvedValue([waiting('d1', 'o1', 3)]);
    orderClient.stuckKitchenOrders.mockResolvedValue([]);

    const board = await service.board(NOW);
    expect(board.waitingDispatch[0].stuck).toBe(true); // 3dk > 2dk
    expect(orderClient.stuckKitchenOrders).toHaveBeenCalledWith(10); // order-service'e giden eşik
  });
});
