import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 5.4 (marketplace commission): the commission split of the charge, frozen on the order
 * when payment-service reports the COMPLETED event. `commissionRate` is the rate the charge
 * was priced with (the restaurant's override, else the platform default); `commissionAmount`
 * is the platform's cut of the items' value (payment amount minus the sub-merchant share).
 * Nullable: orders paid before Faz 5.4 (or refunded charges) carry no split.
 */
export class OrderCommissionSnapshot1700000000011 implements MigrationInterface {
  name = 'OrderCommissionSnapshot1700000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN "commissionRate" real`);
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN "commissionAmount" decimal(12,2)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "commissionAmount"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "commissionRate"`);
  }
}
