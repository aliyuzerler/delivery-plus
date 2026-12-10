import { AdminAudit, AuditTargetType, BadRequestError, ConflictError, NotFoundError } from '@food-delivery/shared';
import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { OutboxRelayService } from '../common/outbox.module';
import { DeliveryZone } from '../entities/delivery-zone.entity';
import { CreateDeliveryZoneDto, SetRestaurantZonesDto, UpdateDeliveryZoneDto } from '../dto/delivery-zone.dto';
import { RestaurantsRepository } from '../repositories/restaurants.repository';
import { ZoneRow, ZonesRepository } from '../repositories/zones.repository';

const SERVICE = 'restaurant-service';

@Injectable()
export class AdminZonesService {
  constructor(
    private readonly zones: ZonesRepository,
    private readonly restaurants: RestaurantsRepository,
    private readonly outbox: OutboxRelayService,
  ) {}

  list(): Promise<ZoneRow[]> {
    return this.zones.list();
  }

  /** The zones a restaurant serves, for the admin screens (name-ordered by the repository). */
  zonesOfRestaurant(restaurantId: string): Promise<DeliveryZone[]> {
    return this.zones.zonesOfRestaurant(restaurantId);
  }

  /** How many restaurants a zone still has, for the update response and the delete guard. */
  async countAssignmentsOf(zoneId: string): Promise<number> {
    return (await this.zones.restaurantsOfZone(zoneId)).length;
  }

  async create(actor: { id: string; email: string | null }, dto: CreateDeliveryZoneDto): Promise<DeliveryZone> {
    if (await this.zones.findByName(dto.name)) {
      throw new ConflictError(`A zone named "${dto.name}" already exists`);
    }
    const zone = await this.zones.create({
      name: dto.name,
      latitude: dto.latitude,
      longitude: dto.longitude,
      radiusKm: String(dto.radiusKm),
      deliveryFee: dto.deliveryFee.toFixed(2),
      isActive: true,
    });
    await this.audit(actor, 'zone.create', 'ZONE', zone.id, dto.reason, null, {
      name: zone.name,
      latitude: zone.latitude,
      longitude: zone.longitude,
      radiusKm: Number(zone.radiusKm),
      deliveryFee: zone.deliveryFee,
      isActive: zone.isActive,
    });
    this.outbox.kick();
    return zone;
  }

  async update(actor: { id: string; email: string | null }, id: string, dto: UpdateDeliveryZoneDto): Promise<DeliveryZone> {
    const before = await this.zones.findById(id);
    if (!before) throw new NotFoundError(`Zone ${id} not found`);
    if (dto.name !== undefined && dto.name !== before.name && (await this.zones.findByName(dto.name))) {
      throw new ConflictError(`A zone named "${dto.name}" already exists`);
    }
    const changes: Partial<DeliveryZone> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.latitude !== undefined) changes.latitude = dto.latitude;
    if (dto.longitude !== undefined) changes.longitude = dto.longitude;
    if (dto.radiusKm !== undefined) changes.radiusKm = String(dto.radiusKm);
    if (dto.deliveryFee !== undefined) changes.deliveryFee = dto.deliveryFee.toFixed(2);
    if (dto.isActive !== undefined) changes.isActive = dto.isActive;
    const after = await this.zones.update(id, changes);
    if (!after) throw new NotFoundError(`Zone ${id} not found`);
    await this.audit(
      actor,
      'zone.update',
      'ZONE',
      id,
      dto.reason,
      {
        name: before.name,
        latitude: before.latitude,
        longitude: before.longitude,
        radiusKm: Number(before.radiusKm),
        deliveryFee: before.deliveryFee,
        isActive: before.isActive,
      },
      {
        name: after.name,
        latitude: after.latitude,
        longitude: after.longitude,
        radiusKm: Number(after.radiusKm),
        deliveryFee: after.deliveryFee,
        isActive: after.isActive,
      },
    );
    this.outbox.kick();
    return after;
  }

  /**
   * Deleting a zone would strand its restaurants inside a visibility rule that no longer
   * exists; staff must clear the assignments first (or reassign them elsewhere). The admin
   * list shows restaurantCount so this is no surprise.
   */
  async delete(actor: { id: string; email: string | null }, id: string, reason: string): Promise<void> {
    const zone = await this.zones.findById(id);
    if (!zone) throw new NotFoundError(`Zone ${id} not found`);
    const assignments = await this.zones.restaurantsOfZone(id);
    if (assignments.length) {
      throw new ConflictError(`Zone ${zone.name} still has ${assignments.length} assigned restaurant(s); move them first`);
    }
    await this.zones.transaction(async (manager: EntityManager) => {
      await this.zones.delete(manager, id);
      await AdminAudit.record(manager, {
        actor,
        permission: 'ops.act',
        action: 'zone.delete',
        targetType: 'ZONE',
        targetId: id,
        reason,
        before: { name: zone.name, isActive: zone.isActive },
        after: null,
        service: SERVICE,
      });
    });
    this.outbox.kick();
  }

  /**
   * Faz 5.1: replace a restaurant's zone assignments wholesale. An empty list returns the
   * restaurant to the plain radius rule. All-or-nothing: an unknown zone id changes nothing.
   */
  async setRestaurantZones(
    actor: { id: string; email: string | null },
    restaurantId: string,
    dto: SetRestaurantZonesDto,
  ): Promise<{ restaurantId: string; zoneIds: string[] }> {
    const restaurant = await this.restaurants.findById(restaurantId);
    if (!restaurant) throw new NotFoundError(`Restaurant ${restaurantId} not found`);
    const unique = [...new Set(dto.zoneIds)];
    const before = (await this.zones.zonesOfRestaurant(restaurantId)).map((zone) => zone.id);
    for (const zoneId of unique) {
      if (!(await this.zones.findById(zoneId))) throw new BadRequestError(`Zone ${zoneId} not found`);
    }
    await this.zones.transaction(async (manager: EntityManager) => {
      await this.zones.setRestaurantZones(manager, restaurantId, unique);
      await AdminAudit.record(manager, {
        actor,
        permission: 'ops.act',
        action: 'restaurant.zones',
        targetType: 'RESTAURANT',
        targetId: restaurantId,
        reason: dto.reason,
        before: { zoneIds: before },
        after: { zoneIds: unique },
        service: SERVICE,
      });
    });
    this.outbox.kick();
    return { restaurantId, zoneIds: unique };
  }

  private async audit(
    actor: { id: string; email: string | null },
    action: string,
    targetType: AuditTargetType,
    targetId: string,
    reason: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
  ): Promise<void> {
    // Zone CRUD is a single-statement change; record the audit event in its own short
    // transaction — the zone change and the event commit or roll back on their own.
    await this.zones.transaction(async (manager: EntityManager) => {
      await AdminAudit.record(manager, {
        actor,
        permission: 'ops.act',
        action,
        targetType,
        targetId,
        reason,
        before,
        after,
        service: SERVICE,
      });
    });
  }
}
