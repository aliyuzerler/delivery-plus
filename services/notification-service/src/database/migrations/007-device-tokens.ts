import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 5.5 (#229): push device tokens. One row per app install the user allowed to receive
 * pushes on; the Expo token is unique (a re-login on the same device upserts, moving the row
 * to the new user), userId is indexed (the notification fan-out reads by user).
 */
export class DeviceTokens1700000000007 implements MigrationInterface {
  name = 'DeviceTokens1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "device_tokens" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL,
        "token" varchar(255) NOT NULL,
        "platform" varchar(16),
        "lastSeenAt" timestamptz NOT NULL DEFAULT now(),
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_device_tokens_token" ON "device_tokens" ("token")`);
    await queryRunner.query(`CREATE INDEX "IDX_device_tokens_user" ON "device_tokens" ("userId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_device_tokens_user"`);
    await queryRunner.query(`DROP INDEX "UQ_device_tokens_token"`);
    await queryRunner.query(`DROP TABLE "device_tokens"`);
  }
}
