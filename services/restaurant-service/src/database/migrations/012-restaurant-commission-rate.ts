import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 5.4 (marketplace commission): per-restaurant commission rate. NULL = the platform
 * default (PAYMENT_COMMISSION_RATE in payment-service, today 10 %); a concrete fraction
 * overrides it for that restaurant. Stored as a real number in [0, 0.25].
 */
export class RestaurantCommissionRate1700000000012 implements MigrationInterface {
  name = 'RestaurantCommissionRate1700000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "restaurants"
        ADD COLUMN "commissionRate" real
        CONSTRAINT "CHK_restaurant_commission_rate" CHECK ("commissionRate" IS NULL OR ("commissionRate" >= 0 AND "commissionRate" <= 0.25))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "restaurants" DROP COLUMN "commissionRate"`);
  }
}
