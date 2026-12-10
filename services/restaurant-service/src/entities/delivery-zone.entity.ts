import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Faz 5.1: a staff-defined delivery zone. A circle: centre + radius, with its own delivery
 * fee in TRY. A restaurant assigned to ≥1 zone is visible only inside those zones (the
 * circle rule replaces the radius rule); the zone the customer's point falls in decides the
 * fee at checkout, snapshotted onto the order.
 */
@Entity('delivery_zones')
export class DeliveryZone {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Staff-facing name, e.g. "Kadıköy"; not shown to customers. */
  @Index({ unique: true })
  @Column({ length: 80 })
  name!: string;

  @Column({ type: 'double precision' })
  latitude!: number;

  @Column({ type: 'double precision' })
  longitude!: number;

  /** 0.1–30 km; a zone should stay comfortably smaller than the city. */
  @Column({ type: 'numeric', precision: 5, scale: 2 })
  radiusKm!: string;

  /** The zone's delivery fee in TRY (what the customer pays), e.g. "29.90". */
  @Column({ type: 'numeric', precision: 8, scale: 2 })
  deliveryFee!: string;

  @Column({ default: true })
  isActive!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

/**
 * Faz 5.1: which zones a restaurant serves. A restaurant with rows here is visible only
 * inside its zones; with no rows it keeps the plain delivery-radius rule.
 */
@Entity('restaurant_delivery_zones')
@Index(['restaurantId', 'zoneId'], { unique: true })
export class RestaurantDeliveryZone {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column()
  restaurantId!: string;

  @Index()
  @Column()
  zoneId!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
