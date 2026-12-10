import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 5.4 (marketplace commission): snapshot the split at the moment of the charge. The
 * effective rate (the restaurant's override, else the platform default) and the resulting
 * sub-merchant share live on the payment, so later rate changes never rewrite a charge's
 * split — the same freeze-at-checkout rule the delivery fee follows (#145).
 */
export class PaymentCommissionSnapshot1700000000009 implements MigrationInterface {
  name = 'PaymentCommissionSnapshot1700000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "payments"
        ADD COLUMN "commissionRate" real,
        ADD COLUMN "subMerchantPrice" decimal(12, 2)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "commissionRate", DROP COLUMN "subMerchantPrice"`);
  }
}
