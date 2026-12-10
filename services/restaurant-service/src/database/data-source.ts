import { DataSource } from 'typeorm';
import { Restaurant } from '../entities/restaurant.entity';
import { DeliveryZone, RestaurantDeliveryZone } from '../entities/delivery-zone.entity';
import { RestaurantReview } from '../entities/restaurant-review.entity';
import { RestaurantWorkingHours } from '../entities/restaurant-working-hours.entity';
import { buildTypeOrmConfig } from './typeorm.config';

export default new DataSource(
  buildTypeOrmConfig(
    process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/restaurant_service',
    [Restaurant, DeliveryZone, RestaurantDeliveryZone, RestaurantWorkingHours, RestaurantReview],
  ),
);
