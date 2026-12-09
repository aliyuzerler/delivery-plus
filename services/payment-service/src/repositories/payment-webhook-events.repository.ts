import { InjectRepository } from '@nestjs/typeorm';
import { QueryDeepPartialEntity, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { PaymentWebhookEvent } from '../entities/payment-webhook-event.entity';
import { isUniqueViolation } from './payments.repository';

/** What a verified webhook told us; the idempotency key is its identity. */
export interface WebhookRecordInput {
  provider: string;
  eventType: string;
  providerPaymentId: string;
  paymentConversationId: string;
  status: string;
  signature: string;
  payload: Record<string, unknown>;
}

export interface WebhookRecordOutcome {
  /** The stored row, or null when this exact event was already recorded (a redelivery). */
  event: PaymentWebhookEvent | null;
}

/**
 * Faz 2.3 (ADR-003): one row per verified provider event, ever. The unique index makes the
 * insert idempotent: a redelivered webhook returns `event: null` and the caller does nothing.
 * `markProcessed` records that the platform acted on it (or deliberately did not).
 */
export class PaymentWebhookEventsRepository {
  constructor(@InjectRepository(PaymentWebhookEvent) private readonly repo: Repository<PaymentWebhookEvent>) {}

  async record(input: WebhookRecordInput): Promise<WebhookRecordOutcome> {
    const id = randomUUID();
    try {
      await this.repo.insert({ id, ...input } as unknown as QueryDeepPartialEntity<PaymentWebhookEvent>);
      const event = this.repo.create({ id, ...input });
      return { event };
    } catch (err) {
      if (isUniqueViolation(err, 'UQ_payment_webhook_events_event')) return { event: null };
      throw err;
    }
  }

  async markProcessed(id: string): Promise<void> {
    await this.repo.update({ id }, { processedAt: () => 'now()' });
  }
}
