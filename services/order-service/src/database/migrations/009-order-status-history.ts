import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 3.1 / Order 360 (#217): the order's own timeline, one row per status change (written in the
 * same transaction as the change) plus support notes (#219). The panel's order detail screen reads
 * it; `order.cancelled` and the outbox keep their own copies — this table is the ordered, actor-aware
 * view of what happened, not the source of truth for the state machine.
 */
export class OrderStatusHistory1700000000009 implements MigrationInterface {
  name = 'OrderStatusHistory1700000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "order_status_history" (
        "id" uuid PRIMARY KEY,
        "orderId" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
        "kind" varchar(20) NOT NULL DEFAULT 'STATUS',
        "fromStatus" varchar(30),
        "toStatus" varchar(30),
        "actorId" varchar(100),
        "actorRole" varchar(20),
        "reason" varchar(500),
        "note" text,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_order_status_history_order" ON "order_status_history" ("orderId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "order_status_history"`);
  }
}
