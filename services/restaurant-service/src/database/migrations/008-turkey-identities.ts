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
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "restaurants" RENAME COLUMN "vkn" TO "taxCardNumber"`);
    await queryRunner.query(`ALTER TABLE "restaurants" RENAME COLUMN "tradeRegistryNumber" TO "commercialRegistrationNumber"`);
  }
}
