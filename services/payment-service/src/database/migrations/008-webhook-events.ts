import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 2.3 (ADR-003): idempotent webhook processing. Every verified provider event is recorded
 * once; a redelivered event hits the unique key and is answered 200 without reprocessing —
 * the same idea as the outbox's deterministic event ids, applied to inbound PSP notifications.
 */
export class WebhookEvents1700000000007 implements MigrationInterface {
  name = 'WebhookEvents1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "payment_webhook_events" (
        "id" uuid PRIMARY KEY,
        "provider" varchar(20) NOT NULL,
        "eventType" varchar(64) NOT NULL,
        "providerPaymentId" varchar(64) NOT NULL,
        "paymentConversationId" varchar(64) NOT NULL,
        "status" varchar(32) NOT NULL,
        "signature" varchar(256) NOT NULL,
        "payload" jsonb NOT NULL,
        "processedAt" TIMESTAMP WITH TIME ZONE,
        "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_payment_webhook_events_event"
        ON "payment_webhook_events" ("provider", "eventType", "providerPaymentId", "status", "paymentConversationId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_payment_webhook_events_event"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payment_webhook_events"`);
  }
}
