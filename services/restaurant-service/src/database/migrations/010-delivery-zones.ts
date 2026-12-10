import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 5.1 (teslimat bölgeleri): staff-defined zones with their own delivery fee, and the
 * restaurant↔zone assignment. A restaurant assigned to at least one zone is visible only
 * inside those zones; otherwise the plain delivery-radius rule keeps applying.
 */
export class DeliveryZones1700000000008 implements MigrationInterface {
  name = 'DeliveryZones1700000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "delivery_zones" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" varchar(80) NOT NULL,
        "latitude" double precision NOT NULL,
        "longitude" double precision NOT NULL,
        "radiusKm" numeric(5,2) NOT NULL,
        "deliveryFee" numeric(8,2) NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "IDX_delivery_zones_name" ON "delivery_zones" ("name")`);
    await queryRunner.query(
      `ALTER TABLE "delivery_zones" ADD CONSTRAINT "CHK_delivery_zones_radius" CHECK ("radiusKm" >= 0.1 AND "radiusKm" <= 30)`,
    );
    await queryRunner.query(
      `ALTER TABLE "delivery_zones" ADD CONSTRAINT "CHK_delivery_zones_fee" CHECK ("deliveryFee" >= 0 AND "deliveryFee" <= 500)`,
    );

    await queryRunner.query(`
      CREATE TABLE "restaurant_delivery_zones" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "restaurantId" uuid NOT NULL,
        "zoneId" uuid NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_restaurant_delivery_zones_pair" ON "restaurant_delivery_zones" ("restaurantId", "zoneId")`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_restaurant_delivery_zones_zone" ON "restaurant_delivery_zones" ("zoneId")`);
    await queryRunner.query(`
      ALTER TABLE "restaurant_delivery_zones"
        ADD CONSTRAINT "FK_restaurant_delivery_zones_restaurant"
        FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(`
      ALTER TABLE "restaurant_delivery_zones"
        ADD CONSTRAINT "FK_restaurant_delivery_zones_zone"
        FOREIGN KEY ("zoneId") REFERENCES "delivery_zones"("id") ON DELETE CASCADE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "restaurant_delivery_zones"`);
    await queryRunner.query(`DROP TABLE "delivery_zones"`);
  }
}
