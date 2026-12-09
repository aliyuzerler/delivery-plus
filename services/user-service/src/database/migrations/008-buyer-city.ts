import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 2.3 (ADR-003): optional `city` on user profiles. iyzipico requires a city on the buyer and
 * the addresses; the customer app collects it at checkout, the admin panel shows it. Optional so
 * existing profiles keep working — the payment 3DS initialize reports a clear error when a
 * profile lacks the fields the PSP needs.
 */
export class BuyerCity1700000000007 implements MigrationInterface {
  name = 'BuyerCity1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "city" varchar(120)');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "user_profiles" DROP COLUMN IF EXISTS "city"');
  }
}
