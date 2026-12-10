import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Faz 5.2: one day of a restaurant's weekly opening hours, in Istanbul wall-clock time
 * (DECISIONS 004). `opens`/`closes` are "HH:mm" strings; `closes` earlier than `opens` is
 * the overnight shift. A restaurant with no rows has no working-hours rule: it keeps the
 * `status` flag alone (OPEN/BUSY/CLOSED, #286) — the platform default.
 */
@Entity('restaurant_working_hours')
@Index(['restaurantId', 'day'], { unique: true })
export class RestaurantWorkingHours {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column()
  restaurantId!: string;

  /** 0 = Monday … 6 = Sunday (ISO weekday - 1). */
  @Column({ type: 'smallint' })
  day!: number;

  /** "HH:mm" wall-clock Istanbul. */
  @Column({ type: 'varchar', length: 5 })
  opens!: string;

  /** "HH:mm"; earlier than `opens` means the shift crosses midnight. */
  @Column({ type: 'varchar', length: 5 })
  closes!: string;

  /** false = closed that day; the times are kept so the owner's UI round-trips. */
  @Column({ default: true })
  isOpen!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
