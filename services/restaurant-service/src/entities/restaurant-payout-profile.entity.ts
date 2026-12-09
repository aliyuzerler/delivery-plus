import { Column, CreateDateColumn, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Restaurant } from './restaurant.entity';

export const SUB_MERCHANT_STATUSES = ['PENDING', 'ACTIVE', 'REJECTED'] as const;
export type SubMerchantStatus = (typeof SUB_MERCHANT_STATUSES)[number];

/**
 * Faz 2.4 (ADR-003): a restaurant's payout registration. The owner submits the payout details
 * once; payment-service registers the restaurant as the marketplace's sub-merchant and the PSP's
 * `subMerchantKey` lands here (with status ACTIVE). Only the ACTIVE key settles charges; a
 * decisive PSP refusal is stored with its reason so the owner can fix and re-submit.
 */
@Entity('restaurant_payout_profiles')
export class RestaurantPayoutProfile {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column()
  restaurantId!: string;

  /** Normalized Turkish IBAN (26 chars: TR + 24 digits, no spaces). */
  @Column({ type: 'varchar', length: 26 })
  iban!: string;

  @Column({ type: 'varchar', length: 120 })
  taxOffice!: string;

  @Column({ type: 'varchar', length: 200 })
  contactName!: string;

  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'varchar', length: 120 })
  city!: string;

  @Column({ type: 'text' })
  address!: string;

  /** The PSP's sub-merchant id; null until the registration was accepted. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  subMerchantKey?: string | null;

  @Column({ type: 'varchar', length: 20, default: 'PENDING' })
  subMerchantStatus!: SubMerchantStatus;

  /** The PSP's (or validation's) reason for the latest rejection, shown to the owner. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  subMerchantRejectionReason?: string | null;

  @OneToOne(() => Restaurant, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'restaurantId' })
  restaurant?: Restaurant;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
