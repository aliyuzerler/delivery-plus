import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 5.2 (çalışma saatleri): weekly opening hours per restaurant, Istanbul wall-clock.
 * No rows = no rule: the status flag alone decides (the platform default, #286).
 */
export class RestaurantWorkingHours1700000000010 implements MigrationInterface {
  name = 'RestaurantWorkingHours1700000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "restaurant_working_hours" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "restaurantId" uuid NOT NULL,
        "day" smallint NOT NULL,
        "opens" varchar(5) NOT NULL,
        "closes" varchar(5) NOT NULL,
        "isOpen" boolean NOT NULL DEFAULT true,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_restaurant_working_hours_pair" ON "restaurant_working_hours" ("restaurantId", "day")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_restaurant_working_hours_restaurant" ON "restaurant_working_hours" ("restaurantId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurant_working_hours" ADD CONSTRAINT "CHK_restaurant_working_hours_day" CHECK ("day" >= 0 AND "day" <= 6)`,
    );
    await queryRunner.query(`
      ALTER TABLE "restaurant_working_hours"
        ADD CONSTRAINT "FK_restaurant_working_hours_restaurant"
        FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "restaurant_working_hours"`);
  }
}
