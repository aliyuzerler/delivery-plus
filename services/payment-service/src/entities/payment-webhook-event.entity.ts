import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Faz 2.3 (ADR-003): one row per verified provider webhook, ever. The unique index on
 * (provider, eventType, providerPaymentId, status, paymentConversationId) is the idempotency
 * key: a redelivered event conflicts and is not reprocessed. `processedAt` is null until the
 * platform acted on it (it stays null when the event needs no action, e.g. a terminal payment).
 */
@Entity('payment_webhook_events')
@Index('UQ_payment_webhook_events_event', ['provider', 'eventType', 'providerPaymentId', 'status', 'paymentConversationId'], {
  unique: true,
})
export class PaymentWebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  provider!: string;

  @Column({ type: 'varchar', length: 64 })
  eventType!: string;

  @Column({ type: 'varchar', length: 64 })
  providerPaymentId!: string;

  @Column({ type: 'varchar', length: 64 })
  paymentConversationId!: string;

  @Column({ type: 'varchar', length: 32 })
  status!: string;

  /** The exact signature header we verified, for audit and replay debugging. */
  @Column({ type: 'varchar', length: 256 })
  signature!: string;

  @Column({ type: 'jsonb' })
  payload!: Record<string, unknown>;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt?: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
