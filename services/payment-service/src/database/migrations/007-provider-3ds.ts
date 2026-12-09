import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 2.3 (ADR-003 / #223): the provider side of a payment. `provider` records who moved the
 * money, `providerPaymentId` links the platform payment to the PSP's payment (iyzipico's
 * `paymentId`, returned by 3dsecure/initialize), and `providerData` keeps reconciliation data
 * (the charge's `itemTransactions`, for item-based refunds).
 */
export class ProviderThreeDs1700000000006 implements MigrationInterface {
  name = 'ProviderThreeDs1700000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "provider" varchar(20)`);
    await queryRunner.query(`ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "providerPaymentId" varchar(64)`);
    await queryRunner.query(`ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "providerData" jsonb`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_payments_provider_payment_id" ON "payments" ("providerPaymentId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_payments_provider_payment_id"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN IF EXISTS "providerData"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN IF EXISTS "providerPaymentId"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN IF EXISTS "provider"`);
  }
}
