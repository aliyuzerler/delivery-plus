import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Faz 1 (yer kimlikleri): the Egypt-era application fields become the Turkish ones.
 * `taxCardNumber` → `vkn` (Vergi Kimlik Numarası; 10 digits, or 11 as TCKN for sole
 * proprietors), `commercialRegistrationNumber` → `tradeRegistryNumber` (ticaret sicil
 * numarası). Values are kept: they are the same concept.
 */
export class TurkeyIdentities1700000000007 implements MigrationInterface {
  name = 'TurkeyIdentities1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "restaurants" RENAME COLUMN "taxCardNumber" TO "vkn"`);
    await queryRunner.query(`ALTER TABLE "restaurants" RENAME COLUMN "commercialRegistrationNumber" TO "tradeRegistryNumber"`);
    // The contact phone check moves to the Turkish E.164 form (+905 + 9 digits), matching
    // normalizeTurkishMobile in shared. A stored phone that is not a Turkish mobile cannot be
    // kept (same decision as user-service's 004-normalize-phones): it is cleared, never guessed.
    await queryRunner.query(`ALTER TABLE "restaurants" DROP CONSTRAINT "CHK_restaurants_contact_phone"`);
    await queryRunner.query(
      `UPDATE "restaurants" SET "contactPhone" = NULL WHERE "contactPhone" IS NOT NULL AND "contactPhone" !~ '^\\+905[0-9]{9}$'`,
    );
    await queryRunner.query(
      `ALTER TABLE "restaurants" ADD CONSTRAINT "CHK_restaurants_contact_phone" CHECK ("contactPhone" IS NULL OR "contactPhone" ~ '^\\+905[0-9]{9}$')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "restaurants" DROP CONSTRAINT "CHK_restaurants_contact_phone"`);
    await queryRunner.query(
      `ALTER TABLE "restaurants" ADD CONSTRAINT "CHK_restaurants_contact_phone" CHECK ("contactPhone" IS NULL OR "contactPhone" ~ '^\\+201[0125][0-9]{8}$')`,
    );
    await queryRunner.query(`ALTER TABLE "restaurants" RENAME COLUMN "vkn" TO "taxCardNumber"`);
    await queryRunner.query(`ALTER TABLE "restaurants" RENAME COLUMN "tradeRegistryNumber" TO "commercialRegistrationNumber"`);
  }
}
