import { Column, CreateDateColumn, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Order } from './order.entity';

export const ORDER_HISTORY_KINDS = ['STATUS', 'NOTE'] as const;
export type OrderHistoryKind = (typeof ORDER_HISTORY_KINDS)[number];

/**
 * Faz 3.1 / Order 360 (#217): one row per status change, written in the same transaction as the
 * change itself, plus support notes (#219). `actorId` is a user id, `system`, `system:<service>` or
 * null (unknown); the pair (actorId, actorRole) is what the panel shows as "who did it".
 */
@Entity('order_status_history')
export class OrderStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column()
  orderId!: string;

  /** STATUS for a transition; NOTE for a support note (#219). */
  @Column({ type: 'varchar', length: 20, default: 'STATUS' })
  kind!: OrderHistoryKind;

  @Column({ type: 'varchar', length: 30, nullable: true })
  fromStatus!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  toStatus!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  actorId!: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  actorRole!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason!: string | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @OneToOne(() => Order, { createForeignKeyConstraints: false })
  @JoinColumn({ name: 'orderId' })
  order?: Order;

  @CreateDateColumn()
  createdAt!: Date;
}
