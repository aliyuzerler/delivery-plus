import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { DeliveryZone, RestaurantDeliveryZone } from '../entities/delivery-zone.entity';

/** One row of the admin zone list: the zone plus how many restaurants serve it. */
export type ZoneRow = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
  deliveryFee: string;
  isActive: boolean;
  restaurantCount: number;
  createdAt: Date;
};

@Injectable()
export class ZonesRepository {
  constructor(private readonly manager: EntityManager) {}

  /** Runs `work` in a transaction on the manager's connection (the repositories' pattern). */
  transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.manager.transaction(work);
  }

  list(): Promise<ZoneRow[]> {
    return this.manager
      .createQueryBuilder(DeliveryZone, 'z')
      .addSelect((subquery) => subquery
        .select('COUNT(*)')
        .from(RestaurantDeliveryZone, 'rdz')
        .where('rdz.zoneId = z.id'),
        'restaurantCount')
      .orderBy('z.name', 'ASC')
      .getRawAndEntities()
      .then(({ entities, raw }) => entities.map((zone, index) => ({
        id: zone.id,
        name: zone.name,
        latitude: zone.latitude,
        longitude: zone.longitude,
        radiusKm: Number(zone.radiusKm),
        deliveryFee: zone.deliveryFee,
        isActive: zone.isActive,
        restaurantCount: Number(raw[index].restaurantCount),
        createdAt: zone.createdAt,
      })));
  }

  findById(id: string): Promise<DeliveryZone | null> {
    return this.manager.findOne(DeliveryZone, { where: { id } });
  }

  findByName(name: string): Promise<DeliveryZone | null> {
    return this.manager.findOne(DeliveryZone, { where: { name } });
  }

  /** Faz 5.1: every active zone, name-ordered (for the public list's zone lookup). */
  listActiveZones(): Promise<DeliveryZone[]> {
    return this.manager.find(DeliveryZone, { where: { isActive: true }, order: { name: 'ASC' } });
  }

  create(zone: Pick<DeliveryZone, 'name' | 'latitude' | 'longitude' | 'radiusKm' | 'deliveryFee' | 'isActive'>): Promise<DeliveryZone> {
    return this.manager.save(DeliveryZone, zone);
  }

  /** update() with the object-empty guard the other repositories use. */
  async update(id: string, changes: Partial<DeliveryZone>): Promise<DeliveryZone | null> {
    if (!Object.keys(changes).length) return this.findById(id);
    await this.manager.update(DeliveryZone, id, changes);
    return this.findById(id);
  }

  async delete(manager: EntityManager, id: string): Promise<void> {
    // The pair rows go with the zone (FK CASCADE); audit history lives in Kafka, not here.
    await manager.delete(DeliveryZone, id);
  }

  /** The zones a restaurant serves, name-ordered for stable display. */
  async zonesOfRestaurant(restaurantId: string): Promise<DeliveryZone[]> {
    const rows = await this.manager.find(RestaurantDeliveryZone, { where: { restaurantId } });
    if (!rows.length) return [];
    return this.manager.find(DeliveryZone, { where: { id: In(rows.map((row) => row.zoneId)) }, order: { name: 'ASC' } });
  }

  /** Every restaurant serving a zone, for the delete guard. */
  restaurantsOfZone(zoneId: string): Promise<RestaurantDeliveryZone[]> {
    return this.manager.find(RestaurantDeliveryZone, { where: { zoneId } });
  }

  /** Which active zones cover the given point, nearest first. */
  async zonesAtPoint(lat: number, lng: number): Promise<DeliveryZone[]> {
    const distanceExpression = `
      6371 * 2 * ASIN(SQRT(LEAST(1,
        POWER(SIN(RADIANS(z.latitude - :lat) / 2), 2)
        + COS(RADIANS(:lat)) * COS(RADIANS(z.latitude))
        * POWER(SIN(RADIANS(z.longitude - :lng) / 2), 2)
      )))
    `;
    return this.manager
      .createQueryBuilder(DeliveryZone, 'z')
      .addSelect(distanceExpression, 'distanceKm')
      .where('z.isActive = true')
      .andWhere(`${distanceExpression} <= z.radiusKm::double precision`)
      .setParameters({ lat, lng })
      .orderBy('"distanceKm"', 'ASC')
      .getRawAndEntities()
      .then(({ entities }) => entities);
  }

  /** Replace a restaurant's assignments wholesale, inside the caller's transaction. */
  async setRestaurantZones(manager: EntityManager, restaurantId: string, zoneIds: string[]): Promise<void> {
    await manager.delete(RestaurantDeliveryZone, { restaurantId });
    if (zoneIds.length) {
      await manager.insert(RestaurantDeliveryZone, zoneIds.map((zoneId) => ({ restaurantId, zoneId })));
    }
  }

  /** For the public list: the active zone ids assigned to each restaurant, batched. */
  async activeZoneIdsByRestaurant(restaurantIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (!restaurantIds.length) return map;
    const rows = await this.manager
      .createQueryBuilder(RestaurantDeliveryZone, 'rdz')
      .innerJoin(DeliveryZone, 'z', 'z.id = rdz.zoneId')
      .where('rdz.restaurantId IN (:...restaurantIds)', { restaurantIds })
      .andWhere('z.isActive = true')
      .getRawMany<{ restaurantId: string; zoneId: string }>();
    for (const row of rows) {
      const list = map.get(row.restaurantId) ?? [];
      list.push(row.zoneId);
      map.set(row.restaurantId, list);
    }
    return map;
  }
}
