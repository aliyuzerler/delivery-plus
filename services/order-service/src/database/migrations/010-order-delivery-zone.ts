import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 5.1 (teslimat bölgeleri): the zone the order's delivery point fell in, frozen at
 * checkout. `deliveryFee` already snapshots the amount; these columns record *which zone*
 * set it, so support and finance can trace a fee back to the zone that priced it. Nullable:
 * orders priced by the flat platform fee (no zone covered the point) have no zone.
 */
export class OrderDeliveryZone1700000000009 implements MigrationInterface {
  name = 'OrderDeliveryZone1700000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN "deliveryZoneId" uuid`);
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN "deliveryZoneName" varchar(80)`);
    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN "deliveryZoneFee" decimal(10,2)`);
    await queryRunner.query(`CREATE INDEX "IDX_orders_delivery_zone" ON "orders" ("deliveryZoneId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_orders_delivery_zone"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "deliveryZoneFee"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "deliveryZoneName"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "deliveryZoneId"`);
  }
}
