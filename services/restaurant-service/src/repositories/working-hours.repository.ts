import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import type { WorkingDay } from '@food-delivery/shared';
import { RestaurantWorkingHours } from '../entities/restaurant-working-hours.entity';

/** One row of the owner's weekly editor and the public display. */
export type WorkingHoursRow = {
  /** 0 = Monday … 6 = Sunday, the shared WorkingDay literal. */
  day: WorkingDay;
  opens: string;
  closes: string;
  isOpen: boolean;
};

const toRow = (entity: RestaurantWorkingHours): WorkingHoursRow => ({
  day: entity.day as WorkingDay,
  opens: entity.opens,
  closes: entity.closes,
  isOpen: entity.isOpen,
});

@Injectable()
export class WorkingHoursRepository {
  constructor(private readonly manager: EntityManager) {}

  /** Runs `work` in a transaction on the manager's connection (the repositories' pattern). */
  transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.manager.transaction(work);
  }

  /** The restaurant's week, day-ordered; empty when no rule is configured. */
  async ofRestaurant(restaurantId: string): Promise<WorkingHoursRow[]> {
    const rows = await this.manager.find(RestaurantWorkingHours, {
      where: { restaurantId },
      order: { day: 'ASC' },
    });
    return rows.map(toRow);
  }

  /** The weeks of every listed restaurant, for the public list's open badge (batched). */
  async byRestaurants(restaurantIds: string[]): Promise<Map<string, WorkingHoursRow[]>> {
    const map = new Map<string, WorkingHoursRow[]>();
    if (!restaurantIds.length) return map;
    const rows = await this.manager.find(RestaurantWorkingHours, {
      where: { restaurantId: In(restaurantIds) },
      order: { day: 'ASC' },
    });
    for (const row of rows) {
      const list = map.get(row.restaurantId) ?? [];
      list.push(toRow(row));
      map.set(row.restaurantId, list);
    }
    return map;
  }

  /** Replace the restaurant's week wholesale, inside the caller's transaction. */
  async replaceWeek(manager: EntityManager, restaurantId: string, week: WorkingHoursRow[]): Promise<void> {
    await manager.delete(RestaurantWorkingHours, { restaurantId });
    if (week.length) {
      await manager.insert(RestaurantWorkingHours, week.map((row) => ({
        restaurantId,
        day: row.day,
        opens: row.opens,
        closes: row.closes,
        isOpen: row.isOpen,
      })));
    }
  }
}
